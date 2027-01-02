// Recompute heuristics glossaries for all works that have chunks.
import "./load-env";
import { q, closePool } from "../src/lib/db";
import { buildGlossary, type Paragraph } from "../src/lib/text";

const works = await q<{ id: number; title: string; language: string }>(`select id, title, language from works where chunk_count > 0 order by id`);
let total = 0;
for (const w of works) {
  const chunks = await q<{ paragraphs: Paragraph[] }>(`select paragraphs from chunks where work_id = $1 order by chunk_index`, [w.id]);
  const paragraphs = chunks.flatMap((c) => c.paragraphs);
  const glossary = buildGlossary(paragraphs, w.title, w.language);
  await q(`delete from glossaries where work_id = $1`, [w.id]);
  for (const g of glossary) {
    await q(`insert into glossaries(work_id, term, rendering, kind, notes) values ($1,$2,$3,$4,$5)`, [w.id, g.term, g.rendering, g.kind, g.notes ?? null]);
  }
  total += glossary.length;
}
console.log(`[glossary] rebuilt for ${works.length} works, ${total} entries`);
await closePool();
