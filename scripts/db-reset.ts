import "./load-env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getPool, closePool } from "../src/lib/db";

const pool = getPool();
const counts = await pool
  .query(`select (select count(*)::int from chunk_submissions where status = 'accepted') as chunks, (select count(*)::int from publications) as books`)
  .then((r) => r.rows[0] as { chunks: number; books: number })
  .catch(() => ({ chunks: 0, books: 0 })); // no schema yet: nothing to lose
if ((counts.chunks > 0 || counts.books > 0) && !process.argv.includes("--hapus-terjemahan")) {
  console.error(
    `[db] DIBATALKAN: database ini berisi ${counts.chunks} chunk terjemahan dan ${counts.books} buku terbit.\n` +
      `     Buat cadangan dulu (bun run db:backup), lalu jalankan: bun run db:reset --hapus-terjemahan`,
  );
  await closePool();
  process.exit(1);
}
await pool.query("drop schema public cascade; create schema public;");
const sql = readFileSync(path.join(import.meta.dir, "..", "src/lib/schema.sql"), "utf8");
await pool.query(sql);
console.log("[db] schema reset");
await closePool();
