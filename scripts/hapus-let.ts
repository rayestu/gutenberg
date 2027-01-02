// Sekali pakai: hapus entri glosarium "Let" milik Alice (work 11).
import "./load-env";
import { closePool, tx } from "../src/lib/db";

await tx(async (c) => {
  const r = await c.query(`delete from glossaries where work_id = 11 and term = 'Let' and rendering = 'Let' returning work_id, term, rendering`);
  if (r.rowCount !== 1) throw new Error(`Diharapkan 1 baris, dapat ${r.rowCount}; dibatalkan.`);
  await c.query(`insert into work_events(work_id, type, data) values (11, 'glossary_edited', $1)`, [JSON.stringify({ term: "Let", deleted: true, by: "workflow sekali pakai" })]);
  console.log("Dihapus:", r.rows);
});
await closePool();
