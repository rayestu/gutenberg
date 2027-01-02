import { RANDOM_POOL } from "./limits";
import { NUSANTARA } from "./nusantara";
import { q, one } from "./db";
import { displayAuthor } from "./bookdata";
import { yearLabel } from "./format";
import { GENRES, genreName } from "./genres";
import { BOOK_STATUS_LABEL, CREDIT_PREFIX } from "./config";

export interface WorkCard {
  id: number;
  slug: string;
  title: string;
  officialTitle: string | null;
  /** Language of the source text: "en", "id" or "nl". */
  language: string;
  authorText: string;
  author: string;
  status: string;
  statusLabel: string;
  rightsStatus: string;
  rightsReason: string | null;
  genres: string[];
  primaryGenre: string | null;
  primaryGenreName: string | null;
  gutenbergId: number | null;
  /** First publication, e.g. "1813" or "sekitar 397–400 M"; null when unknown. */
  yearLabel: string | null;
  wordCount: number | null;
  chunkCount: number | null;
  tokenEstimate: number | null;
  curated: boolean;
  curatedOrder: number | null;
  popularityRank: number | null;
  description: string | null;
  acceptedChunks: number;
  progressPct: number | null;
  worker: string | null;
  creditName: string | null;
  creditLine: string | null;
  leaseExpiresAt: string | null;
  publishedAt: string | null;
  modelLine: string | null;
  selectable: boolean;
}

interface RawCard {
  id: number;
  slug: string;
  title: string;
  language: string;
  official_title: string | null;
  author_text: string;
  status: string;
  rights_status: string;
  rights_reason: string | null;
  genres: string[];
  primary_genre: string | null;
  gutenberg_id: number | null;
  original_year: number | null;
  original_year_label: string | null;
  word_count: number | null;
  chunk_count: number | null;
  token_estimate: number | null;
  curated: boolean;
  curated_order: number | null;
  popularity_rank: number | null;
  description: string | null;
  accepted_chunks: number;
  active_count: number;
  worker: string | null;
  active_lease: string | null;
  done_worker: string | null;
  done_count: number;
  done_lease: string | null;
  published_credit_line: string | null;
  published_at: string | null;
  model_line: string | null;
}

const CARD_SELECT = `
select w.id, w.slug, w.title, w.language, w.author_text, w.status, w.rights_status, w.rights_reason,
       w.genres, w.primary_genre, w.original_year, w.original_year_label, w.word_count, w.chunk_count, w.token_estimate,
       w.curated, w.curated_order, w.popularity_rank, w.description,
       e.gutenberg_id,
       (select ot.title from official_titles ot where ot.work_id = w.id order by ot.id desc limit 1) as official_title,
       (select count(*)::int from chunk_submissions cs where cs.work_id = w.id and cs.status = 'accepted') as accepted_chunks,
       act.n as active_count, act.worker as worker, act.lease as active_lease,
       done.worker as done_worker, done.n as done_count, done.lease as done_lease,
       p.credit_snapshot->>'credit_line' as published_credit_line,
       p.published_at as published_at,
       p.credit_snapshot->>'model_line' as model_line
  from works w
  left join editions e on e.work_id = w.id and e.is_primary
  left join lateral (
    select u.display_name as worker, cb.lease_expires_at as lease, 1 as n
      from claim_books cb join claims c on c.id = cb.claim_id join users u on u.id = c.user_id
     where cb.work_id = w.id and cb.status = 'active'
     order by cb.id desc limit 1
  ) act on true
  left join lateral (
    select u.display_name as worker, cb.lease_expires_at as lease, 1 as n
      from claim_books cb join claims c on c.id = cb.claim_id join users u on u.id = c.user_id
     where cb.work_id = w.id and cb.status = 'completed'
     order by cb.completed_at desc nulls last, cb.id desc limit 1
  ) done on true
  left join publications p on p.work_id = w.id
`;

