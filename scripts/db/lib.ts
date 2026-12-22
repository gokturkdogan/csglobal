import path from "node:path";
import { Client } from "pg";
import { resolvePgConnectionString } from "../../src/lib/pg-connection";

export const SNAPSHOT_ROOT = path.resolve(process.cwd(), "prisma/snapshots");
export const DUMP_FILE = "dump.sql";
export const SCHEMA_FILE = "schema.sql";
export const MANIFEST_FILE = "manifest.json";

/** Prisma şeması `schemas` kullanmıyor: tüm uygulama nesneleri `public` altında. */
export const SCHEMA = "public";

export type TableFingerprint = {
  table: string;
  columns: string[];
  rows: number;
  checksum: string;
};

export type SequenceState = {
  table: string;
  column: string;
  lastValue: string | null;
};

export type Manifest = {
  formatVersion: 1;
  createdAt: string;
  gitCommit: string | null;
  prismaVersion: string;
  source: { endpoint: string; serverVersion: string };
  /** Veri bu sırayla yüklenir (foreign key bağımlılıklarına göre). */
  tables: TableFingerprint[];
  sequences: SequenceState[];
  appliedMigrations: string[];
  /** Canlı DB ile prisma/schema.prisma arasındaki fark (boşsa senkron). */
  schemaDrift: string | null;
  warnings: string[];
};

export type Connection = {
  /** `pg` için (sslmode normalize edilmiş). */
  pgUrl: string;
  /** Prisma CLI için (kullanıcının verdiği parametrelerle). */
  prismaUrl: string;
  /** Kimlik bilgisi içermeyen gösterim: host[:port]/db */
  label: string;
  usedDirectEndpoint: boolean;
};

/**
 * Neon pooler (PgBouncer) adresi verilirse direct endpoint'e çevrilir:
 * uzun okuma transaction'ı ve şema introspection için Neon'un önerdiği yol budur.
 */
export function resolveConnection(raw: string | undefined, role: string): Connection {
  if (!raw) {
    throw new Error(`${role} veritabanı adresi yok: --url verin ya da .env içinde DATABASE_URL tanımlayın.`);
  }
  const url = new URL(raw);
  const usedDirectEndpoint = url.hostname.endsWith(".neon.tech") && url.hostname.includes("-pooler.");
  if (usedDirectEndpoint) url.hostname = url.hostname.replace("-pooler.", ".");
  const prismaUrl = url.toString();
  return {
    prismaUrl,
    pgUrl: resolvePgConnectionString(prismaUrl),
    label: `${url.hostname}${url.port ? `:${url.port}` : ""}${url.pathname}`,
    usedDirectEndpoint,
  };
}

export function createClient(conn: Connection): Client {
  return new Client({ connectionString: conn.pgUrl, application_name: "csglobal-db-snapshot" });
}

export const quoteIdent = (name: string) => `"${name.replaceAll('"', '""')}"`;
/** `standard_conforming_strings = on` varsayımıyla (dump başında açıkça set edilir). */
export const quoteLiteral = (value: string) => `'${value.replaceAll("'", "''")}'`;
export const qualified = (table: string) => `${quoteIdent(SCHEMA)}.${quoteIdent(table)}`;
const SCHEMA_LITERAL = quoteLiteral(SCHEMA);

/**
 * Değerlerin metin gösterimini (timestamptz, bytea, float) sunucu ayarlarından bağımsız yapar.
 * Hem snapshot alırken hem checksum doğrularken aynı transaction içinde uygulanır.
 */
export const DETERMINISTIC_SESSION = [
  "SET LOCAL TimeZone = 'UTC'",
  "SET LOCAL DateStyle = 'ISO, YMD'",
  "SET LOCAL IntervalStyle = 'postgres'",
  "SET LOCAL extra_float_digits = 3",
  "SET LOCAL bytea_output = 'hex'",
];

export async function listTables(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ relname: string }>(
    `SELECT c.relname FROM pg_class c
      WHERE c.relnamespace = to_regnamespace(${SCHEMA_LITERAL})
        AND c.relkind IN ('r', 'p') AND NOT c.relispartition
      ORDER BY c.relname COLLATE "C"`,
  );
  return rows.map((r) => r.relname);
}

/**
 * Satır sayısı + içerik özeti. Kolonlar isim sırasıyla alınır; böylece hedefte
 * kolon sırası farklı olsa bile aynı veri aynı checksum'ı verir.
 */
