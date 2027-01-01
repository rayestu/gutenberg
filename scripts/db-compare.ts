// Print row counts and a content hash per table. Read-only. Run it against the
// old and the new database before switching DATABASE_URL: the output must match.
import "./load-env";
import { tx, closePool } from "../src/lib/db";

const tables = ["works", "editions", "authors", "chunks", "glossaries", "users", "claims", "claim_books", "chunk_submissions", "qa_runs", "audit_samples", "publications"];
await tx(async (client) => {
  // UTC and jsonb (sorted keys), so time zone and column order do not matter.
  await client.query("set local time zone 'UTC'");
  for (const t of tables) {
    const r = (await client.query(
      `select count(*)::int as n, md5(coalesce(string_agg(h, '' order by h collate "C"), '')) as h from (select md5(to_jsonb(t)::text) as h from ${t} t) x`,
    )).rows[0];
    console.log(`${t.padEnd(18)} ${String(r.n).padStart(7)}  ${r.h}`);
  }
  const a = (await client.query(`select count(*)::int as n from chunk_submissions where status = 'accepted'`)).rows[0];
  console.log(`bagian diterima    ${String(a.n).padStart(7)}`);
});
await closePool();