function mapCard(r: RawCard): WorkCard {
  const activeCount = Number(r.active_count ?? 0);
  const doneCount = Number(r.done_count ?? 0);
  const isPublished = r.status === "published" && r.published_credit_line;
  let worker: string | null = null;
  let creditLine: string | null = null;
  let creditName: string | null = null;
  let leaseExpiresAt: string | null = null;
  if (isPublished) {
    creditName = r.done_worker ?? r.worker ?? null;
    creditLine = r.published_credit_line;
    if (creditLine && creditLine.startsWith(CREDIT_PREFIX + " ")) creditName = creditLine.slice(CREDIT_PREFIX.length + 1);
  } else if (activeCount > 0) {
    worker = r.worker;
    creditName = r.worker;
    leaseExpiresAt = r.active_lease ? new Date(r.active_lease).toISOString() : null;
    creditLine = worker ? `${CREDIT_PREFIX} ${worker}` : null;
  } else if (doneCount > 0) {
    creditName = r.done_worker;
    creditLine = r.done_worker ? `${CREDIT_PREFIX} ${r.done_worker}` : null;
    if (r.status === "qa") worker = r.done_worker;
  }
  const chunkCount = r.chunk_count;
  const accepted = Number(r.accepted_chunks ?? 0);
  const progressPct = chunkCount && chunkCount > 0 ? Math.round((accepted / chunkCount) * 100) : null;
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    officialTitle: r.official_title,
    language: r.language,
    authorText: r.author_text,
    author: displayAuthor(r.author_text),
    status: r.status,
    // Readers see one status until the book is out; only its own page mentions the check.
    statusLabel: BOOK_STATUS_LABEL[r.status === "qa" ? "in_progress" : r.status] ?? r.status,
    rightsStatus: r.rights_status,
    rightsReason: r.rights_reason,
    genres: r.genres ?? [],
    primaryGenre: r.primary_genre,
    primaryGenreName: r.primary_genre ? genreName(r.primary_genre) : null,
    gutenbergId: r.gutenberg_id,
    yearLabel: yearLabel(r.original_year, r.original_year_label),
    wordCount: r.word_count,
    chunkCount: r.chunk_count,
    tokenEstimate: r.token_estimate,
    curated: Boolean(r.curated),
    curatedOrder: r.curated_order,
    popularityRank: r.popularity_rank,
    description: r.description,
    acceptedChunks: accepted,
    progressPct,
    worker,
    creditName,
    creditLine,
    leaseExpiresAt,
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null,
    modelLine: r.model_line,
    selectable: r.rights_status === "eligible" && r.status === "available",
  };
}

export interface CatalogueParams {
  q?: string;
  genre?: string;
  status?: string;
  sort?: string;
  page?: number;
  perPage?: number;
  curatedOnly?: boolean;
  /** "nusantara": only books about Indonesia, in shelf order. */
  collection?: string;
  includeIneligible?: boolean;
}

const SORT_SQL: Record<string, string> = {
  populer: "w.curated desc, w.curated_order asc nulls last, w.popularity_rank asc nulls last, w.downloads_30d desc nulls last, w.id asc",
  judul: "w.title asc, w.id asc",
  terbaru: "p.published_at desc nulls last, w.id desc",
  pendek: "w.word_count asc nulls last, w.id asc",
};

