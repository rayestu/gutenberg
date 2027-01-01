// M0 — Catalogue ingestion.
// Downloads the Project Gutenberg catalogue CSV + 30-day popularity list,
// deduplicates editions into works, runs the Indonesian rights filter, maps
// genres and records chunk/token estimates.
//
// Usage: bun scripts/ingest-catalogue.ts [--refresh]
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
import { CURATED } from "../src/lib/curation";
import type { PoolClient } from "pg";

const ROOT = path.resolve(import.meta.dir, "..");
const CACHE = path.join(ROOT, "data/cache");
mkdirSync(CACHE, { recursive: true });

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
    if (!Number.isFinite(gutenbergId)) continue;
    const title = row[iTitle].replace(/\s+/g, " ").trim();
    if (!title) continue;
    const authorText = (row[iAuthors] || "").replace(/\s+/g, " ").trim();
    const language = primaryLanguage(row[iLang] || "en");
    if (language !== "en" && language !== "id") continue;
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
    const key = `${authorKey}|${normTitleForGroup(title)}`;
    const g = groups.get(key);
    if (g) g.editions.push(edition);
    else groups.set(key, { editions: [edition] });
  }
  console.log(`[ingest] text rows=${textRows}, distinct works=${groups.size}`);

  // ---- Choose primary edition & evaluate rights/genres ----------------------
  const works: WorkGroup[] = [];
  for (const [key, g] of groups) {
    const editions = g.editions.sort((a, b) => {
      const aEn = a.language === "en" ? 0 : 1;
      const bEn = b.language === "en" ? 0 : 1;
      if (aEn !== bEn) return aEn - bEn;
      return a.gutenbergId - b.gutenbergId;
    });
    const primary = editions[0];
    const rights = evaluateRights(primary.creators, year);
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
    await client.query("truncate table authors, works, editions, work_authors, rights_checks, genres restart identity cascade");

    // Genres
    const { GENRES } = await import("../src/lib/genres");
    for (let i = 0; i < GENRES.length; i++) {
      await client.query("insert into genres(slug, name, description, sort) values ($1,$2,$3,$4)", [
        GENRES[i].slug,
        GENRES[i].name,
        GENRES[i].description,
        i,
      ]);
    }

    // Authors (dedupe by raw string)
    const authorIdByRaw = new Map<string, number>();
    const allCreators = new Map<string, Creator>();
    for (const w of works) for (const c of w.primary.creators) if (!allCreators.has(c.raw)) allCreators.set(c.raw, c);
    const authorList = [...allCreators.values()];
    for (let i = 0; i < authorList.length; i += 400) {
      const batch = authorList.slice(i, i + 400);
      const values: unknown[] = [];
      const tuples: string[] = [];
      batch.forEach((c, j) => {
        const b = j * 9;
        tuples.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9})`);
        values.push(c.raw, c.name, c.displayName, c.sortName, c.role, c.birthYear, c.deathYear, c.deathKnown, c.isCorporate);
      });
      const res = await client.query(
        `insert into authors(raw, name, display_name, sort_name, role, birth_year, death_year, death_known, is_corporate)
         values ${tuples.join(",")} returning id, raw`,
        values,
      );
      for (const row of res.rows) authorIdByRaw.set(row.raw, row.id);
    }

    // Works
    const ids = new Set<string>();
    for (const w of works) {
      let s = w.slug;
      let n = 2;
      while (ids.has(s)) s = `${w.slug.slice(0, 85)}-${n++}`;
      w.slug = s;
      ids.add(s);
    }
    const workIdBySlug = new Map<string, number>();
    const workIdByGutenberg = new Map<number, number>();
    for (let i = 0; i < works.length; i += 300) {
      const batch = works.slice(i, i + 300);
      const values: unknown[] = [];
      const tuples: string[] = [];
      batch.forEach((w, j) => {
        const b = j * 17;
        tuples.push(
          `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10},$${b + 11},$${b + 12},$${b + 13},$${b + 14},$${b + 15},$${b + 16},$${b + 17})`,
        );
        const p = w.primary;
        const primaryAuthor = p.creators.find((c) => c.role === "author") || p.creators[0] || null;
        const top = pop.get(p.gutenbergId);
        const rightStatus = w.rights.status;
        const workStatus =
          rightStatus === "eligible" ? "available" : rightStatus === "ineligible" ? "unavailable_rights" : "needs_review";
        values.push(
          w.slug,
          p.title,
          normTitleForGroup(p.title),
          p.authorText,
          primaryAuthor ? authorIdByRaw.get(primaryAuthor.raw) : null,
          p.language,
          p.issuedYear,
          p.subjects,
          p.bookshelves,
          p.locc,
          w.genres,
          w.genres[0],
          workStatus,
          rightStatus,
          w.rights.reason,
          top?.rank ?? null,
          top?.downloads ?? null,
        );
      });
      const res = await client.query(
        `insert into works(slug, title, title_norm, author_text, primary_author_id, language, issued_year,
           subjects, bookshelves, locc, genres, primary_genre, status, rights_status, rights_reason, popularity_rank, downloads_30d)
         values ${tuples.join(",")} returning id, slug`,
        values,
      );
      for (const row of res.rows) workIdBySlug.set(row.slug, row.id);
    }
    works.forEach((w) => workIdByGutenberg.set(w.primary.gutenbergId, workIdBySlug.get(w.slug)!));

    // Editions
    const editionRows: Array<[number, number, string, string, string | null, boolean]> = [];
    for (const w of works) {
      const wid = workIdBySlug.get(w.slug)!;
      for (const e of w.editions) {
        editionRows.push([wid, e.gutenbergId, e.title, e.language, e.issued, e.gutenbergId === w.primary.gutenbergId]);
      }
    }
    for (let i = 0; i < editionRows.length; i += 400) {
      const batch = editionRows.slice(i, i + 400);
      const values: unknown[] = [];
      const tuples: string[] = [];
      batch.forEach((e, j) => {
        const b = j * 6;
        tuples.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6})`);
        values.push(...e);
      });
      await client.query(
        `insert into editions(work_id, gutenberg_id, title, language, issued, is_primary) values ${tuples.join(",")}`,
        values,
      );
    }

    // Work authors
    const waRows: Array<[number, number, string, number]> = [];
    for (const w of works) {
      const wid = workIdBySlug.get(w.slug)!;
      w.primary.creators.forEach((c, idx) => {
        waRows.push([wid, authorIdByRaw.get(c.raw)!, c.role, idx]);
      });
    }
    for (let i = 0; i < waRows.length; i += 500) {
      const batch = waRows.slice(i, i + 500);
      const values: unknown[] = [];
      const tuples: string[] = [];
      batch.forEach((e, j) => {
        const b = j * 4;
        tuples.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4})`);
        values.push(...e);
      });
      await client.query(
        `insert into work_authors(work_id, author_id, role, position) values ${tuples.join(",")} on conflict do nothing`,
        values,
      );
    }

    // Rights checks
    const rcRows = works.map((w) => {
      const wid = workIdBySlug.get(w.slug)!;
      const creators = w.rights.creators.map((c) => ({
        raw: c.raw,
        name: c.name,
        role: c.role,
        death_year: c.deathYear,
        death_known: c.deathKnown,
        is_corporate: c.isCorporate,
      }));
      return [wid, RIGHTS_RULE, year, w.rights.status, w.rights.maxCreatorDeathYear, w.rights.reason, JSON.stringify(creators), w.rights.flags];
    });
    for (let i = 0; i < rcRows.length; i += 400) {
      const batch = rcRows.slice(i, i + 400);
      const values: unknown[] = [];
      const tuples: string[] = [];
      batch.forEach((e, j) => {
        const b = j * 8;
        tuples.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`);
        values.push(...e);
      });
      await client.query(
        `insert into rights_checks(work_id, rule, publication_year, status, max_death_year, reason, creators, flags)
         values ${tuples.join(",")}`,
        values,
      );
    }

    // Curated list (by primary PG ebook id), descriptions and official titles
    await applyCuration(client, workIdByGutenberg);
    const { DESCRIPTIONS, OFFICIAL_TITLES } = await import("../src/lib/curation");
    for (const [gidStr, desc] of Object.entries(DESCRIPTIONS)) {
      const wid = workIdByGutenberg.get(Number(gidStr));
      if (wid) await client.query("update works set description = $1 where id = $2", [desc, wid]);
    }
    await client.query("delete from official_titles");
    for (const ot of OFFICIAL_TITLES) {
      const wid = workIdByGutenberg.get(ot.gutenbergId);
      if (!wid) continue;
      await client.query("insert into official_titles(work_id, title, source, source_url, notes) values ($1,$2,$3,$4,$5)", [
        wid,
        ot.title,
        ot.source,
        ot.sourceUrl ?? null,
        ot.notes ?? null,
      ]);
    }

    // Stats -> meta
    const statsRes = await client.query(`
      select
        (select count(*)::int from works) as works,
        (select count(*)::int from works where rights_status='eligible') as eligible,
        (select count(*)::int from works where rights_status='ineligible') as ineligible,
        (select count(*)::int from works where rights_status='needs_review') as needs_review,
        (select count(*)::int from editions) as editions,
        (select count(*)::int from works where curated) as curated,
        (select count(*)::int from works where language in ('en','id')) as en_id_works
    `);
    const stats = { ...statsRes.rows[0], year, threshold, ingested_at: new Date().toISOString(), top30: top30.length };
    await client.query(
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

async function applyCuration(client: PoolClient, workIdByGutenberg: Map<number, number>) {
  await client.query("update works set curated = false, curated_order = null");
  let order = 0;
  const missing: number[] = [];
  for (const gid of CURATED) {
    const wid = workIdByGutenberg.get(gid);
    if (!wid) {
      missing.push(gid);
      continue;
    }
    order++;
    await client.query("update works set curated = true, curated_order = $1 where id = $2", [order, wid]);
  }
  console.log(`[ingest] curated: ${order} marked, ${missing.length} ids not found as primary editions: ${missing.join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
