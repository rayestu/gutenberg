import { one, q } from "./db";

/** Finished books whose AI review has not run yet (or, with retryErrors, failed). */
export async function booksAwaitingQa(opts: { retryErrors: boolean }): Promise<number[]> {
  const codes = ["external_qa_pending", ...(opts.retryErrors ? ["external_qa_error"] : [])];
  const rows = await q<{ id: number }>(
    `select w.id from works w
       left join lateral (select report from qa_runs where work_id = w.id order by id desc limit 1) r on true
      where w.status = 'qa'
        and (r.report is null or exists (
          select 1 from jsonb_array_elements(r.report->'heuristic_issues') i where i->>'code' = any($1::text[])))
      order by w.id`,
    [codes],
  );
  return rows.map((r) => r.id);
}

/**
 * Next book for the scheduled review. A review that is cut off leaves no
 * result, so starts are recorded and a book gets three tries; after that an
 * admin restarts it. This keeps a broken book from using up AI credit forever.
 */
export async function takeBookForQa(): Promise<number | null> {
  for (const id of await booksAwaitingQa({ retryErrors: false })) {
    const r = await one<{ n: number }>(
      `select count(*)::int as n from work_events where work_id = $1 and type = 'qa_started'
          and id > coalesce((select max(id) from work_events where work_id = $1 and type = 'qa_completed'), 0)`,
      [id],
    );
    if (r!.n >= 3) continue;
    await q(`insert into work_events(work_id, type) values ($1, 'qa_started')`, [id]);
    return id;
  }
  return null;
}
