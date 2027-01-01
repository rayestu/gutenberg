import { yearLabel } from "./format";
import { q, one } from "./db";
import type { Paragraph } from "./text";

export interface BookParagraph {
  id: string;
  source: string;
  translated: string;
  heading?: boolean;
}

export interface BookChunk {
  chunkId: number;
  index: number;
  heading: string | null;
  paragraphs: BookParagraph[];
}

export interface BookData {
  work: {
    id: number;
    slug: string;
    title: string;
    author: string;
    language: string;
    genres: string[];
    primaryGenre?: string | null;
    subjects: string[];
    description: string | null;
    gutenbergId: number;
    yearLabel: string | null;
  };
  officialTitle: { title: string; source: string } | null;
  chunks: BookChunk[];
  totalChunks: number;
  missingChunks: number[];
  modelLine?: string;
}

export async function getAssembledBook(workId: number): Promise<BookData | null> {
  const work = await one<{
    id: number;
    slug: string;
    title: string;
    author_text: string;
    language: string;
    genres: string[];
    primary_genre: string | null;
    subjects: string[];
    description: string | null;
    gutenberg_id: number;
    original_year: number | null;
    original_year_label: string | null;
  }>(
    `select w.id, w.slug, w.title, w.author_text, w.language, w.genres, w.primary_genre, w.subjects, w.description, e.gutenberg_id, w.original_year, w.original_year_label
       from works w join editions e on e.work_id = w.id and e.is_primary where w.id = $1`,
    [workId],
  );
  if (!work) return null;

  const ot = await one<{ title: string; source: string }>(
    `select title, source from official_titles where work_id = $1 order by id desc limit 1`,
    [workId],
  );

  const chunkRows = await q<{ id: number; chunk_index: number; paragraphs: Paragraph[]; heading: string | null }>(
    `select id, chunk_index, paragraphs, heading from chunks where work_id = $1 order by chunk_index`,
    [workId],
  );
  const accepted = await q<{ chunk_id: number; paragraphs: Array<{ id: string; text: string }> }>(
    `select chunk_id, paragraphs from chunk_submissions where work_id = $1 and status = 'accepted'`,
    [workId],
  );
  const acceptedByChunk = new Map<number, Array<{ id: string; text: string }>>();
  for (const a of accepted) acceptedByChunk.set(a.chunk_id, a.paragraphs);

  const chunks: BookChunk[] = [];
  const missingChunks: number[] = [];
  for (const c of chunkRows) {
    const tr = acceptedByChunk.get(c.id);
    if (!tr) {
      missingChunks.push(c.chunk_index);
      continue;
    }
    const trById = new Map(tr.map((p) => [p.id, p.text]));
    chunks.push({
      chunkId: c.id,
      index: c.chunk_index,
      heading: c.heading,
      paragraphs: c.paragraphs.map((p) => ({
        id: p.id,
        source: p.text,
        translated: trById.get(p.id) ?? "",
        heading: p.heading,
      })),
    });
  }

  return {
    work: {
      id: work.id,
      slug: work.slug,
      title: work.title,
      author: displayAuthor(work.author_text),
      language: work.language,
      genres: work.genres ?? [],
      primaryGenre: work.primary_genre,
      subjects: work.subjects ?? [],
      description: work.description,
      gutenbergId: work.gutenberg_id,
      yearLabel: yearLabel(work.original_year, work.original_year_label),
    },
    officialTitle: ot,
    chunks,
    totalChunks: chunkRows.length,
    missingChunks,
  };
}

/** Plain-language display of an author string ("Austen, Jane, 1775-1817" -> "Jane Austen"). */
export function displayAuthor(authorText: string): string {
  if (!authorText) return "Tanpa penulis";
  return authorText
    .split(";")
    .map((part) => {
      const cleaned = part
        .replace(/\[[^\]]+\]/g, "")
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/,\s*\d{1,4}\??\s*(?:B\.?C\.?E?\.?)?\s*[-–—]\s*\d{0,4}\??\s*(?:B\.?C\.?E?\.?)?/gi, "")
        .replace(/,\s*\d{4}\??\s*$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const i = cleaned.indexOf(",");
      if (i === -1) return cleaned;
      const last = cleaned.slice(0, i).trim();
      const rest = cleaned.slice(i + 1).trim();
      if (/^(emperor|king|queen|pope|saint|st\.|sir|dame|lord|lady|prince|princess|duke|duchess|count|countess|tsar|khan|sultan|caliph)\b/i.test(rest)) {
        return `${rest} ${last}`;
      }
      return `${rest} ${last}`.trim();
    })
    .filter(Boolean)
    .join("; ");
}
