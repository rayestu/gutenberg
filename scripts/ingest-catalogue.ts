// M0 — Catalogue ingestion.
// Downloads the Project Gutenberg catalogue CSV + 30-day popularity list,
// deduplicates editions into works, runs the Indonesian rights filter, maps
// genres and records chunk/token estimates.
//
// Safe to run again: existing works keep their id, slug, chunks, claims and
// translations. Only metadata, rights and popularity are refreshed.
//
// Sources are English and Indonesian, plus the Dutch books in nusantara.ts.
// --only-dutch adds or refreshes just those and leaves the rest untouched.
//
// Usage: bun scripts/ingest-catalogue.ts [--refresh] [--only-dutch]
import "./load-env";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getPool, closePool } from "../src/lib/db";
import { parseCSV } from "../src/lib/csv";
import {
  evaluateRights,
  maxDeathYearFor,
  parseCreators,
  publicationYear,
  slugify,
  RIGHTS_RULE,
  type Creator,
  type RightsEvaluation,
} from "../src/lib/rights";
import { mapGenres } from "../src/lib/genres";
import { BLOCKED } from "../src/lib/curation";
import { DUTCH_SOURCES } from "../src/lib/nusantara";
import { applyCuration } from "../src/lib/apply-curation";

const ROOT = path.resolve(import.meta.dir, "..");
const CACHE = path.join(ROOT, "data/cache");
mkdirSync(CACHE, { recursive: true });

const ONLY_DUTCH = process.argv.includes("--only-dutch");
const REFRESH = process.argv.includes("--refresh");
const CATALOG_URL = "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv";
const TOP_URL = "https://www.gutenberg.org/browse/scores/top";

async function fetchCached(url: string, file: string): Promise<string> {
  const full = path.join(CACHE, file);
  if (!REFRESH && existsSync(full)) return readFileSync(full, "utf8");
  console.log(`[ingest] downloading ${url}`);
  const res = await fetch(url, { headers: { "user-agent": "buku-klasik-gratis/0.1 (catalogue ingestion)" } });
  if (!res.ok) throw new Error(`fetch ${url} failed: ${res.status}`);
  const text = await res.text();
  writeFileSync(full, text);
  return text;
}

interface TopEntry {
  rank: number;
  gutenbergId: number;
  downloads: number;
}

