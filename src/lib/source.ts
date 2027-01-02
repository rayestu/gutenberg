import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getPool, q, one } from "./db";
import { estimateTokens, stripGutenbergBoilerplate, parseParagraphs, chunkParagraphs, buildGlossary, countWords } from "./text";
import { sha256Hex } from "./hash";

const CACHE_DIR = path.resolve(process.cwd(), "data/cache/texts");

// The cache only saves downloads during local work. Workers have no lasting
// disk, and a failed write must not stop a claim.
function cacheWrite(file: string, text: string): void {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(file, text);
  } catch {
    /* not cached */
  }
}

const UA = "buku-klasik-gratis/0.1 (+https://github.com/; translation project)";

async function fetchText(url: string): Promise<string | null> {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(45_000) });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString("utf8");
  return text.includes("\uFFFD") ? buf.toString("latin1") : text;
}

/** Download (and cache on disk) the UTF-8 plain text of a Gutenberg ebook. */
export async function fetchGutenbergText(gutenbergId: number): Promise<string> {
  const file = path.join(CACHE_DIR, `pg${gutenbergId}.txt`);
  if (existsSync(file)) return readFileSync(file, "utf8");
  const urls = [
    `https://www.gutenberg.org/cache/epub/${gutenbergId}/pg${gutenbergId}.txt`,
    `https://www.gutenberg.org/ebooks/${gutenbergId}.txt.utf-8`,
    `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}-0.txt`,
    `https://www.gutenberg.org/files/${gutenbergId}/${gutenbergId}.txt`,
  ];
  for (const url of urls) {
    try {
      const text = await fetchText(url);
      if (text && text.length > 200) {
        cacheWrite(file, text);
        return text;
      }
    } catch {
      // try next mirror
    }
  }
  throw new Error(`Could not download Gutenberg text #${gutenbergId}`);
}

export interface PreparedSource {
  gutenbergId: number;
  paragraphs: number;
  chunks: number;
  words: number;
  tokens: number;
  glossary: number;
  hadStartMarker: boolean;
  hadEndMarker: boolean;
  removedBrandingLines: number;
  alreadyPrepared: boolean;
}

/**
 * Fetch the source of a work, strip Gutenberg boilerplate, parse paragraphs,
 * chunk it and build a name glossary. Idempotent: if chunks already exist the
 * work is left untouched (chunks are immutable once claims may reference them).
 */
export async function prepareWorkSource(workId: number): Promise<PreparedSource> {
  const work = await one<{ id: number; title: string; language: string; status: string; gutenberg_id: number; chunk_count: number | null }>(
    `select w.id, w.title, w.language, w.status, e.gutenberg_id, w.chunk_count
       from works w join editions e on e.work_id = w.id and e.is_primary
      where w.id = $1`,
    [workId],
  );
  if (!work) throw new Error(`Work ${workId} not found`);

  const existing = await one<{ n: number }>(`select count(*)::int as n from chunks where work_id = $1`, [workId]);
  if (existing && existing.n > 0) {
    return {
      gutenbergId: work.gutenberg_id,
      paragraphs: 0,
      chunks: existing.n,
      words: 0,
      tokens: 0,
      glossary: 0,
      hadStartMarker: true,
      hadEndMarker: true,
      removedBrandingLines: 0,
      alreadyPrepared: true,
    };
  }

  const raw = await fetchGutenbergText(work.gutenberg_id);
  const stripped = stripGutenbergBoilerplate(raw);
  const paragraphs = parseParagraphs(stripped.text, work.language);
  if (paragraphs.length === 0) throw new Error(`No paragraphs parsed for work ${workId} (pg ${work.gutenberg_id})`);
  const drafts = chunkParagraphs(paragraphs);
  const glossary = buildGlossary(paragraphs, work.title, work.language);
  const fullText = paragraphs.map((p) => p.text).join("\n\n");
  const words = countWords(fullText);
  const tokens = estimateTokens(fullText);

  const client = await getPool().connect();
  try {
    await client.query("begin");
    for (const c of drafts) {
      await client.query(
        `insert into chunks(work_id, chunk_index, paragraph_start, paragraph_end, paragraphs, heading, source_chars, token_estimate)
         values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [workId, c.index, c.paragraphStart, c.paragraphEnd, JSON.stringify(c.paragraphs), c.heading, c.sourceChars, c.tokenEstimate],
      );
    }
    for (const g of glossary) {
      await client.query(
        `insert into glossaries(work_id, term, rendering, kind, notes) values ($1,$2,$3,$4,$5)
         on conflict (work_id, term) do nothing`,
        [workId, g.term, g.rendering, g.kind, g.notes ?? null],
      );
    }
    await client.query(
      `update works set word_count = $1, token_estimate = $2, chunk_count = $3, source_fetched_at = now(),
         source_sha256 = $4, updated_at = now() where id = $5`,
      [words, tokens, drafts.length, sha256Hex(raw), workId],
    );
    await client.query(
      `insert into work_events(work_id, type, data) values ($1, 'source_prepared', $2)`,
      [
        workId,
        JSON.stringify({
          gutenberg_id: work.gutenberg_id,
          chunks: drafts.length,
          paragraphs: paragraphs.length,
          tokens,
          had_start_marker: stripped.hadStartMarker,
          had_end_marker: stripped.hadEndMarker,
          removed_branding_lines: stripped.removedBrandingLines,
        }),
      ],
    );
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    const exists = await one<{ n: number }>(`select count(*)::int as n from chunks where work_id = $1`, [workId]);
    if (!exists?.n) throw err;
  } finally {
    client.release();
  }

  return {
    gutenbergId: work.gutenberg_id,
    paragraphs: paragraphs.length,
    chunks: drafts.length,
    words,
    tokens,
    glossary: glossary.length,
    hadStartMarker: stripped.hadStartMarker,
    hadEndMarker: stripped.hadEndMarker,
    removedBrandingLines: stripped.removedBrandingLines,
    alreadyPrepared: false,
  };
}

export async function getGlossary(workId: number) {
  return q<{ term: string; rendering: string; kind: string; notes: string | null }>(
    `select term, rendering, kind, notes from glossaries where work_id = $1 order by id`,
    [workId],
  );
}
