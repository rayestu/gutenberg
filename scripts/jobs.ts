// Runs the heavy work the website has queued: prepares source texts, checks
// finished books (rules + AI reviewers when configured) and builds EPUB/PDF.
// Meant for .github/workflows/pekerjaan.yml, but works anywhere.
// Usage: bun run jobs
import "./load-env";
import { closePool, one, q } from "../src/lib/db";
import { LEASE_FIRST_CHUNK_MS } from "../src/lib/config";
import { buildDraft, rebuildPublication } from "../src/lib/build";
import { runQaForWork } from "../src/lib/qa";
import { booksAwaitingQa } from "../src/lib/qa-queue";
import { prepareWorkSource } from "../src/lib/source";
import { r2Enabled } from "../src/lib/storage";

const MAX_ATTEMPTS = 3;
const LINGER_MS = Number(process.env.JOBS_LINGER_SECONDS || 20) * 1000;

const add = (kind: string, workId: number) =>
  q(`insert into jobs(kind, work_id) values ($1,$2) on conflict (kind, work_id) where status in ('queued','running') do nothing`, [kind, workId]);

async function run(kind: string, workId: number): Promise<string> {
  if (kind === "prepare") {
    const r = await prepareWorkSource(workId);
    // The two hours for the first chunk start when there is something to translate.
    await q(
      `update claim_books set first_chunk_deadline = now() + $2 * interval '1 millisecond',
              lease_expires_at = least(hard_cap_at, now() + $2 * interval '1 millisecond'), updated_at = now()
        where work_id = $1 and status = 'active' and first_chunk_at is null`,
      [workId, LEASE_FIRST_CHUNK_MS],
    );
    return `${r.chunks} bagian`;
  }
  if (kind === "qa") {
    const r = await runQaForWork(workId);
    if (r.status !== "failed" && r2Enabled()) await add("build", workId);
    return r.status;
  }
  if (kind === "build") {
    await buildDraft(workId);
    return "berkas siap";
  }
  const r = await rebuildPublication(workId, "admin (antrean)");
  if (!r.ok) throw new Error(r.reasons.join(" "));
  return `versi ${r.version}`;
}

// A run that was cut off leaves its job behind; only one runner works at a time.
await q(`update jobs set status = case when attempts < $1 then 'queued' else 'failed' end, error = 'terputus', updated_at = now() where status = 'running' and updated_at < now() - interval '40 minutes'`, [MAX_ATTEMPTS]);
// Pick up anything that was never queued.
for (const id of await booksAwaitingQa({ retryErrors: false })) {
  const tried = await one<{ n: number }>(`select count(*)::int as n from jobs where work_id = $1 and kind = 'qa' and status = 'failed' and updated_at > now() - interval '1 day'`, [id]);
  if (!tried!.n) await add("qa", id);
}
for (const r of await q<{ id: number }>(
  `select distinct w.id from works w join claim_books cb on cb.work_id = w.id and cb.status = 'active'
    where coalesce(w.chunk_count, 0) = 0
      and not exists (select 1 from jobs j where j.work_id = w.id and j.kind = 'prepare' and j.status = 'failed' and j.updated_at > now() - interval '10 minutes')`,
)) await add("prepare", r.id);

let idleSince = Date.now();
let failed = 0;
while (true) {
  // Contributors wait for texts, so those go first.
  const job = await one<{ id: string; kind: string; work_id: number; attempts: number }>(
    `update jobs set status = 'running', attempts = attempts + 1, updated_at = now()
      where id = (select id from jobs where status = 'queued' order by (kind = 'prepare') desc, id limit 1 for update skip locked)
      returning id, kind, work_id, attempts`,
  );
  if (!job) {
    if (Date.now() - idleSince >= LINGER_MS) break;
    await new Promise((r) => setTimeout(r, 2_000));
    continue;
  }
  try {
    const result = await run(job.kind, job.work_id);
    await q(`update jobs set status = 'done', error = null, updated_at = now() where id = $1`, [job.id]);
    console.log(`[jobs] ${job.kind} #${job.work_id}: ${result}`);
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300);
    const again = job.attempts < MAX_ATTEMPTS;
    await q(`update jobs set status = $2, error = $3, updated_at = now() where id = $1`, [job.id, again ? "queued" : "failed", message]);
    // Workflow logs of a public repository are public: no details here.
    console.error(`[jobs] ${job.kind} #${job.work_id}: gagal (percobaan ${job.attempts}), lihat /admin`);
    if (again) await new Promise((r) => setTimeout(r, job.attempts * 3_000));
    else failed++;
  }
  idleSince = Date.now();
}
await q(`delete from jobs where status = 'done' and updated_at < now() - interval '30 days'`);
await closePool();
if (failed) process.exitCode = 1;
