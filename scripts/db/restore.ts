/**
 * scripts/db/snapshot.ts ile alınmış bir snapshot'ı BOŞ bir PostgreSQL veritabanına yükler
 * ve her tabloyu satır sayısı + checksum ile kaynağa karşı doğrular.
 *
 *   npm run db:restore -- --url "postgresql://..."                     # en son snapshot
 *   npm run db:restore -- prisma/snapshots/<zaman> --url "postgresql://..."
 *   npm run db:restore -- <klasör> --url "..." --verify-only           # yalnızca doğrula (ör. psql ile yüklediysen)
 *
 * --url verilmezse .env içindeki DATABASE_URL kullanılır. Hedefte `public` şemasında herhangi
 * bir tablo/enum varsa hiçbir şey yapmadan durur; mevcut bir DB'nin üzerine asla yazmaz.
 */
import { config as loadEnv } from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Client } from "pg";
import {
  DETERMINISTIC_SESSION,
  DUMP_FILE,
  MANIFEST_FILE,
  type Manifest,
  SNAPSHOT_ROOT,
  createClient,
  displayPath,
  fingerprintTable,
  formatTable,
  listExistingObjects,
  listTables,
  log,
  readSequences,
  resolveConnection,
} from "./lib";

function resolveSnapshotDir(arg: string | undefined): string {
  if (arg) return path.resolve(arg);
  const candidates = fs.existsSync(SNAPSHOT_ROOT)
    ? fs
        .readdirSync(SNAPSHOT_ROOT, { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(SNAPSHOT_ROOT, d.name, MANIFEST_FILE)))
        .map((d) => d.name)
        .sort()
    : [];
  if (candidates.length === 0) throw new Error(`${SNAPSHOT_ROOT} altında snapshot yok; klasörü argüman olarak verin.`);
  return path.join(SNAPSHOT_ROOT, candidates[candidates.length - 1]);
}

/** Hedefi manifest'e karşı karşılaştırır; uyuşmazlık listesini döner. */
async function verify(client: Client, manifest: Manifest): Promise<string[]> {
  const problems: string[] = [];
  const rows: string[][] = [["Tablo", "Kaynak", "Hedef", "Durum"]];

  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    for (const statement of DETERMINISTIC_SESSION) await client.query(statement);
    const targetTables = new Set(await listTables(client));

    for (const expected of manifest.tables) {
      if (!targetTables.has(expected.table)) {
        problems.push(`${expected.table}: hedefte tablo yok`);
        rows.push([expected.table, String(expected.rows), "-", "EKSİK"]);
        continue;
      }
      targetTables.delete(expected.table);
      const actual = await fingerprintTable(client, expected.table);
      let status = "OK";
      if (actual.columns.join(",") !== expected.columns.join(",")) {
        status = "KOLON FARKI";
        problems.push(`${expected.table}: kolonlar farklı (beklenen: ${expected.columns.join(", ")})`);
      } else if (actual.rows !== expected.rows) {
        status = "SATIR FARKI";
        problems.push(`${expected.table}: satır sayısı ${actual.rows}, beklenen ${expected.rows}`);
      } else if (actual.checksum !== expected.checksum) {
        status = "İÇERİK FARKI";
        problems.push(`${expected.table}: satır sayısı aynı ama içerik farklı (checksum ${actual.checksum} ≠ ${expected.checksum})`);
      }
      rows.push([expected.table, String(expected.rows), String(actual.rows), status]);
    }
    for (const extra of targetTables) problems.push(`${extra}: snapshot'ta olmayan fazladan tablo`);

    const { owned } = await readSequences(client);
    for (const expected of manifest.sequences) {
      const actual = owned.find((s) => s.table === expected.table && s.column === expected.column);
      if (!actual) problems.push(`sequence ${expected.table}.${expected.column}: hedefte yok`);
      else if (actual.lastValue !== expected.lastValue) {
        problems.push(`sequence ${expected.table}.${expected.column}: ${actual.lastValue} ≠ ${expected.lastValue}`);
      }
    }
  } finally {
    await client.query("ROLLBACK");
  }

  log(formatTable(rows));
  return problems;
}

async function main() {
  loadEnv({ quiet: true });
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { url: { type: "string" }, "verify-only": { type: "boolean", default: false } },
  });
  const dir = resolveSnapshotDir(positionals[0]);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST_FILE), "utf8")) as Manifest;
  if (manifest.formatVersion !== 1) throw new Error(`Desteklenmeyen snapshot formatı: ${manifest.formatVersion}`);
  const conn = resolveConnection(values.url ?? process.env.DATABASE_URL, "Hedef");

  log(`Snapshot: ${displayPath(dir)}`);
  log(`  ${manifest.createdAt} · kaynak ${manifest.source.endpoint} (PostgreSQL ${manifest.source.serverVersion})`);
  log(`Hedef   : ${conn.label}${conn.usedDirectEndpoint ? " (Neon pooler yerine direct endpoint)" : ""}`);

  const client = createClient(conn);
  await client.connect();
  try {
    const targetVersion = (await client.query<{ server_version: string }>("SHOW server_version")).rows[0].server_version;
    log(`  PostgreSQL ${targetVersion}`);
    if (parseInt(targetVersion, 10) < parseInt(manifest.source.serverVersion, 10)) {
      log(`  Uyarı: hedef sürüm kaynaktan (${manifest.source.serverVersion}) eski; uyumsuzluk çıkabilir.`);
    }

    if (!values["verify-only"]) {
      const existing = await listExistingObjects(client);
      if (existing.length > 0) {
        throw new Error(
          `Hedef veritabanı boş değil, işlem yapılmadı. "public" şemasında: ${existing.join(", ")}\n` +
            `Yeni/boş bir veritabanı kullanın (ör. yeni bir Neon projesi veya branch).`,
        );
      }
      log("\nYükleniyor (tek transaction)...");
      const sql = fs.readFileSync(path.join(dir, DUMP_FILE), "utf8");
      try {
        await client.query(sql);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw new Error(
          `Yükleme başarısız; transaction geri alındı, hedef DB değişmedi.\n${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    log("\nDoğrulanıyor...");
    const problems = await verify(client, manifest);
    log();
    if (problems.length > 0) {
      log("Doğrulama BAŞARISIZ:");
      for (const p of problems) log(`  - ${p}`);
      process.exitCode = 1;
      return;
    }
    const totalRows = manifest.tables.reduce((sum, t) => sum + t.rows, 0);
    log(
      `Tamam: ${manifest.tables.length} tablo, ${totalRows} satır ve ${manifest.sequences.length} sequence kaynakla birebir aynı.`,
    );
    if (manifest.appliedMigrations.length > 0) {
      log(`Migration geçmişi de kopyalandı (${manifest.appliedMigrations.length} kayıt); "npx prisma migrate status" güncel görünmeli.`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(`\nGeri yükleme yapılamadı: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
