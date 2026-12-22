/**
 * Canlı veritabanının birebir kopyasını (şema + veri + migration geçmişi + sequence'ler)
 * platformdan bağımsız tek bir SQL dosyasına alır. Kaynak DB'ye yalnızca okuma yapar.
 *
 *   npm run db:snapshot                      # .env DATABASE_URL → prisma/snapshots/<zaman>/
 *   npm run db:snapshot -- --url "postgres://..." --out ./yedek
 *
 * Geri yükleme: scripts/db/restore.ts (bkz. scripts/db/README.md)
 */
import { config as loadEnv } from "dotenv";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Client } from "pg";
import {
  DETERMINISTIC_SESSION,
  DUMP_FILE,
  MANIFEST_FILE,
  type Manifest,
  SCHEMA,
  SCHEMA_FILE,
  SNAPSHOT_ROOT,
  createClient,
  displayPath,
  findUnsupportedObjects,
  fingerprintTable,
  formatTable,
  listTables,
  log,
  qualified,
  quoteIdent,
  quoteLiteral,
  readSequences,
  resolveConnection,
} from "./lib";

const FETCH_SIZE = 500;
const MAX_ROWS_PER_INSERT = 200;
const MAX_BYTES_PER_INSERT = 1_000_000;

/** Prisma Migrate'in oluşturduğu tablo; `migrate diff` çıktısına dahil edilmez. */
const PRISMA_MIGRATIONS_DDL = `CREATE TABLE "_prisma_migrations" (
    "id"                  VARCHAR(36) PRIMARY KEY NOT NULL,
    "checksum"            VARCHAR(64) NOT NULL,
    "finished_at"         TIMESTAMPTZ,
    "migration_name"      VARCHAR(255) NOT NULL,
    "logs"                TEXT,
    "rolled_back_at"      TIMESTAMPTZ,
    "started_at"          TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0
);`;

