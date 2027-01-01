import type { PoolClient } from "pg";
import { BLOCKED, CURATED, CURATED_GENRES, DESCRIPTIONS, OFFICIAL_TITLES, ORIGINAL_YEARS } from "./curation";
import { mapGenres } from "./genres";

/**
 * Copy the curated list, blurbs, first-publication years and official titles
 * from curation.ts into the database, and remove blocked books nobody has
 * claimed. Apart from those, never touches ids, chunks, claims or
 * submissions. `resetList: false` keeps a curated list edited in /admin.
 */
export async function applyCuration(client: PoolClient, opts: { resetList: boolean }): Promise<{ curated: number; missing: number[] }> {
  await client.query(
    `delete from works w where id in (select work_id from editions where gutenberg_id = any($1::int[]))
        and not exists (select 1 from claim_books where work_id = w.id)
        and not exists (select 1 from chunk_submissions where work_id = w.id)
        and not exists (select 1 from publications where work_id = w.id)`,
    [BLOCKED],
  );
  const ids = [...new Set([...CURATED, ...Object.keys(DESCRIPTIONS), ...Object.keys(ORIGINAL_YEARS), ...OFFICIAL_TITLES.map((o) => o.gutenbergId)].map(Number))];
  const res = await client.query(`select gutenberg_id, work_id from editions where gutenberg_id = any($1::int[])`, [ids]);
  const workOf = new Map<number, number>(res.rows.map((r) => [r.gutenberg_id, r.work_id]));
  const missing = CURATED.filter((gid) => !workOf.has(gid));

  if (opts.resetList) {
    await client.query("update works set curated = false, curated_order = null where curated");
    let order = 0;
    for (const gid of CURATED) {
      const wid = workOf.get(gid);
      if (wid) await client.query("update works set curated = true, curated_order = $1 where id = $2", [++order, wid]);
    }
  }

  const rows = await client.query(`select w.id, w.title, w.subjects, w.bookshelves, w.locc, e.gutenberg_id from works w join editions e on e.work_id = w.id where e.gutenberg_id = any($1::int[])`, [CURATED]);
  for (const r of rows.rows) {
    const auto = mapGenres(r);
    const first = CURATED_GENRES[r.gutenberg_id] ?? auto[0];
    const genres = [first, ...auto.filter((g) => g !== first)].slice(0, 3);
    await client.query("update works set genres = $1, primary_genre = $2 where id = $3 and (genres, primary_genre) is distinct from ($1::text[], $2::text)", [genres, first, r.id]);
  }

  // Blurbs only ever come from this file, so clear any left on the wrong book.
  const described = Object.keys(DESCRIPTIONS).map((g) => workOf.get(Number(g))).filter((x): x is number => Boolean(x));
  await client.query("update works set description = null where description is not null and not (id = any($1::int[]))", [described]);
  for (const [gid, text] of Object.entries(DESCRIPTIONS)) {
    const wid = workOf.get(Number(gid));
    if (wid) await client.query("update works set description = $1 where id = $2 and description is distinct from $1", [text, wid]);
  }
  for (const [gid, y] of Object.entries(ORIGINAL_YEARS)) {
    const wid = workOf.get(Number(gid));
    if (wid) await client.query("update works set original_year = $1, original_year_label = $2 where id = $3", [y.year, y.label ?? null, wid]);
  }
  for (const ot of OFFICIAL_TITLES) {
    const wid = workOf.get(ot.gutenbergId);
    if (!wid) continue;
    await client.query(
      `insert into official_titles(work_id, title, source, source_url, notes)
       select $1,$2,$3,$4,$5 where not exists (select 1 from official_titles where work_id = $1)`,
      [wid, ot.title, ot.source, ot.sourceUrl ?? null, ot.notes ?? null],
    );
  }
  return { curated: CURATED.length - missing.length, missing };
}
