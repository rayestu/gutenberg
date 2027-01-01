// Heavy work (preparing a source text, the final check, building EPUB/PDF) can
// run outside the web server. With HEAVY_WORK=github the site only queues it and
// wakes a GitHub Actions workflow that runs scripts/jobs.ts. Otherwise the web
// server does everything itself, as in local development.
import { GITHUB_REPO_URL } from "./config";
import { one, q } from "./db";
import { sharedRateLimit } from "./ratelimit";

export type JobKind = "prepare" | "qa" | "build" | "rebuild";

export function heavyWorkElsewhere(): boolean {
  return process.env.HEAVY_WORK === "github";
}

/** Queue work unless the same work is already waiting, and wake the runner. */
export async function queueJob(kind: JobKind, workId: number): Promise<void> {
  const added = await one(
    `insert into jobs(kind, work_id) values ($1, $2)
     on conflict (kind, work_id) where status in ('queued', 'running') do nothing returning id`,
    [kind, workId],
  );
  // Also wake it for a job that has been waiting: the last call may have failed.
  const waiting = added ?? (await one(`select id from jobs where kind = $1 and work_id = $2 and status = 'queued' and created_at < now() - interval '1 minute'`, [kind, workId]));
  if (waiting) await wakeRunner();
}

/** Queue source preparation for books that have no text yet. */
export async function queuePrepare(workIds: number[]): Promise<void> {
  const rows = await q<{ id: number }>(`select id from works where id = any($1::int[]) and coalesce(chunk_count, 0) = 0`, [workIds]);
  for (const r of rows) await queueJob("prepare", r.id);
}

/** Why preparing this book gave up recently, if it did. */
export async function recentPrepareFailure(workId: number): Promise<string | null> {
  const row = await one<{ status: string; error: string | null; recent: boolean }>(
    `select status, error, updated_at > now() - interval '10 minutes' as recent from jobs where kind = 'prepare' and work_id = $1 order by id desc limit 1`,
    [workId],
  );
  return row?.status === "failed" && row.recent ? row.error || "sebab tidak diketahui" : null;
}

// GitHub keeps one run going and one waiting, so a few calls are enough. The
// workflow also runs on a schedule, so a failed call only means a longer wait.
async function wakeRunner(): Promise<void> {
  const token = process.env.GITHUB_JOBS_TOKEN?.trim();
  if (!token || !(await sharedRateLimit("jobs:wake", 4, 60_000))) return;
  const repo = new URL(GITHUB_REPO_URL).pathname.replace(/^\/|\/$|\.git$/g, "");
  const api = process.env.GITHUB_API_URL || "https://api.github.com";
  try {
    const res = await fetch(`${api}/repos/${repo}/actions/workflows/pekerjaan.yml/dispatches`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "buku-klasik-gratis", "content-type": "application/json" },
      body: JSON.stringify({ ref: "main" }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error(`[jobs] GitHub menolak: HTTP ${res.status}`);
  } catch (err) {
    console.error("[jobs] GitHub tidak terjangkau:", err instanceof Error ? err.message : err);
  }
}