function parseTop30(html: string): TopEntry[] {
  const start = html.indexOf('id="books-last30"');
  if (start === -1) return [];
  const rest = html.slice(start);
  const next = rest.indexOf("<h2", 10);
  const section = next === -1 ? rest : rest.slice(0, next);
  const out: TopEntry[] = [];
  const re = /href="\/ebooks\/(\d+)"[^>]*>([^<]*)\((\d+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(section))) {
    out.push({ rank: out.length + 1, gutenbergId: Number(m[1]), downloads: Number(m[3]) });
  }
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normTitleForGroup(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .split(/;|:|\s+or,\s+/)[0]
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface RowEdition {
  gutenbergId: number;
  title: string;
  language: string;
  issued: string | null;
  issuedYear: number | null;
  authorText: string;
  creators: Creator[];
  subjects: string[];
  bookshelves: string[];
  locc: string[];
}

function splitList(s: string): string[] {
  return s
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
}

function primaryLanguage(lang: string): string {
  return (lang.split(";")[0] || "en").trim();
}

interface WorkGroup {
  key: string;
  editions: RowEdition[];
  primary: RowEdition;
  rights: RightsEvaluation;
  genres: string[];
  slug: string;
}

async function main() {
  const started = Date.now();
  const pool = getPool();
  const csvText = await fetchCached(CATALOG_URL, "pg_catalog.csv");
  const topHtml = await fetchCached(TOP_URL, "top.html");
  const top30 = parseTop30(topHtml);
  console.log(`[ingest] top-30d entries parsed: ${top30.length}`);

  const rows = parseCSV(csvText);
  const header = rows[0];
  const col = (name: string) => header.indexOf(name);
  const iId = col("Text#");
  const iType = col("Type");
  const iIssued = col("Issued");
  const iTitle = col("Title");
  const iLang = col("Language");
  const iAuthors = col("Authors");
  const iSubjects = col("Subjects");
  const iLocc = col("LoCC");
  const iShelves = col("Bookshelves");

  const year = publicationYear();
  const threshold = maxDeathYearFor(year);

  // ---- Parse + group editions into works ------------------------------------
  const groups = new Map<string, { editions: RowEdition[] }>();
  let textRows = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < header.length) continue;
    if (row[iType] !== "Text") continue;
    textRows++;
    const gutenbergId = Number(row[iId]);
    if (!Number.isFinite(gutenbergId) || BLOCKED.includes(gutenbergId)) continue;
    const title = row[iTitle].replace(/\s+/g, " ").trim();
    if (!title) continue;
    const authorText = (row[iAuthors] || "").replace(/\s+/g, " ").trim();
    const language = primaryLanguage(row[iLang] || "en");
    const dutch = language === "nl" && DUTCH_SOURCES.includes(gutenbergId);
    if (!dutch && (ONLY_DUTCH || (language !== "en" && language !== "id"))) continue;
    const creators = parseCreators(authorText);
    const issued = row[iIssued]?.trim() || null;
    const issuedYear = issued ? Number(issued.slice(0, 4)) || null : null;
    const edition: RowEdition = {
      gutenbergId,
      title,
      language,
      issued,
      issuedYear,
      authorText,
      creators,
      subjects: splitList(row[iSubjects] || ""),
      bookshelves: splitList(row[iShelves] || ""),
      locc: splitList(row[iLocc] || ""),
    };
    const primaryAuthor = creators.find((c) => c.role === "author") || creators[0];
    const authorKey = primaryAuthor ? primaryAuthor.sortName.toLowerCase().replace(/[^a-z0-9]+/g, "") : "anon";
    // A Dutch original stays a book of its own next to an English translation.
    const key = `${dutch ? "nl|" : ""}${authorKey}|${normTitleForGroup(title)}`;
    const g = groups.get(key);
    if (g) g.editions.push(edition);
    else groups.set(key, { editions: [edition] });
  }
  console.log(`[ingest] text rows=${textRows}, distinct works=${groups.size}`);

  // ---- Choose primary edition & evaluate rights/genres ----------------------
  const works: WorkGroup[] = [];
  for (const [key, g] of groups) {
    // Prefer an edition we may publish: one duplicate can carry a protected
    // illustrator or translator while another is clean.
    const ranked = g.editions
      .map((edition) => ({ edition, rights: evaluateRights(edition.creators, year) }))
      .sort(
        (a, b) =>
          Number(a.rights.status !== "eligible") - Number(b.rights.status !== "eligible") ||
          Number(a.edition.language !== "en") - Number(b.edition.language !== "en") ||
          a.edition.gutenbergId - b.edition.gutenbergId,
      );
    const editions = ranked.map((r) => r.edition);
    const primary = editions[0];
    const rights = ranked[0].rights;
    const genres = mapGenres({
      subjects: primary.subjects,
      bookshelves: primary.bookshelves,
      locc: primary.locc,
      title: primary.title,
    });
    const slug = `${slugify(primary.title) || "buku"}-${primary.gutenbergId}`.slice(0, 90);
    works.push({ key, editions, primary, rights, genres, slug });
  }

  // Popularity from top-30-day list (keyed by primary edition id)
  const pop = new Map<number, TopEntry>();
  for (const t of top30) pop.set(t.gutenbergId, t);

  // ---- Persist ---------------------------------------------------------------
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Genres
    const { GENRES } = await import("../src/lib/genres");
    for (let i = 0; i < GENRES.length; i++) {
      await client.query(
        `insert into genres(slug, name, description, sort) values ($1,$2,$3,$4)
         on conflict (slug) do update set name = excluded.name, description = excluded.description, sort = excluded.sort`,
        [GENRES[i].slug, GENRES[i].name, GENRES[i].description, i],
      );
    }

    /** Send rows as JSON in batches; `sql` reads them as x(...). */
    const batched = async (label: string, rows: unknown[], size: number, sql: string) => {
      const t = Date.now();
      const out: any[] = [];
      for (let i = 0; i < rows.length; i += size) out.push(...(await client.query(sql, [JSON.stringify(rows.slice(i, i + size))])).rows);
      console.log(`[ingest] ${label}: ${rows.length} rows, ${((Date.now() - t) / 1000).toFixed(1)}s`);
      return out;
    };

    // What is already in the database, by Project Gutenberg id.
    const existing = (
      await client.query(`
        select w.id, w.slug, w.chunk_count, e.gutenberg_id, e.is_primary
          from editions e join works w on w.id = e.work_id`)
    ).rows as Array<{ id: number; slug: string; chunk_count: number | null; gutenberg_id: number; is_primary: boolean }>;
    const byEdition = new Map(existing.map((r) => [r.gutenberg_id, r]));
    const primaryOf = new Map(existing.filter((r) => r.is_primary).map((r) => [r.id, r.gutenberg_id]));
    const slugs = new Set(existing.map((r) => r.slug));
    const firstRun = existing.length === 0;

    const workId = new Map<WorkGroup, number>();
    const taken = new Set<number>();
    const fresh: WorkGroup[] = [];
    for (const w of works) {
      const hit = byEdition.get(w.primary.gutenbergId) ?? w.editions.map((e) => byEdition.get(e.gutenbergId)).find(Boolean);
      if (hit && !taken.has(hit.id)) {
        taken.add(hit.id);
        workId.set(w, hit.id);
        // Once a book has been split into chunks its source edition is fixed.
        const currentPrimary = primaryOf.get(hit.id);
        if (hit.chunk_count && currentPrimary && currentPrimary !== w.primary.gutenbergId) {
          const kept = w.editions.find((e) => e.gutenbergId === currentPrimary);
          if (kept) {
            w.primary = kept;
            w.rights = evaluateRights(kept.creators, year);
          }
        }
      } else if (!hit) fresh.push(w);
    }
    console.log(`[ingest] existing works matched=${workId.size}, new works=${fresh.length}`);

    // Authors (dedupe by raw string)
    const authorIdByRaw = new Map<string, number>();
    const allCreators = new Map<string, Creator>();
    for (const w of works) for (const c of w.primary.creators) if (!allCreators.has(c.raw)) allCreators.set(c.raw, c);
    await batched("authors", 
      [...allCreators.values()].map((c) => ({
        raw: c.raw, name: c.name, display_name: c.displayName, sort_name: c.sortName, role: c.role,
        birth_year: c.birthYear, death_year: c.deathYear, death_known: c.deathKnown, is_corporate: c.isCorporate,
      })),
      2000,
      `insert into authors(raw, name, display_name, sort_name, role, birth_year, death_year, death_known, is_corporate)
       select * from jsonb_to_recordset($1::jsonb) as x(raw text, name text, display_name text, sort_name text, role text,
              birth_year int, death_year int, death_known boolean, is_corporate boolean)
       on conflict (raw) do update set name = excluded.name, display_name = excluded.display_name, sort_name = excluded.sort_name,
              role = excluded.role, birth_year = excluded.birth_year, death_year = excluded.death_year,
              death_known = excluded.death_known, is_corporate = excluded.is_corporate
        where (authors.name, authors.display_name, authors.sort_name, authors.role, authors.birth_year, authors.death_year, authors.death_known, authors.is_corporate)
              is distinct from (excluded.name, excluded.display_name, excluded.sort_name, excluded.role, excluded.birth_year, excluded.death_year, excluded.death_known, excluded.is_corporate)`,
    );
    for (const r of (await client.query(`select id, raw from authors`)).rows) authorIdByRaw.set(r.raw, r.id);

    for (const w of fresh) {
      const base = w.slug;
      for (let n = 2; slugs.has(w.slug); n++) w.slug = `${base.slice(0, 85)}-${n}`;
      slugs.add(w.slug);
    }
    const workRow = (w: WorkGroup) => {
      const p = w.primary;
      const primaryAuthor = p.creators.find((c) => c.role === "author") || p.creators[0] || null;
      const top = w.editions.map((e) => pop.get(e.gutenbergId)).filter((t): t is TopEntry => Boolean(t)).sort((a, b) => a.rank - b.rank)[0];
      return {
        id: workId.get(w) ?? null, slug: w.slug, title: p.title, title_norm: normTitleForGroup(p.title), author_text: p.authorText,
        primary_author_id: primaryAuthor ? authorIdByRaw.get(primaryAuthor.raw) : null, language: p.language, issued_year: p.issuedYear,
        subjects: p.subjects, bookshelves: p.bookshelves, locc: p.locc, genres: w.genres, primary_genre: w.genres[0],
        rights_status: w.rights.status, rights_reason: w.rights.reason,
        status: w.rights.status === "eligible" ? "available" : w.rights.status === "ineligible" ? "unavailable_rights" : "needs_review",
        popularity_rank: top?.rank ?? null, downloads_30d: top?.downloads ?? null,
      };
    };
    const X = `jsonb_to_recordset($1::jsonb) as x(id int, slug text, title text, title_norm text, author_text text, primary_author_id int,
        language text, issued_year int, subjects text[], bookshelves text[], locc text[], genres text[], primary_genre text,
        rights_status text, rights_reason text, status text, popularity_rank int, downloads_30d int)`;

    // Rights an admin decided by hand win over the automatic filter, and a book
    // that is being translated or is published never changes status here.
    const changed = await batched("works (update)", 
      [...workId.keys()].map(workRow),
      1000,
      `update works w set
          title = x.title, title_norm = x.title_norm, author_text = x.author_text, primary_author_id = x.primary_author_id,
          language = x.language, issued_year = x.issued_year, subjects = x.subjects, bookshelves = x.bookshelves, locc = x.locc,
          genres = x.genres, primary_genre = x.primary_genre, popularity_rank = x.popularity_rank, downloads_30d = x.downloads_30d,
          rights_status = case when k.keep then w.rights_status else x.rights_status end,
          rights_reason = case when k.keep then w.rights_reason else x.rights_reason end,
          status = case when k.keep then w.status else x.status end,
          updated_at = case when (w.title, w.author_text, w.genres, w.rights_status, w.rights_reason) is distinct from
                                 (x.title, x.author_text, x.genres, x.rights_status, x.rights_reason) then now() else w.updated_at end
         from ${X}
         join works o on o.id = x.id
        cross join lateral (select o.status in ('claimed','in_progress','qa','published') or coalesce(o.rights_reason, '') ilike '%admin%' as keep) k
        where w.id = x.id
          and (o.title, o.title_norm, o.author_text, o.primary_author_id, o.language, o.issued_year, o.subjects, o.bookshelves, o.locc,
               o.genres, o.primary_genre, o.popularity_rank, o.downloads_30d, o.rights_status, o.rights_reason)
              is distinct from
              (x.title, x.title_norm, x.author_text, x.primary_author_id, x.language, x.issued_year, x.subjects, x.bookshelves, x.locc,
               x.genres, x.primary_genre, x.popularity_rank, x.downloads_30d, x.rights_status, x.rights_reason)
        returning w.id, k.keep, o.rights_status as before, x.rights_status as after, o.author_text is distinct from x.author_text as new_authors`,
    );
    const inserted = await batched("works (new)", 
      fresh.map(workRow),
      1000,
      `insert into works(slug, title, title_norm, author_text, primary_author_id, language, issued_year, subjects, bookshelves, locc,
              genres, primary_genre, status, rights_status, rights_reason, popularity_rank, downloads_30d)
       select slug, title, title_norm, author_text, primary_author_id, language, issued_year, subjects, bookshelves, locc,
              genres, primary_genre, status, rights_status, rights_reason, popularity_rank, downloads_30d from ${X}
       returning id, slug`,
    );
    const idBySlug = new Map(inserted.map((r) => [r.slug, r.id]));
    for (const w of fresh) workId.set(w, idBySlug.get(w.slug)!);

    const conflicts = changed.filter((r) => r.keep && r.before === "eligible" && r.after !== "eligible");
    if (conflicts.length) console.warn(`[ingest] PERIKSA: ${conflicts.length} buku aktif/terbit kini tidak lolos filter: ${conflicts.map((r) => r.id).join(", ")}`);

    // Editions: an edition never moves to another work.
    await batched("editions", 
      [...workId].flatMap(([w, id]) => w.editions.map((e) => ({ work_id: id, gutenberg_id: e.gutenbergId, title: e.title, language: e.language, issued: e.issued }))),
      2000,
      `insert into editions(work_id, gutenberg_id, title, language, issued)
       select * from jsonb_to_recordset($1::jsonb) as x(work_id int, gutenberg_id int, title text, language text, issued date)
       on conflict (gutenberg_id) do update set title = excluded.title, language = excluded.language, issued = excluded.issued
        where (editions.title, editions.language, editions.issued) is distinct from (excluded.title, excluded.language, excluded.issued)`,
    );
    await batched("primary editions", 
      [...workId].map(([w, id]) => ({ work_id: id, gutenberg_id: w.primary.gutenbergId })),
      2000,
      `update editions e set is_primary = (e.gutenberg_id = x.gutenberg_id)
         from jsonb_to_recordset($1::jsonb) as x(work_id int, gutenberg_id int)
        where e.work_id = x.work_id and e.is_primary is distinct from (e.gutenberg_id = x.gutenberg_id)
          and exists (select 1 from editions p where p.work_id = x.work_id and p.gutenberg_id = x.gutenberg_id)`,
    );

    // Work authors: only for works whose creators changed
    const reauthor = new Set<number>([...changed.filter((r) => r.new_authors).map((r) => r.id), ...inserted.map((r) => r.id)]);
    await batched("old work authors", [...reauthor], 5000, `delete from work_authors where work_id in (select value::int from jsonb_array_elements_text($1::jsonb))`);
    await batched("work authors", 
      [...workId].filter(([, id]) => reauthor.has(id)).flatMap(([w, id]) => w.primary.creators.map((c, i) => ({ work_id: id, author_id: authorIdByRaw.get(c.raw), role: c.role, position: i }))),
      4000,
      `insert into work_authors(work_id, author_id, role, position)
       select * from jsonb_to_recordset($1::jsonb) as x(work_id int, author_id int, role text, position int) on conflict do nothing`,
    );

    // Rights history: add a row only when the outcome changed.
    const lastCheck = new Map(
      (await client.query(`select distinct on (work_id) work_id, status, reason, publication_year from rights_checks order by work_id, id desc`)).rows.map(
        (r) => [r.work_id, `${r.status}|${r.reason}|${r.publication_year}`],
      ),
    );
    await batched("rights checks", 
      [...workId].filter(([w, id]) => lastCheck.get(id) !== `${w.rights.status}|${w.rights.reason}|${year}`).map(([w, id]) => ({
        work_id: id, rule: RIGHTS_RULE, publication_year: year, status: w.rights.status, max_death_year: w.rights.maxCreatorDeathYear,
        reason: w.rights.reason, flags: w.rights.flags,
        creators: w.rights.creators.map((c) => ({ raw: c.raw, name: c.name, role: c.role, death_year: c.deathYear, death_known: c.deathKnown, is_corporate: c.isCorporate })),
      })),
      1000,
      `insert into rights_checks(work_id, rule, publication_year, status, max_death_year, reason, creators, flags)
       select x.work_id, x.rule, x.publication_year, x.status, x.max_death_year, x.reason, x.creators, x.flags
         from jsonb_to_recordset($1::jsonb) as x(work_id int, rule text, publication_year int, status text, max_death_year int, reason text, creators jsonb, flags text[])`,
    );

    // The curated list in curation.ts seeds an empty catalogue; afterwards /admin owns it.
    const cur = await applyCuration(client, { resetList: firstRun });
    console.log(`[ingest] curated ids not found: ${cur.missing.join(", ") || "none"}`);

    // Stats -> meta
    const statsRes = await client.query(`
      select
        (select count(*)::int from works) as works,
        (select count(*)::int from works where rights_status='eligible') as eligible,
        (select count(*)::int from works where rights_status='ineligible') as ineligible,
        (select count(*)::int from works where rights_status='needs_review') as needs_review,
        (select count(*)::int from editions) as editions,
        (select count(*)::int from works where curated) as curated,
        (select count(*)::int from works where language in ('en','id','nl')) as en_id_works
    `);
    const stats = { ...statsRes.rows[0], year, threshold, ingested_at: new Date().toISOString(), top30: top30.length };
    if (!ONLY_DUTCH) await client.query(
      `insert into meta(key, value) values ('catalogue_stats', $1)
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [JSON.stringify(stats)],
    );
    await client.query("commit");
    console.log("[ingest] stats:", stats);
    console.log(`[ingest] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
    await closePool();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
