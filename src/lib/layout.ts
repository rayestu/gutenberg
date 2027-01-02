// Turns an assembled translation into the sections a reader sees. Chunks are
// work units for the translators and may start or end anywhere, so chapters are
// found in the paragraphs themselves, by their source text (Dutch headings are read as English ones).
import type { BookData } from "./bookdata";
import { DUTCH_IMPRINT_RE, englishHeading, isDutchHeadingLine } from "./dutch";

export interface Block {
  kind: "text" | "subheading" | "center";
  text: string;
}

export interface Section {
  title: string;
  /** 1 = inside the nearest level-0 section above it (a chapter in a part). */
  level: 0 | 1;
  subtitle: string | null;
  blocks: Block[];
}

interface Para {
  src: string;
  tr: string;
  heading: boolean;
  /** Its text also stands in the printed table of contents. */
  listed?: boolean;
  /** An illustration stood between this paragraph and the one before it. */
  afterPicture?: boolean;
  /** Translated heading lines that lead up to this one ("…, set down in a note entitled:"). */
  lead?: string;
}

const ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const ORDINALS = "first second third fourth fifth sixth seventh eighth ninth tenth".split(" ");
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty"];
const NUMBER = `(?:[IVXLCDM]+|\\d{1,3}|(?:${TENS.join("|")})(?:[- ](?:${ONES.slice(0, 9).join("|")}))?|(?:the\\s+)?(?:${[...ONES].reverse().join("|")}|${ORDINALS.join("|")}|last))`;
const NUMBERED_RE = new RegExp(`^(chapter|book|part|volume|act|scene|stave|canto|letter|section)\\s+(${NUMBER})(?![\\p{L}\\d’'-])[.:,\\]—–-]*\\s*(.*)$`, "iu");
const ROMAN_TITLE_RE = /^([IVXLC]+)\.?\s+(\S.*)$/;
const BARE_RE = /^(?:[IVXLC]+|\d{1,2})\.?$/;
const ROMAN_RE = /^(?=.)C{0,3}(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;
const NAMED_RE = /^(?:(?:the\s+)?(?:author|translator|editor|publisher)[’']?s?[’']?\s+)?(?:preface|introduction|introductory|foreword|prologue|epilogue|conclusion|appendix|prefatory note|afterword|postscript)\b/i;
const CONTENTS_RE = /^(?:(?:the\s+)?(?:table of\s+)?contents|(?:list of\s+)?illustrations|page)\s*[.:]?$/i;
const END_RE = /^(?:the\s+end|finis|end)\s*[.!]?$/i;
const PICTURE_RE = /^\[\s*(?:illustration|illustratie|afbeelding|image|plate|frontispiece|picture|photo|map|diagram)\b/i;
const IMPRINT_RE = /\b(?:press|publish\w*|printed|printers?|copyright|illustrat\w+|edition|london|new york|boston|philadelphia|chicago|street|road|entered,? according|act of congress|all rights reserved|with a preface|edited by|methuen|chatto|&\s*(?:co|sons?|windus|brothers)|theatre|translated (?:by|from)|author of|etext|e-?book)\b/i;
const CONTAINERS = new Set(["volume", "book", "part", "act"]);
const LABELS: Record<string, string> = {
  chapter: "Bab", book: "Buku", part: "Bagian", volume: "Jilid", act: "Babak", scene: "Adegan", canto: "Canto", letter: "Surat", section: "Bagian", stave: "Stave",
};
const SMALL_WORDS = new Set("dan atau di ke dari yang oleh untuk dengan pada dalam para sang si the of and a an in to by".split(" "));

type Kind = { type: "numbered"; word: string; rest: string } | { type: "roman" } | { type: "bare" } | { type: "listed" } | { type: "named" } | { type: "caps" } | null;

/** Plain-text leftovers of the source file: emphasis marks, superscripts, double hyphens. */
export function tidy(text: string): string {
  return text
    .replace(/\[\s*(?:illustration|illustratie|afbeelding|ilustrasi|gambar)\b[^[\]]*\]/gi, " ")
    .replace(/\^\{([^}]*)\}/g, "$1")
    .replace(/(^|[^_])_(?!_)/g, "$1")
    .replace(/-{4,}/g, "——")
    .replace(/-{2,3}/g, "—")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function kindOf(p: Para): Kind {
  const t = p.src.replace(/^[[\s]+|[\]\s]+$/g, "");
  if (!t || t.length > 220) return null;
  if (p.listed && !NUMBERED_RE.test(t) && !NAMED_RE.test(t)) return { type: "listed" };
  if (/^[“"‘']/.test(t)) return null;
  const m = NUMBERED_RE.exec(t);
  // "Part I of the plan…" is a sentence, not a heading.
  if (m && (!m[3] || (/^[\p{Lu}“"‘'(\d]/u.test(m[3]) && countNumbers(t) < 3))) return { type: "numbered", word: m[1].toLowerCase(), rest: m[3] };
  if (BARE_RE.test(t)) return { type: "bare" };
  if (NAMED_RE.test(t) && (p.heading || (t.length < 60 && !/[a-z]{3}[.!?]$/.test(t)))) return { type: "named" };
  if (!p.heading || END_RE.test(t) || /,$/.test(t)) return null;
  const r = ROMAN_TITLE_RE.exec(t);
  if (r && !/^[IVXLC]+\b/.test(r[2])) return { type: "roman" };
  if (/[”"]$/.test(t)) return null;
  return t === t.toUpperCase() && !/[!?]$/.test(t) ? { type: "caps" } : null;
}

/** How many numbered entries a line holds; several mean a printed table of contents. */
function countNumbers(t: string): number {
  const named = (t.match(/\b(?:chapter|book|part|scene|act|letter|canto)\s+(?:[IVXLC]+|\d+)\b/gi) ?? []).length;
  // Different numerals only: "I" is also the narrator.
  const romans = new Set((t.match(/\b[IVXLC]+\b/g) ?? []).filter((r) => ROMAN_RE.test(r))).size;
  return Math.max(named, romans);
}

function isProse(t: string): boolean {
  if (t.length < 60 || countNumbers(t) >= 4) return false;
  const words = t.match(/\p{L}[\p{L}’'-]*/gu) ?? [];
  const lower = words.filter((w) => /^\p{Ll}/u.test(w)).length;
  return lower / Math.max(1, words.length) > 0.5 && (t.length >= 200 || /[.!?:;,—”"’')\]]$/.test(t));
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, "");

/** Pictures are not in the edition, so their captions go too. A heading printed inside a picture stays. */
function dropPictures(paras: Para[]): Para[] {
  const out: Para[] = [];
  let gap = false;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (PICTURE_RE.test(p.src)) {
      let depth = 0;
      let end = -1;
      for (let j = i; j < Math.min(paras.length, i + 12) && end < 0; j++) {
        for (const ch of paras[j].src) depth += ch === "[" ? 1 : ch === "]" ? -1 : 0;
        if (depth <= 0) end = j;
      }
      const last = end < 0 ? i : end;
      const closesItself = last === i && !/\]\s*$/.test(p.src);
      if (!(closesItself && tidy(p.src).length > 0 && end >= 0)) {
        for (let j = i; j <= last; j++) {
          const k = kindOf(paras[j]);
          if (k?.type === "numbered" || k?.type === "named") out.push({ ...paras[j], heading: true });
        }
        gap = true;
        i = last;
        continue;
      }
    }
    if (!tidy(p.src)) continue;
    out.push(gap ? { ...p, afterPicture: true } : p);
    gap = false;
  }
  return out;
}

/** Joins a heading printed over several lines, each but the last ending in a comma or colon. */
function joinHeadingLines(paras: Para[]): Para[] {
  const out: Para[] = [];
  const caps = (p: Para | undefined) => Boolean(p && p.heading && p.src.length <= 120 && p.src === p.src.toUpperCase() && /\p{L}/u.test(p.src));
  for (let i = 0; i < paras.length; i++) {
    let j = i;
    while (caps(paras[j]) && /[,:]$/.test(paras[j].src.trim()) && caps(paras[j + 1])) j++;
    if (j === i) out.push(paras[i]);
    else out.push({ ...paras[j], src: paras[j].src.replace(/[!?]+$/, ""), lead: paras.slice(i, j).map((p) => p.tr).join(" ") });
    i = j;
  }
  return out;
}

/** A title as the table of contents would list it: short and capitalised. */
function looksListed(src: string, toc: string): boolean {
  if (src.length > 110 || /[,;:]$/.test(src)) return false;
  const t = src.replace(/^(?:[IVXLC]+|\d{1,2})\b[.:)—-]*\s*/, "");
  const words = (t.match(/\p{L}[\p{L}’'-]*/gu) ?? []).filter((w) => w.length > 3);
  if (!words.length || words.filter((w) => /^\p{Lu}/u.test(w)).length / words.length < 0.7) return false;
  const s = plain(t);
  return s.length >= 4 && toc.includes(s);
}

/** Remove printed tables of contents: their page numbers belong to another edition. */
function dropContents(paras: Para[]): Para[] {
  const out: Para[] = [];
  let toc = "";
  for (let i = 0; i < paras.length; i++) {
    const t = paras[i].src;
    const inline = /^(?:table of )?contents\b/i.test(t) && countNumbers(t) >= 3;
    if (!CONTENTS_RE.test(t) && !inline) {
      out.push(paras[i]);
      continue;
    }
    let prose = i + 1;
    while (prose < paras.length && !isProse(paras[prose].src)) prose++;
    if (prose >= paras.length) continue;
    // The headings right above the prose belong to the text, not to the list.
    let start = prose;
    const seen = new Set<string>();
    for (let j = prose - 1; j > i && prose - j <= 8; j--) {
      const s = paras[j].src;
      const list = plain(paras.slice(i, j).map((p) => p.src).join(" "));
      const k = kindOf({ ...paras[j], listed: looksListed(s, list) });
      if ((k?.type !== "numbered" && /\s(?:\d{1,3}|[ivxl]+)$/.test(s)) || countNumbers(s) >= 3 || CONTENTS_RE.test(s)) break;
      if (!k) {
        if (s.length > 130) break;
        continue;
      }
      const key = k.type === "numbered" ? k.word : k.type;
      if (key === "caps" ? seen.size === 1 && seen.has("caps") : seen.has(key)) break;
      if (k.type === "named" && seen.size && !seen.has("bare") && !seen.has("caps")) break;
      seen.add(key);
      start = j;
      if (k.type === "named") break;
    }
    if (!/illustrations|^page/i.test(t)) toc += plain(paras.slice(i, start).map((p) => p.src).join(" "));
    i = start - 1;
  }
  return toc ? out.map((p) => (looksListed(p.src, toc) ? { ...p, listed: true } : p)) : out;
}

function titleCase(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (!letters || letters !== letters.toUpperCase()) return s;
  return s
    .split(/(\s+)/)
    .map((w, i, all) => {
      if (ROMAN_RE.test(w.replace(/[^\p{L}]/gu, ""))) return w;
      const low = w.toLowerCase();
      if (i > 0 && !/^[IVXLC\d]+[.:]/.test(all[i - 2] ?? "") && SMALL_WORDS.has(low)) return low;
      return low.replace(/(^|[^\p{L}])(\p{L})/gu, (m, a: string, b: string) => (/[’']/.test(a) && low.indexOf(m) > 1 ? m : a + b.toUpperCase()));
    })
    .join("");
}

/** Remove the full stop and brackets old editions print after a heading. */
function headingText(s: string): string {
  const t = tidy(s).replace(/\s*\[\d+\]$/, "").replace(/^[[\s]+|[\]\s]+$/g, "").replace(/([^.])\.$/, "$1").replace(/[:—,]$/, "").trim();
  return titleCase(t);
}

function numberValue(num: string): string | null {
  if (/^(?:[IVXLCDM]+|\d+)$/i.test(num)) return num.toUpperCase();
  const w = num.toLowerCase().replace(/^the\s+/, "");
  const [a, b] = w.split(/[- ]/);
  const ten = TENS.indexOf(a);
  const n = ten >= 0 ? (ten + 2) * 10 + (b ? ONES.indexOf(b) + 1 : 0) : ONES.indexOf(w) + 1 || ORDINALS.indexOf(w) + 1;
  return n ? String(n) : null;
}

function sectionTitle(p: Para, k: Kind): { title: string; subtitle: string | null } {
  if (k?.type !== "numbered") return { title: headingText(p.tr) || headingText(p.src), subtitle: p.lead ? headingText(p.lead) : null };
  const src = p.src.replace(/^[[\s]+|[\]\s]+$/g, "");
  const num = NUMBERED_RE.exec(src)![2];
  const label = LABELS[k.word];
  const value = numberValue(num);
  // Contributors write "BAB I", "bab I" or leave "CHAPTER I"; readers see one form.
  if (!label || !value) {
    const t = headingText(p.tr);
    return { title: t.charAt(0).toUpperCase() + t.slice(1), subtitle: null };
  }
  let rest: string | null = null;
  if (k.rest) {
    const m = new RegExp(`^\\W*\\p{L}+\\s+(?:ke-?)?${/^(?:[IVXLCDM]+|\d+)$/i.test(num) ? num : "[\\p{L}-]+"}(?![\\p{L}\\d])[.:,\\]—–-]*\\s*(.+)$`, "iu").exec(p.tr);
    rest = headingText(m ? m[1] : p.tr) || null;
  }
  return { title: `${label} ${value}`, subtitle: rest };
}

/** A short title printed on its own line under "CHAPTER I". */
function isSubtitle(p: Para | undefined, next: Para | undefined): boolean {
  if (!p || !next || p.src.length > 120 || next.src.length < 60) return false;
  const k = kindOf(p);
  if (k && k.type !== "caps" && k.type !== "listed") return false;
  const t = p.src.replace(/^[“"]|[”"]$/g, "");
  if (/[,;]$/.test(t)) return false;
  const words = (t.match(/\p{L}[\p{L}’'-]*/gu) ?? []).filter((w) => w.length > 3);
  if (!words.length) return false;
  const upper = words.filter((w) => /^\p{Lu}/u.test(w)).length / words.length;
  return upper >= 0.75 && (!/[.!?]$/.test(t) || (words.length >= 2 && t.length >= 12));
}

const isImprintLine = (t: string, book: BookData) => IMPRINT_RE.test(t) || (book.work.language === "nl" && DUTCH_IMPRINT_RE.test(t));

/** Title, author and publisher lines of the printed book; the edition has its own title page. */
function dropImprint(paras: Para[], book: BookData, first: number): Para[] {
  const title = plain(book.work.title);
  const surname = plain(book.work.author.split(" ").pop() ?? "");
  const keep = paras.slice(0, first).filter((p) => {
    const t = p.src;
    if (t.length > 200) return true;
    const s = plain(t);
    if (!s || s === "by" || (book.work.language === "nl" && /^(?:door|van|een|roman|oorspronkelijkeroman)$/.test(s)) || title.startsWith(s) || s.startsWith(title)) return false;
    // Dutch title pages are set one or two words to a line; the linking -s- varies (Handel(s)maatschappij).
    if (book.work.language === "nl" && t === t.toUpperCase() && (t.trim() === "OF DE" || (s.length > 3 && title.replace(/s/g, "").includes(s.replace(/s/g, ""))))) return false;
    if (surname && s.includes(surname) && t.length < 80) return false;
    return !isImprintLine(t, book) && !/^\W*(?:1[5-9]|20)\d\d\W*$/.test(t);
  });
  return [...keep, ...paras.slice(first)];
}

export function layoutBook(book: BookData): Section[] {
  let paras: Para[] = book.chunks.flatMap((c) => c.paragraphs.map((p) => ({ src: book.work.language === "nl" ? englishHeading(p.source) : p.source, tr: p.translated, heading: Boolean(p.heading) || (book.work.language === "nl" && isDutchHeadingLine(p.source)) })));
  if (book.work.language === "nl") paras = joinHeadingLines(paras);
  paras = dropContents(dropPictures(paras));
  const title = plain(book.work.title);
  const surname = plain(book.work.author.split(" ").pop() ?? "");
  const isImprint = (t: string) => {
    const s = plain(t);
    return isImprintLine(t, book) || (s.length > 3 && title.includes(s)) || s.startsWith(title) || (surname.length > 3 && s.includes(surname));
  };
  const opens = (p: Para) => {
    const k = kindOf(p);
    return k && !((k.type === "caps" || k.type === "listed") && isImprint(p.src));
  };
  const firstProse = paras.findIndex((p) => isProse(p.src) && !isImprintLine(p.src, book));
  let first = paras.findIndex((p) => opens(p));
  if (first < 0 || (firstProse >= 0 && firstProse < first)) first = Math.max(0, firstProse);
  if (book.work.language === "nl") {
    const chapter = paras.findIndex((p) => ["numbered", "named"].includes(kindOf(p)?.type ?? ""));
    if (chapter > first && chapter < 60) first = chapter;
  }
  paras = dropImprint(paras, book, first);

  // Which headings open a section depends on what the book has.
  const kinds = paras.map(kindOf);
  const count = (f: (k: NonNullable<Kind>) => boolean) => kinds.filter((k) => k && f(k)).length;
  const numbered = count((k) => k.type === "numbered");
  const chapters = count((k) => k.type === "numbered" && !CONTAINERS.has(k.word));
  const romans = count((k) => k.type === "roman");
  const bare = count((k) => k.type === "bare");
  const caps = count((k) => k.type === "caps");
  const listed = count((k) => k.type === "listed");
  const mode = chapters < 2 && listed >= 3 && listed >= Math.max(romans, numbered) ? "listed" : chapters >= 2 || (numbered >= 2 && bare < 2 && romans < 2) ? "numbered" : romans >= 2 ? "roman" : bare >= 2 && (numbered > 0 || caps <= bare) ? "bare" : "caps";

  const nextHeading = (i: number): Kind => {
    for (let j = i + 1; j < paras.length && j <= i + 2; j++) {
      if (kinds[j]) return kinds[j];
      if (isProse(paras[j].src)) return null;
    }
    return null;
  };
  const opensSection = (i: number): boolean => {
    const k = kinds[i];
    if (!k) return false;
    if (k.type === "numbered" || k.type === "named") return true;
    if (k.type !== "caps") return k.type === mode;
    if (isImprint(paras[i].src)) return false;
    if (mode === "caps") return true;
    // "SECOND NARRATIVE" printed above "CHAPTER I" groups the chapters under it.
    const n = nextHeading(i);
    return Boolean(n && (n.type === mode || (mode === "numbered" && n.type === "numbered")) && !(n.type === "numbered" && CONTAINERS.has(n.word)));
  };
  const isContainer = (i: number): boolean => {
    const k = kinds[i]!;
    if (k.type === "caps") return mode !== "caps";
    return k.type === "numbered" && CONTAINERS.has(k.word) && mode !== "caps" && !(mode === "numbered" && chapters < 2);
  };

  const sections: Section[] = [];
  let current: Section | null = null;
  let inContainer = false;
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (opensSection(i)) {
      const k = kinds[i];
      const container = isContainer(i);
      if (container) inContainer = true;
      else if (k!.type === "named") inContainer = false;
      const named = sectionTitle(p, k);
      current = { ...named, level: !container && inContainer ? 1 : 0, blocks: [] };
      if (!current.subtitle && !opensSection(i + 1) && isSubtitle(paras[i + 1], paras[i + 2])) {
        current.subtitle = headingText(paras[i + 1].tr);
        i++;
      }
      sections.push(current);
      continue;
    }
    if (!current) {
      current = { title: "Pembuka", level: 0, subtitle: null, blocks: [] };
      sections.push(current);
    }
    if (END_RE.test(p.src.replace(/[\]\s]+$/, ""))) {
      current.blocks.push({ kind: "center", text: "Tamat" });
      continue;
    }
    const text = tidy(p.tr);
    if (!text) continue;
    if (kinds[i]) {
      if (kinds[i]!.type === "caps" && title === plain(p.src)) continue;
      current.blocks.push({ kind: "subheading", text: headingText(p.tr) });
      continue;
    }
    const last = current.blocks.at(-1);
    // A picture in the middle of a sentence split the paragraph in two.
    if (p.afterPicture && last?.kind === "text" && /^\p{Ll}/u.test(p.src) && !/[.!?:”"’—]$/.test(paras[i - 1].src)) last.text += ` ${text}`;
    else current.blocks.push({ kind: "text", text });
  }
  const size = (s: Section) => s.blocks.reduce((n, b) => n + b.text.length, 0);
  if (sections.length > 1 && sections[0].title === "Pembuka" && size(sections[0]) < 60) sections.shift();
  const filled = sections.filter((s, i) => s.blocks.length > 0 || (s.level === 0 && sections[i + 1]?.level === 1));
  // A book without headings is one section named after the book.
  if (filled.length === 1 && filled[0].title === "Pembuka") filled[0].title = book.officialTitle?.title || book.work.title;
  return filled;
}