function likePattern(s: string): string {
  return `%${s.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export async function searchCatalogue(params: CatalogueParams): Promise<{ items: WorkCard[]; total: number; page: number; perPage: number; pages: number }> {
  const perPage = Math.max(1, Math.min(100, params.perPage ?? 24));
  const page = Math.max(1, params.page ?? 1);
  const where: string[] = [];
  const args: unknown[] = [];
  if (!params.includeIneligible) where.push(`w.rights_status = 'eligible'`);
  where.push(`w.language in ('en','id','nl')`);
  if (params.curatedOnly) where.push(`w.curated = true`);
  args.push(NUSANTARA);
  const shelf = `(select e2.work_id from editions e2 where e2.gutenberg_id = any($${args.length}::int[]))`;
  const nusantara = params.collection === "nusantara";
  if (nusantara) where.push(`w.id in ${shelf}`);
  const rawQ = (params.q || "").trim();
  // The list is sent even when no clause uses it, so Postgres needs its type.
  if (!nusantara && !rawQ) where.push(`$${args.length}::int[] is not null`);
  if (rawQ) {
    const tokens = rawQ.split(/\s+/).filter(Boolean).slice(0, 6);
    for (const t of tokens) {
      args.push(likePattern(t));
      const n = args.length;
      where.push(`(w.title ilike $${n} or w.author_text ilike $${n} or exists (select 1 from official_titles ot where ot.work_id = w.id and ot.title ilike $${n})
        or (w.id in ${shelf} and concat_ws(' ', w.description, array_to_string(w.subjects, ' ')) ilike $${n}))`);
    }
  }
  if (params.genre) {
    args.push(params.genre);
    where.push(`w.primary_genre = $${args.length}`);
  }
  const status = params.status || "semua";
  if (status === "tersedia") where.push(`w.status = 'available'`);
  else if (status === "diklaim" || status === "qa") where.push(`w.status in ('claimed','in_progress','qa')`);
  else if (status === "terbit") where.push(`w.status = 'published'`);
  else if (status === "menunggu") where.push(`w.status = 'needs_review'`);

  const whereSql = where.length ? `where ${where.join(" and ")}` : "";
  const sortSql =
    nusantara && (params.sort || "populer") === "populer"
      ? "array_position($1::int[], e.gutenberg_id) asc nulls last, w.id asc"
      : SORT_SQL[params.sort || "populer"] ?? SORT_SQL.populer;

  const totalRow = await one<{ n: number }>(
    `select count(*)::int as n from works w ${whereSql}`,
    args,
  );
  const total = totalRow?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const pageClamped = Math.min(page, pages);
  const offset = (pageClamped - 1) * perPage;

  const rows = await q<RawCard>(
    `${CARD_SELECT} ${whereSql} order by ${sortSql} limit ${perPage} offset ${offset}`,
    args,
  );
  return { items: rows.map(mapCard), total, page: pageClamped, perPage, pages };
}

/** Random picks for people who do not mind which book they get. Drawn from the most
 *  popular available books, so nobody is handed an obscure pamphlet by surprise. */
export async function listRandomAvailable(limit: number): Promise<WorkCard[]> {
  const rows = await q<RawCard>(
    `${CARD_SELECT} where w.id in (
       select p.id from (
         select w.id from works w
          where w.rights_status = 'eligible' and w.language in ('en','id','nl') and w.status = 'available'
          order by ${SORT_SQL.populer} limit ${RANDOM_POOL}
       ) p order by random() limit $1
     ) order by random()`,
    [limit],
  );
  return rows.map(mapCard);
}

export async function getWorkCard(workId: number): Promise<WorkCard | null> {
  const rows = await q<RawCard>(`${CARD_SELECT} where w.id = $1`, [workId]);
  return rows[0] ? mapCard(rows[0]) : null;
}

export async function getWorkCardBySlug(slug: string): Promise<WorkCard | null> {
  const rows = await q<RawCard>(`${CARD_SELECT} where w.slug = $1`, [slug]);
  return rows[0] ? mapCard(rows[0]) : null;
}

export async function getStats() {
  const row = await one<{
    total_works: number;
    eligible: number;
    needs_review: number;
    ineligible: number;
    curated: number;
    curated_published: number;
    published: number;
    in_progress: number;
    qa: number;
    available: number;
    editions: number;
    error_rate: number | null;
  }>(`
    select
      (select count(*)::int from works where language in ('en','id','nl')) as total_works,
      (select count(*)::int from works where rights_status = 'eligible' and language in ('en','id','nl')) as eligible,
      (select count(*)::int from works where rights_status = 'needs_review' and language in ('en','id','nl')) as needs_review,
      (select count(*)::int from works where rights_status = 'ineligible' and language in ('en','id','nl')) as ineligible,
      (select count(*)::int from works where curated and language in ('en','id','nl')) as curated,
      (select count(*)::int from works where curated and status = 'published' and language in ('en','id','nl')) as curated_published,
      (select count(*)::int from works where status = 'published' and language in ('en','id','nl')) as published,
      (select count(*)::int from works where status in ('claimed','in_progress','qa') and language in ('en','id','nl')) as in_progress,
      (select count(*)::int from works where status = 'qa' and language in ('en','id','nl')) as qa,
      (select count(*)::int from works where status = 'available' and language in ('en','id','nl')) as available,
      (select count(*)::int from editions e join works w on w.id = e.work_id where w.language in ('en','id','nl')) as editions,
      (select round(100.0 * count(*) filter (where status = 'rejected') / nullif(count(*), 0)::numeric, 1)::float from chunk_submissions where submitted_at > now() - interval '7 days') as error_rate
  `);
  const meta = await one<{ value: { year?: number; threshold?: number } }>(`select value from meta where key = 'catalogue_stats'`);
  return {
    totalWorks: row?.total_works ?? 0,
    eligible: row?.eligible ?? 0,
    needsReview: row?.needs_review ?? 0,
    ineligible: row?.ineligible ?? 0,
    curated: row?.curated ?? 0,
    curatedPublished: row?.curated_published ?? 0,
    published: row?.published ?? 0,
    inProgress: row?.in_progress ?? 0,
    qa: row?.qa ?? 0,
    available: row?.available ?? 0,
    editions: row?.editions ?? 0,
    year: meta?.value?.year ?? 2026,
    threshold: meta?.value?.threshold ?? 1955,
    validationErrorRate: row?.error_rate ?? null,
  };
}

export async function getGenreCounts(): Promise<Array<{ slug: string; name: string; description: string; count: number; curated: number; published: number }>> {
  const rows = await q<{ primary_genre: string; n: number; curated: number; published: number }>(
    `select primary_genre, count(*)::int as n,
            count(*) filter (where curated)::int as curated,
            count(*) filter (where status = 'published')::int as published
       from works where rights_status = 'eligible' and language in ('en','id','nl') and primary_genre is not null
      group by primary_genre`,
  );
  const by = new Map(rows.map((r) => [r.primary_genre, r]));
  return GENRES.map((g) => ({
    slug: g.slug,
    name: g.name,
    description: g.description,
    count: by.get(g.slug)?.n ?? 0,
    curated: by.get(g.slug)?.curated ?? 0,
    published: by.get(g.slug)?.published ?? 0,
  }));
}

/** Published books, newest first (home page + profile). */
/** Published books readers look for most, by Project Gutenberg download rank. */
export async function listPopularPublished(limit = 6): Promise<WorkCard[]> {
  const rows = await q<RawCard>(
    `${CARD_SELECT} where w.status = 'published' and w.language in ('en','id','nl')
     order by w.popularity_rank asc nulls last, w.curated_order asc nulls last, w.id asc limit ${limit}`,
  );
  return rows.map(mapCard);
}

/** Curated queue: curated, eligible, not yet published, ordered by curated order. */
export async function listCuratedQueue(limit = 10, excludePublished = true): Promise<WorkCard[]> {
  const rows = await q<RawCard>(
    `${CARD_SELECT} where w.curated and w.rights_status = 'eligible' and w.language in ('en','id','nl') ${excludePublished ? "and w.status <> 'published'" : ""}
     order by w.curated_order asc nulls last, w.id asc limit ${limit}`,
  );
  return rows.map(mapCard);
}

export async function listCuratedAll(): Promise<WorkCard[]> {
  const rows = await q<RawCard>(`${CARD_SELECT} where w.curated order by w.curated_order asc nulls last, w.id asc`);
  return rows.map(mapCard);
}

export async function listRightsReview(limit = 60): Promise<WorkCard[]> {
  const rows = await q<RawCard>(
    `${CARD_SELECT} where w.rights_status = 'needs_review' and w.status = 'needs_review'
     order by w.popularity_rank asc nulls last, w.downloads_30d desc nulls last, w.id asc limit ${limit}`,
  );
  return rows.map(mapCard);
}

export async function getWorkRightsAudit(workId: number) {
  const work = await one<{ rights_status: string; rights_reason: string | null; rights_checked_at: string | null }>(
    `select rights_status, rights_reason, rights_checked_at from works where id = $1`,
    [workId],
  );
  const checks = await q<{
    rule: string;
    publication_year: number;
    status: string;
    max_death_year: number | null;
    reason: string | null;
    creators: Array<{ name: string; role: string; death_year: number | null; death_known: boolean }>;
    flags: string[];
    checked_at: string;
  }>(`select rule, publication_year, status, max_death_year, reason, creators, flags, checked_at from rights_checks where work_id = $1 order by id desc`, [workId]);
  const events = await q<{ id: number; type: string; data: any; created_at: string }>(
    `select id, type, data, created_at from work_events where work_id = $1 order by id desc limit 40`,
    [workId],
  );
  return { work, checks, events };
}

export async function listAdminRightsDecisions(limit = 30) {
  return q<{ id: number; title: string; author_text: string; rights_status: string; rights_reason: string | null; updated_at: string; gutenberg_id: number | null }>(
    `select w.id, w.title, w.author_text, w.rights_status, w.rights_reason, w.updated_at, e.gutenberg_id
       from works w left join editions e on e.work_id = w.id and e.is_primary
      where w.rights_status in ('eligible','ineligible') and w.rights_reason ilike '%admin%'
      order by w.updated_at desc limit ${limit}`,
  );
}
