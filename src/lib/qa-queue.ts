import { q } from "./db";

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
