// Dump every table to data/backups/<time>.json.gz from one consistent snapshot.
// Read-only, so it is safe while translations are being submitted.
//
//   bun run db:backup
//   bun scripts/db-backup.ts --restore <file>   (only into an empty database)
import "./load-env";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { getPool, closePool } from "../src/lib/db";

const pool = getPool();
const client = await pool.connect();
const restoreAt = process.argv.indexOf("--restore");

// Parents before children, so foreign keys hold while restoring.
const TABLES = [
  "authors", "works", "editions", "work_authors", "genres", "rights_checks", "official_titles", "chunks", "glossaries",
  "users", "login_tokens", "sessions", "claims", "claim_books", "licence_acceptances", "chunk_submissions", "qa_runs",
  "audit_samples", "publications", "meta", "work_events",
];

try {
  if (restoreAt < 0) {
    await client.query("begin isolation level repeatable read read only");
    const tables: Record<string, unknown[]> = {};
    for (const t of TABLES) tables[t] = (await client.query(`select to_jsonb(t) as row from ${t} t`)).rows.map((r) => r.row);
    await client.query("commit");
    const dir = path.resolve(import.meta.dir, "..", "data/backups");
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`);
    writeFileSync(file, gzipSync(JSON.stringify({ format: 1, tables })));
    console.log(`[db] cadangan ditulis: ${file}`);
    console.log(`[db] ${tables.works.length} karya, ${tables.chunk_submissions.length} kiriman chunk, ${tables.publications.length} buku terbit`);
  } else {
    const file = process.argv[restoreAt + 1];
    if (!file) throw new Error("Pakai: bun scripts/db-backup.ts --restore <file>");
    const existing = (await client.query("select count(*)::int as n from works")).rows[0].n;
    if (existing > 0) throw new Error("Database tujuan tidak kosong. Pulihkan hanya ke database baru (bun run db:migrate dulu).");
    const { tables } = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as { tables: Record<string, any[]> };
    await client.query("begin");
    for (const t of TABLES) {
      const rows = tables[t] ?? [];
      // Fill columns by name, so a backup from an older schema still restores.
      const cols = rows.length ? Object.keys(rows[0]).map((c) => `"${c}"`).join(",") : "";
      for (let i = 0; i < rows.length; i += 2000) {
        await client.query(`insert into ${t} (${cols}) select ${cols} from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [
          JSON.stringify(rows.slice(i, i + 2000)),
        ]);
      }
      if (rows.length && "id" in rows[0]) await client.query(`select setval(pg_get_serial_sequence('${t}', 'id'), (select max(id) from ${t}))`);
      console.log(`[db] ${t}: ${rows.length}`);
    }
    await client.query("commit");
  }
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("[db] GAGAL:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  client.release();
  await closePool();
}