/** Prisma CLI'ı verilen DB adresiyle çalıştırır; `okStatuses` dışındaki çıkış kodları hata sayılır. */
function prismaCli(args: string[], databaseUrl: string, okStatuses = [0]): { status: number; stdout: string } {
  const entry = path.resolve(process.cwd(), "node_modules/prisma/build/index.js");
  const result = spawnSync(process.execPath, [entry, ...args], {
    env: { ...process.env, DATABASE_URL: databaseUrl, DOTENV_CONFIG_QUIET: "true" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const status = result.status ?? -1;
  if (result.error || !okStatuses.includes(status)) {
    const detail = result.error?.message || result.stderr || result.stdout;
    throw new Error(`prisma ${args.slice(0, 2).join(" ")} başarısız (çıkış kodu ${status}):\n${detail}`);
  }
  return { status, stdout: result.stdout };
}

function gitCommit(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/** Foreign key bağımlılıklarına göre yükleme sırası (önce referans verilen tablolar). */
async function insertionOrder(client: Client, tables: string[], warnings: string[]): Promise<string[]> {
  const { rows } = await client.query<{ child: string; parent: string }>(
    `SELECT c.relname AS child, p.relname AS parent
       FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid
       JOIN pg_class p ON p.oid = k.confrelid
      WHERE k.contype = 'f' AND c.relnamespace = to_regnamespace(${quoteLiteral(SCHEMA)})`,
  );
  const deps = new Map(tables.map((t) => [t, new Set<string>()]));
  for (const { child, parent } of rows) {
    if (child === parent) {
      warnings.push(`self-referencing foreign key: ${child} (satır sırası primary key'e göre)`);
    } else if (deps.has(child) && deps.has(parent)) {
      deps.get(child)!.add(parent);
    }
  }
  const order: string[] = [];
  const done = new Set<string>();
  while (order.length < tables.length) {
    const ready = tables.filter((t) => !done.has(t) && [...deps.get(t)!].every((p) => done.has(p)));
    if (ready.length === 0) {
      throw new Error(`Döngüsel foreign key bağımlılığı: ${tables.filter((t) => !done.has(t)).join(", ")}`);
    }
    for (const t of ready) {
      order.push(t);
      done.add(t);
    }
  }
  return order;
}

/**
 * Tabloyu cursor ile parça parça okuyup INSERT'lere çevirir. Her değer Postgres'in kendi
 * metin gösterimiyle alınır ve tipsiz literal olarak yazılır; INSERT sırasında Postgres
 * kolon tipine geri çevirir (timestamp, numeric, bytea, enum, json… kayıpsız).
 */
async function dumpTable(client: Client, write: (chunk: string) => void, table: string): Promise<number> {
  const { rows: cols } = await client.query<{ attname: string; attidentity: string; attgenerated: string }>(
    `SELECT attname, attidentity, attgenerated FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
      ORDER BY attnum`,
    [qualified(table)],
  );
  const { rows: pk } = await client.query<{ attname: string }>(
    `SELECT a.attname FROM pg_index i
       JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey::int2[])
      WHERE i.indrelid = $1::regclass AND i.indisprimary
      ORDER BY array_position(i.indkey::int2[], a.attnum)`,
    [qualified(table)],
  );

  const insertable = cols.filter((c) => c.attgenerated === "").map((c) => c.attname);
  const overriding = cols.some((c) => c.attidentity === "a") ? " OVERRIDING SYSTEM VALUE" : "";
  const orderBy = pk.length ? ` ORDER BY ${pk.map((c) => quoteIdent(c.attname)).join(", ")}` : "";
  const header = `INSERT INTO ${qualified(table)} (${insertable.map(quoteIdent).join(", ")})${overriding} VALUES\n`;

  let batch: string[] = [];
  let batchBytes = 0;
  let total = 0;
  const flush = () => {
    if (batch.length === 0) return;
    write(`${header}${batch.join(",\n")};\n`);
    batch = [];
    batchBytes = 0;
  };

  await client.query(
    `DECLARE snapshot_cursor NO SCROLL CURSOR FOR
       SELECT ${insertable.map((c) => `${quoteIdent(c)}::text`).join(", ")} FROM ${qualified(table)}${orderBy}`,
  );
  for (;;) {
    const { rows } = await client.query<(string | null)[]>({
      text: `FETCH ${FETCH_SIZE} FROM snapshot_cursor`,
      rowMode: "array",
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const tuple = `(${row.map((v) => (v === null ? "NULL" : quoteLiteral(v))).join(", ")})`;
      batch.push(tuple);
      batchBytes += tuple.length;
      total += 1;
      if (batch.length >= MAX_ROWS_PER_INSERT || batchBytes >= MAX_BYTES_PER_INSERT) flush();
    }
  }
  flush();
  await client.query("CLOSE snapshot_cursor");
  return total;
}

async function main() {
  loadEnv({ quiet: true });
  const { values } = parseArgs({
    options: { url: { type: "string" }, out: { type: "string" } },
  });
  const conn = resolveConnection(values.url ?? process.env.DATABASE_URL, "Kaynak");
  const createdAt = new Date();
  const stamp = createdAt.toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
  const outDir = path.resolve(values.out ?? path.join(SNAPSHOT_ROOT, stamp));
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length > 0) {
    throw new Error(`Hedef klasör boş değil: ${outDir}`);
  }
  const workDir = `${outDir}.partial`;
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  log(`Kaynak: ${conn.label}${conn.usedDirectEndpoint ? " (Neon pooler yerine direct endpoint)" : ""}`);

  // 1) Şema DDL'i canlı DB'den, Prisma'nın kendi şema motoruyla (enum, index, FK, constraint adları dahil).
  log("Şema okunuyor (prisma migrate diff)...");
  prismaCli(
    ["migrate", "diff", "--from-empty", "--to-config-datasource", "--script", "--output", path.join(workDir, SCHEMA_FILE)],
    conn.prismaUrl,
  );
  const schemaSql = fs.readFileSync(path.join(workDir, SCHEMA_FILE), "utf8").trim();

  // Bilgi amaçlı: canlı DB, repodaki prisma/schema.prisma ile aynı mı? (--exit-code: 0 aynı, 2 farklı)
  const drift = prismaCli(
    ["migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--exit-code"],
    conn.prismaUrl,
    [0, 2],
  );
  const schemaDrift =
    drift.status === 2
      ? drift.stdout
          .split("\n")
          .filter((line) => !/^Loaded Prisma config/.test(line))
          .join("\n")
          .trim()
      : null;

  // 2) Veri: tek bir REPEATABLE READ transaction'ı = tutarlı anlık görüntü.
  const client = createClient(conn);
  await client.connect();
  const dumpPath = path.join(workDir, DUMP_FILE);
  const fd = fs.openSync(dumpPath, "w");
  const write = (chunk: string) => fs.writeSync(fd, chunk);
  let manifest: Manifest;

  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    for (const statement of DETERMINISTIC_SESSION) await client.query(statement);

    const serverVersion = (await client.query<{ server_version: string }>("SHOW server_version")).rows[0].server_version;
    const warnings = await findUnsupportedObjects(client);
    const tables = await listTables(client);
    const order = await insertionOrder(client, tables, warnings);
    const sequences = await readSequences(client);
    for (const seq of sequences.unowned) warnings.push(`kolona bağlı olmayan sequence (kopyalanmaz): ${seq}`);

    const hasMigrationsTable = tables.includes("_prisma_migrations");
    const appliedMigrations = hasMigrationsTable
      ? (
          await client.query<{ migration_name: string }>(
            `SELECT migration_name FROM "_prisma_migrations"
              WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY started_at, migration_name`,
          )
        ).rows.map((r) => r.migration_name)
      : [];

    write(
      [
        `-- csglobal veritabanı snapshot'ı (scripts/db/snapshot.ts)`,
        `-- Oluşturulma : ${createdAt.toISOString()}`,
        `-- Kaynak      : ${conn.label} (PostgreSQL ${serverVersion})`,
        `-- Git commit  : ${gitCommit() ?? "-"}`,
        `--`,
        `-- Boş bir PostgreSQL veritabanına geri yükleme:`,
        `--   npm run db:restore -- <bu klasör> --url "postgresql://..."`,
        `--   veya: psql "postgresql://..." -v ON_ERROR_STOP=1 -f ${DUMP_FILE}`,
        `-- Tamamı tek transaction'dır: hata olursa hedef DB değişmeden kalır.`,
        ``,
        `SET client_encoding = 'UTF8';`,
        `SET standard_conforming_strings = on;`,
        `BEGIN;`,
        ...DETERMINISTIC_SESSION.map((s) => `${s};`),
        `SET LOCAL search_path = ${quoteIdent(SCHEMA)};`,
        `SET LOCAL statement_timeout = 0;`,
        `SET LOCAL lock_timeout = 0;`,
        ``,
        `-- ===== Şema =====`,
        schemaSql,
        hasMigrationsTable && !/CREATE TABLE "_prisma_migrations"/.test(schemaSql) ? `\n${PRISMA_MIGRATIONS_DDL}` : "",
        ``,
        `-- ===== Veri =====`,
        ``,
      ].join("\n"),
    );

    const counts = new Map<string, number>();
    for (const table of order) {
      write(`-- ${table}\n`);
      counts.set(table, await dumpTable(client, write, table));
      write("\n");
    }

    write(`-- ===== Sequence değerleri =====\n`);
    for (const seq of sequences.owned) {
      if (seq.lastValue === null) continue; // hiç kullanılmamış: yeni oluşturulan sequence zaten aynı durumda
      write(
        `SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence(${quoteLiteral(qualified(seq.table))}, ${quoteLiteral(seq.column)}), ${seq.lastValue}, true);\n`,
      );
    }
    write(`\nCOMMIT;\n\nANALYZE;\n`);

    log("Checksum'lar hesaplanıyor...");
    const fingerprints = [];
    for (const table of order) {
      const fp = await fingerprintTable(client, table);
      if (fp.rows !== counts.get(table)) {
        throw new Error(`${table}: yazılan satır (${counts.get(table)}) ile sayım (${fp.rows}) tutmuyor`);
      }
      fingerprints.push(fp);
    }
    await client.query("COMMIT");

    manifest = {
      formatVersion: 1,
      createdAt: createdAt.toISOString(),
      gitCommit: gitCommit(),
      prismaVersion: JSON.parse(fs.readFileSync("node_modules/prisma/package.json", "utf8")).version,
      source: { endpoint: conn.label, serverVersion },
      tables: fingerprints,
      sequences: sequences.owned,
      appliedMigrations,
      schemaDrift,
      warnings,
    };
  } finally {
    fs.closeSync(fd);
    await client.end();
  }

  fs.writeFileSync(path.join(workDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.renameSync(workDir, outDir);

  const totalRows = manifest.tables.reduce((sum, t) => sum + t.rows, 0);
  log();
  log(formatTable([["Tablo", "Satır"], ...manifest.tables.map((t) => [t.table, String(t.rows)])]));
  log();
  log(`PostgreSQL ${manifest.source.serverVersion} · ${manifest.tables.length} tablo · ${totalRows} satır · ${manifest.appliedMigrations.length} uygulanmış migration`);
  log(`Boyut: ${(fs.statSync(path.join(outDir, DUMP_FILE)).size / 1024 / 1024).toFixed(2)} MB`);
  if (schemaDrift) {
    const lines = schemaDrift.split("\n");
    log("\nNot: canlı DB ile prisma/schema.prisma birebir aynı değil; snapshot canlı DB'yi esas alır.");
    log(lines.slice(0, 20).map((l) => `  ${l}`).join("\n"));
    if (lines.length > 20) log(`  ... (tamamı ${MANIFEST_FILE} → schemaDrift)`);
  }
  if (manifest.warnings.length) {
    log("\nUyarı: aşağıdaki nesneler Prisma şemasına girmez, geri yüklemede elle ele alınmalı:");
    for (const w of manifest.warnings) log(`  - ${w}`);
  }
  log(`\nSnapshot hazır: ${displayPath(outDir)}`);
}

main().catch((error: unknown) => {
  console.error(`\nSnapshot alınamadı: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
