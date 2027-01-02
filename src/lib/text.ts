// Source text cleanup, paragraph parsing, chunking and glossary extraction.
import { DUTCH_FUNCTION_WORDS, dropPrintedIndex, dutchRendering, englishHeading, isDutchNonName } from "./dutch";

export interface Paragraph {
  id: string;
  text: string;
  heading?: boolean;
}

export interface GlossaryEntry {
  term: string;
  rendering: string;
  kind: string;
  notes?: string | null;
}

export interface ChunkDraft {
  index: number;
  paragraphs: Paragraph[];
  heading: string | null;
  paragraphStart: number; // 1-based ordinal in book
  paragraphEnd: number;
  sourceChars: number;
  tokenEstimate: number;
}

export const CHUNK_MIN_TOKENS = 3000;
export const CHUNK_TARGET_TOKENS = 4500;
export const CHUNK_MAX_TOKENS = 6000;

export function countWords(text: string): number {
  const m = text.trim().match(/[A-Za-zÀ-ÿ0-9’'\-]+/g);
  return m ? m.length : 0;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(countWords(text) * 1.33));
}

export interface StrippedSource {
  text: string;
  hadStartMarker: boolean;
  hadEndMarker: boolean;
  removedBrandingLines: number;
}

/** Remove Project Gutenberg header, footer, licence and branding. */
export function stripGutenbergBoilerplate(raw: string): StrippedSource {
  let text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ");

  let hadStartMarker = false;
  let hadEndMarker = false;

  const startRe = /\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*?\*{3}/i;
  const startMatch = startRe.exec(text);
  if (startMatch) {
    text = text.slice(startMatch.index + startMatch[0].length);
    hadStartMarker = true;
  }

  const endRe = /\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*?\*{3}/i;
  const endMatch = endRe.exec(text);
  if (endMatch) {
    text = text.slice(0, endMatch.index);
    hadEndMarker = true;
  } else {
    // Some files have no "END" marker; cut at the standard footer lead-in.
    const footer = /\n(?:End of (?:the )?Project Gutenberg|This file should be named|Updated editions will replace)/i.exec(text);
    if (footer) {
      text = text.slice(0, footer.index);
      hadEndMarker = true;
    }
  }

  // Drop any leftover lines that are Project Gutenberg branding/licence boilerplate.
  let removed = 0;
  text = text
    .split("\n")
    .filter((line) => {
      const isBranding =
        /project\s+gutenberg|gutenberg\.org|pgdp\.net|www\.gutenberg|gutenberg™|gutenberg literary archive/i.test(line) ||
        /^\s*(?:end of|start of)\s+(?:the\s+)?project\s+gutenberg/i.test(line);
      if (isBranding) removed++;
      return !isBranding;
    })
    .join("\n");

  return { text, hadStartMarker, hadEndMarker, removedBrandingLines: removed };
}

const LEADING_META_RE =
  /^(?:produced by|e-?text prepared|prepared by|transcribed from|this ebook|this etext|updated:|credits?:|language:|character set|encoding:|html version|text version|cover|title:|author:|release date|most recently updated|posting date|first posted|copyright|note:)/i;

const DECORATIVE_RE = /^[\s*\-_=~.#•·—–|+<>]+$/;
const ILLUSTRATION_ONLY_RE = /^\[(?:illustration|illustratie|afbeelding|image|plate|frontispiece|picture|photo|map|diagram)[^\]]*\]$/i;

function cleanInline(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .replace(/(^|[^_])_(?!_)/g, "$1") // Gutenberg italics markers, also across paragraphs
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

export function isHeadingText(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 90) return false;
  if (/^(chapter|book|part|volume|act|scene|stave|canto|letter|section|appendix|introduction|preface|foreword|prologue|epilogue|conclusion|contents)\b[\s\S]{0,60}$/i.test(t)) return true;
  if (/^[IVXLCDM]+\.?$/.test(t)) return true;
  if (/^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\.?$/i.test(t)) return true;
  if (t.length <= 60 && t === t.toUpperCase() && /[A-Z]{3}/.test(t) && !/[.!?]$/.test(t) && !/^\d/.test(t)) return true;
  return false;
}

/**
 * Remove "[Illustration: …]" with its caption, also when it runs over several
 * paragraphs. A chapter heading drawn inside the picture stays.
 */
export function dropIllustrations(text: string): string {
  const open = /\[\s*(?:illustration|illustratie|afbeelding|frontispiece)\b/gi;
  let out = "";
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = open.exec(text))) {
    let depth = 0;
    let end = -1;
    for (let i = m.index; i < text.length && i < m.index + 1500; i++) {
      if (text[i] === "[") depth++;
      else if (text[i] === "]" && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    if (end < 0) continue;
    const heading = /^[ \t]*((?:chapter|book|part|letter)\s+(?:[IVXLC]+|\d+)\b[^\n\]]{0,80})/im.exec(text.slice(m.index, end));
    out += text.slice(pos, m.index) + (heading ? `\n\n${heading[1].trim()}\n\n` : "");
    pos = end;
    open.lastIndex = end;
  }
  return out + text.slice(pos);
}

/** Parse cleaned source text into paragraphs with stable IDs. */
export function parseParagraphs(cleanText: string, language = "en"): Paragraph[] {
  const blocks = dropIllustrations(cleanText).split(/\n\s*\n+/);
  const out: Paragraph[] = [];
  let seenContent = false;
  for (const block of blocks) {
    const joined = cleanInline(block);
    if (!joined) continue;
    if (DECORATIVE_RE.test(joined)) continue;
    if (ILLUSTRATION_ONLY_RE.test(joined)) continue;
    // Leading production credits before the real text begins.
    if (!seenContent && LEADING_META_RE.test(joined) && joined.length < 400) continue;
    seenContent = true;
    out.push({
      id: `p${String(out.length + 1).padStart(4, "0")}`,
      text: joined,
      ...(isHeadingText(language === "nl" ? englishHeading(joined) : joined) ? { heading: true } : {}),
    });
  }
  return language === "nl" ? dropPrintedIndex(out) : out;
}

export interface ChunkingOptions {
  minTokens?: number;
  targetTokens?: number;
  maxTokens?: number;
}

/** Split paragraphs into token-budgeted chunks without ever splitting a paragraph. */
export function chunkParagraphs(paragraphs: Paragraph[], opts: ChunkingOptions = {}): ChunkDraft[] {
  const target = opts.targetTokens ?? CHUNK_TARGET_TOKENS;
  const max = opts.maxTokens ?? CHUNK_MAX_TOKENS;
  const chunks: ChunkDraft[] = [];
  let current: Paragraph[] = [];
  let currentTokens = 0;
  let currentStart = 0;
  let currentHeading: string | null = null;
  let lastHeadingSeen: string | null = null;

  const flush = () => {
    if (!current.length) return;
    const text = current.map((p) => p.text).join("\n");
    chunks.push({
      index: chunks.length,
      paragraphs: current,
      heading: currentHeading,
      paragraphStart: currentStart,
      paragraphEnd: currentStart + current.length - 1,
      sourceChars: text.length,
      tokenEstimate: currentTokens,
    });
    current = [];
    currentTokens = 0;
    currentHeading = null;
  };

  paragraphs.forEach((p, i) => {
    const t = estimateTokens(p.text);
    const wouldExceedTarget = current.length > 0 && currentTokens + t > target;
    const wouldExceedMax = current.length > 0 && currentTokens + t > max;
    if (wouldExceedTarget && (currentTokens >= (opts.minTokens ?? CHUNK_MIN_TOKENS) || wouldExceedMax)) {
      flush();
    }
    if (current.length === 0) {
      currentStart = i + 1;
      currentHeading = lastHeadingSeen;
    }
    current.push(p);
    currentTokens += t;
    if (p.heading) lastHeadingSeen = p.text;
  });
  flush();
  return chunks;
}

const NAME_STOPWORDS = new Set(
  `the a an and or but if then than that this these those there here when while with without within into onto from upon about above after again against all also am any are as at be because been before being below between both by can could did do does doing done down during each few for further had has have having he her hers herself him himself his how i if in is it its itself just me more most my myself no nor not now of off on once only other our ours ourselves out over own same she should so some such than that their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves yes yet chapter chapters part parts book books volume vol act scene section page mr mrs ms miss sir lady lord dr st god heaven earth english french german latin greek roman rome london paris chapter i ii iii iv v vi vii viii ix x xi xii one two three four five six seven eight nine ten first second third white black red blue green grey gray brown street soup day night morning evening house room door window ghost spirit angel cat dog bird fish mouse horse however majesty baker sailor soldier merchant servant maid butler coachman clerk lawyer judge parson vicar priest monk squire sheriff mayor colonel general major lieutenant sergeant admiral nurse sister brother son daughter wife husband child children boy girl man woman people friend neighbour neighbor stranger gentleman missus tiny mock march hatter duchess caterpillar dormouse rabbit gryphon turtle hare wonderland adventures yellow wallpaper cousin uncle aunt father mother captain professor doctor inspector detective madam madame monsieur count countess prince princess king queen duke emperor pope saint master mistress christmas english french german latin greek roman london paris york america american england france russia chapter part book volume scene act stanza end beginning yes well oh ah dear good great little old young poor happy merry`.split(/\s+/),
);

/** Heuristic glossary of character/place names: kept in the original spelling. */
export function buildGlossary(paragraphs: Paragraph[], title = "", language = "en"): GlossaryEntry[] {
  const counts = new Map<string, number>();
  const titleWords = new Set(
    title
      .split(/[^A-Za-zÀ-ÿ]+/)
      .filter((w) => w.length >= 3 && /^[A-Z]/.test(w)),
  );
  for (const p of paragraphs) {
    if (p.heading) continue;
    const text = p.text;
    // Capitalised word NOT at the start of a paragraph or sentence.
    const re = /([.!?…]["'”’)\]]?\s+|\s)([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,})/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const word = m[2];
      if (language === "nl" ? isDutchNonName(word) : NAME_STOPWORDS.has(word.toLowerCase())) continue;
      if (word === "Project" || word === "Gutenberg") continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  const entries: GlossaryEntry[] = [];
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  for (const [word, n] of sorted) {
    if (entries.length >= 10) break;
    // Frequent proper nouns are characters/places; a title word needs at
    // least one mid-sentence occurrence so common nouns in titles
    // ("Adventures", "Yellow", "Wallpaper") are not forced to stay English.
    if (n < 3 && !(titleWords.has(word) && n >= 1)) continue;
    if (n < 1) continue;
    const rendering = language === "nl" ? dutchRendering(word) : word;
    entries.push({ term: word, rendering, kind: "character", notes: rendering === word ? "Nama dipertahankan sesuai aslinya" : "Nama tempat masa kini" });
  }
  return entries;
}

const HALF_WORDS = new Set(
  `aku saya kamu kau anda dia ia kami kita mereka nya ku mu mu yang dan di ke dari ini itu dengan untuk tidak ada adalah dalam pada akan sudah telah karena sebagai oleh juga bisa lebih apa siapa bagaimana mengapa tetapi namun atau jika kalau saat ketika setelah sebelum harus hanya sangat sekali agar supaya bahwa para si sang sebuah seorang suatu semua setiap beberapa banyak sedikit besar kecil baik buruk baru lama masih belum pernah sudah tak bukan jangan mari ayo biar agar walau meski lalu kemudian sekarang tadi nanti besok kemarin sini situ sana mana kapan dimana bagaimanapun adalah ialah merupakan menjadi mempunyai memiliki tanpa bagi tentang seperti antara hingga sampai sejak selama sambil untuk dari pada kepada terhadap atas bawah depan belakang samping luar dalam dekat jauh cepat lambat tenang diam kembali lagi pula bahkan justru malah memang tentu pasti mungkin barangkali sepertinya rupanya katanya ujarnya tanyanya jawabnya serunya`.split(
    /\s+/,
  ),
);

const ENGLISH_STOPWORDS = new Set(
  `the and of to in is was that it for with as his her he she they you i not but had have been at by this from or an be were which on are we would there their them then when what so if no will can could should do does did my me your our out up about into than more very all any some such only also just over after before between through while where who whom how why because its it's don't didn't couldn't wouldn't wasn't weren't isn't aren't hasn't hadn't he's she's they're we're you're i'm i've i'll you'll we'll they'll`.split(
    /\s+/,
  ),
);

/** enHits counts leftover source language: English, or Dutch for the books translated from it. */
export function languageScores(text: string): { idHits: number; enHits: number; words: number } {
  const words = text.toLowerCase().match(/[a-zà-ÿ’']+/g) ?? [];
  let idHits = 0;
  let enHits = 0;
  for (const w of words) {
    if (HALF_WORDS.has(w)) idHits++;
    else if (ENGLISH_STOPWORDS.has(w) || DUTCH_FUNCTION_WORDS.has(w)) enHits++;
  }
  return { idHits, enHits, words: words.length };
}
