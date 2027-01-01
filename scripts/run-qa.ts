// Run the full QA pass (rules + AI reviewers, when configured) for books that
// are waiting for it.  Usage: bun run qa [--work <id>]
import "./load-env";
import { closePool } from "../src/lib/db";
import { booksAwaitingQa } from "../src/lib/qa-queue";
import { runQaForWork } from "../src/lib/qa";

const at = process.argv.indexOf("--work");
const works = at >= 0 ? [Number(process.argv[at + 1])] : await booksAwaitingQa({ retryErrors: true });
console.log(`[qa] ${works.length} buku`);
for (const id of works) {
  const r = await runQaForWork(id);
  console.log(`[qa] #${id}: ${r.status} (${r.model})`);
}
await closePool();
