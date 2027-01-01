// Run the full QA pass (rules + AI reviewers, when configured) for books that
// are waiting for it.  Usage: bun run qa [--work <id>]
import "./load-env";
import { q, closePool } from "../src/lib/db";
import { runQaForWork } from "../src/lib/qa";

const at = process.argv.indexOf("--work");
const works =
  at >= 0
    ? [{ id: Number(process.argv[at + 1]) }]
    : await q<{ id: number }>(`
        select w.id from works w
          left join lateral (select report from qa_runs where work_id = w.id order by id desc limit 1) r on true
         where w.status = 'qa'
           and (r.report is null or r.report->'heuristic_issues' @> '[{"code":"external_qa_pending"}]' or r.report->'heuristic_issues' @> '[{"code":"external_qa_error"}]')
         order by w.id`);
console.log(`[qa] ${works.length} buku`);
for (const w of works) {
  const r = await runQaForWork(w.id);
  console.log(`[qa] #${w.id}: ${r.status} (${r.model})`);
}
await closePool();