export async function fingerprintTable(client: Client, table: string): Promise<TableFingerprint> {
  const cols = await client.query<{ attname: string }>(
    `SELECT attname FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
      ORDER BY attname COLLATE "C"`,
    [qualified(table)],
  );
  const columns = cols.rows.map((r) => r.attname);
  const rowText = `ROW(${columns.map(quoteIdent).join(", ")})::text`;
  const { rows } = await client.query<{ n: string; checksum: string }>(
    `SELECT count(*)::text AS n,
            md5(coalesce(string_agg(h, '' ORDER BY h COLLATE "C"), '')) AS checksum
       FROM (SELECT md5(${rowText}) AS h FROM ${qualified(table)}) s`,
  );
  return { table, columns, rows: Number(rows[0].n), checksum: rows[0].checksum };
}

/** Kolonlara bağlı (serial / autoincrement) sequence'lerin son değeri. */
export async function readSequences(
  client: Client,
): Promise<{ owned: SequenceState[]; unowned: string[] }> {
  const { rows } = await client.query<{
    seq: string;
    tbl: string | null;
    col: string | null;
    last_value: string | null;
  }>(
    `SELECT s.relname AS seq, t.relname AS tbl, a.attname AS col, ps.last_value::text AS last_value
       FROM pg_class s
       JOIN pg_sequences ps ON ps.schemaname = ${SCHEMA_LITERAL} AND ps.sequencename = s.relname
       LEFT JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = s.oid
                            AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
       LEFT JOIN pg_class t ON t.oid = d.refobjid
       LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
      WHERE s.relkind = 'S' AND s.relnamespace = to_regnamespace(${SCHEMA_LITERAL})
      ORDER BY t.relname COLLATE "C", a.attname COLLATE "C", s.relname COLLATE "C"`,
  );
  return {
    owned: rows
      .filter((r) => r.tbl && r.col)
      .map((r) => ({ table: r.tbl!, column: r.col!, lastValue: r.last_value })),
    unowned: rows.filter((r) => !r.tbl || !r.col).map((r) => r.seq),
  };
}

/** Hedefte `public` altında herhangi bir uygulama nesnesi var mı? (ilk 20) */
export async function listExistingObjects(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT c.relname::text || ' (' || c.relkind::text || ')' AS name FROM pg_class c
      WHERE c.relnamespace = to_regnamespace(${SCHEMA_LITERAL})
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
     UNION ALL
     SELECT t.typname::text || ' (enum)' FROM pg_type t
      WHERE t.typnamespace = to_regnamespace(${SCHEMA_LITERAL}) AND t.typtype = 'e'
     LIMIT 20`,
  );
  return rows.map((r) => r.name);
}

/** Prisma'nın DDL çıktısına girmeyen nesneler: snapshot'ta uyarı olarak raporlanır. */
export async function findUnsupportedObjects(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ kind: string; name: string }>(
    `SELECT 'view' AS kind, viewname::text AS name FROM pg_views WHERE schemaname = ${SCHEMA_LITERAL}
     UNION ALL SELECT 'materialized view', matviewname::text FROM pg_matviews WHERE schemaname = ${SCHEMA_LITERAL}
     UNION ALL SELECT 'trigger', c.relname || '.' || t.tgname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                WHERE NOT t.tgisinternal AND c.relnamespace = to_regnamespace(${SCHEMA_LITERAL})
     UNION ALL SELECT 'function', p.proname::text FROM pg_proc p
                WHERE p.pronamespace = to_regnamespace(${SCHEMA_LITERAL})
                  AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
     UNION ALL SELECT 'extension', extname::text FROM pg_extension WHERE extname <> 'plpgsql'
     UNION ALL SELECT 'check/exclusion constraint', c.relname || '.' || k.conname FROM pg_constraint k
                JOIN pg_class c ON c.oid = k.conrelid
                WHERE k.contype IN ('c', 'x') AND c.relnamespace = to_regnamespace(${SCHEMA_LITERAL})
     UNION ALL SELECT 'row level security policy', tablename || '.' || policyname FROM pg_policies
                WHERE schemaname = ${SCHEMA_LITERAL}
     UNION ALL SELECT 'başka şemada tablo', schemaname || '.' || tablename FROM pg_tables
                WHERE schemaname NOT IN (${SCHEMA_LITERAL}, 'pg_catalog', 'information_schema')`,
  );
  return rows.map((r) => `${r.kind}: ${r.name}`);
}

/** Repo içindeyse göreli, değilse mutlak yol. */
export function displayPath(p: string): string {
  const rel = path.relative(process.cwd(), p);
  return rel && !rel.startsWith("..") ? rel : p;
}

export function log(message = "") {
  console.log(message);
}

export function formatTable(rows: string[][]): string {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((cell, i) => cell.padEnd(widths[i])).join("  ")).join("\n");
}
