// Cover Template Spec — Buku Klasik Gratis
// Original typographic paperback series cover generated from book metadata.
// Warm cream paper #F7F1E3, double inset frame, genre band at top, serif title,
// rule+diamond ornament, uppercase author, and series colophon at bottom.

export const COVER_CREAM = "#F7F1E3";
export const COVER_INK = "#26221A";
export const COVER_AUTHOR_INK = "#4A4436";
export const COVER_COLOPHON_INK = "#6B6455";
export const COVER_SERIES_LABEL = "BUKU KLASIK GRATIS";

export interface CoverGenreStyle {
  band: string;
  text: string;
  label: string;
}

const GENRE_STYLES: Record<string, CoverGenreStyle> = {
  fiksi: { band: "#B4552D", text: "#F7F1E3", label: "Fiksi & Sastra" },
  sastra: { band: "#B4552D", text: "#F7F1E3", label: "Fiksi & Sastra" },
  anak: { band: "#D9A441", text: "#3A2E14", label: "Anak & Dongeng" },
  horor: { band: "#2B2B2E", text: "#F7F1E3", label: "Horor" },
  misteri: { band: "#2E4057", text: "#F7F1E3", label: "Misteri & Horor" },
  "fiksi-ilmiah": { band: "#C96F2E", text: "#F7F1E3", label: "Fiksi Ilmiah" },
  romansa: { band: "#B05C6B", text: "#F7F1E3", label: "Romansa" },
  petualangan: { band: "#4E7A45", text: "#F7F1E3", label: "Petualangan" },
  sejarah: { band: "#7A5A3A", text: "#F7F1E3", label: "Sejarah" },
  biografi: { band: "#7A5A3A", text: "#F7F1E3", label: "Biografi & Memoar" },
  filsafat: { band: "#2F5D50", text: "#F7F1E3", label: "Filsafat" },
  agama: { band: "#2F5D50", text: "#F7F1E3", label: "Agama & Spiritualitas" },
  sains: { band: "#4A7298", text: "#F7F1E3", label: "Sains & Teknologi" },
  sosial: { band: "#6E7B8B", text: "#F7F1E3", label: "Ilmu Sosial & Masyarakat" },
  puisi: { band: "#6B4E8E", text: "#F7F1E3", label: "Puisi & Drama" },
  drama: { band: "#6B4E8E", text: "#F7F1E3", label: "Puisi & Drama" },
};

const DEFAULT_STYLE: CoverGenreStyle = GENRE_STYLES.fiksi;

export function getCoverGenreStyle(primaryGenre?: string | null): CoverGenreStyle {
  if (!primaryGenre) return DEFAULT_STYLE;
  return GENRE_STYLES[primaryGenre.toLowerCase()] ?? DEFAULT_STYLE;
}

/**
 * Title font size buckets in cqw (percent of cover width), per spec:
 *   ≤ 18 chars  → 11cqw
 *   19–32 chars → 9cqw
 *   33–50 chars → 7.5cqw
 *   > 50 chars  → 6.2cqw
 * For extremely long classical titles (> 95 chars), scale gently further so
 * the full title never overflows the cream canvas and never gets truncated.
 */
export function titleSizeCqw(title: string): number {
  const len = (title || "").trim().length;
  if (len <= 18) return 11;
  if (len <= 32) return 9;
  if (len <= 50) return 7.5;
  if (len <= 95) return 6.2;
  if (len <= 135) return 5.2;
  return 4.4;
}

export function authorSizeCqw(author: string): number {
  const len = (author || "").trim().length;
  if (len <= 24) return 4.6;
  if (len <= 36) return 4.0;
  return 3.4;
}

/** Clean "Last, First, 1860-1935 [Translator]" → "First Last". */
export function formatCoverAuthor(author: string): string {
  const primary = (author || "").split(";")[0].trim();
  const withoutRole = primary.replace(/\s*\[[^\]]+\]\s*/g, " ").trim();
  const withoutDates = withoutRole.replace(/,\s*\d{3,4}\??\s*-\s*\d{0,4}\??.*$/, "").replace(/,\s*\d{3,4}\??$/, "").trim();
  const parts = withoutDates.match(/^([^,]+),\s*(.+)$/);
  if (parts) return `${parts[2].trim()} ${parts[1].trim()}`;
  return withoutDates || "Anonim";
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Deterministic 2:3 SVG cover matching the HTML/CSS cover template spec.
 * Default size: 600×900 (suitable for EPUB cover export or social cards).
 */
export function renderCoverSvg(opts: {
  title: string;
  author: string;
  primaryGenre?: string | null;
  width?: number;
  height?: number;
}): string {
  const w = opts.width ?? 600;
  const h = opts.height ?? 900;
  const style = getCoverGenreStyle(opts.primaryGenre);
  const title = (opts.title || "Tanpa Judul").trim();
  const author = formatCoverAuthor(opts.author).toUpperCase();

  const u = w / 100; // 1 cqw in SVG pixels
  const tCqw = titleSizeCqw(title);
  const tPx = tCqw * u;
  const tLineH = tPx * 1.15;
  const titleMaxChars = Math.max(10, Math.floor(80 / (tCqw * 0.56)));
  const titleLines = wrapText(title, titleMaxChars);

  const aCqw = authorSizeCqw(author);
  const aPx = aCqw * u;
  const aLineH = aPx * 1.3;
  const authorMaxChars = Math.max(14, Math.floor(76 / (aCqw * 0.72)));
  const authorLines = wrapText(author, authorMaxChars).slice(0, 2);

  const gPx = 5.8 * u;
  const genreLines = wrapText(style.label.toUpperCase(), 20);
  const bandH = Math.max(h * 0.11, genreLines.length * (gPx * 1.35) + 5.2 * u);

  // Double inset frame: inset 4% of width.
  const frameInset = 4 * u;
  const frameX = frameInset;
  const frameY = Math.max(frameInset, bandH + 2.8 * u);
  const frameW = w - frameInset * 2;
  const frameH = h - frameY - frameInset;

  // Vertical rhythm: center title + ornament + author between band and colophon.
  const colophonY = h - frameInset - 3.6 * u;
  const colophonRuleY = colophonY - 5.2 * u;
  const blockH = titleLines.length * tLineH + 6.5 * u + authorLines.length * aLineH;
  const availTop = frameY + 4 * u;
  const availBottom = colophonRuleY - 4 * u;
  const startY = Math.max(availTop, availTop + (availBottom - availTop - blockH) / 2);

  const firstTitleY = startY + tPx * 0.85;
  const ornamentY = startY + titleLines.length * tLineH + 3.2 * u;
  const firstAuthorY = ornamentY + 4.8 * u + aPx * 0.8;

  const alt = xmlEscape(`Sampul ${title} karya ${formatCoverAuthor(opts.author)}`);
  const ruleHalf = 11 * u;
  const gap = 2.4 * u;
  const diamond = 1.6 * u;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${alt}">
  <title>${alt}</title>
  <rect width="${w}" height="${h}" fill="${COVER_CREAM}"/>
  <rect x="${frameX.toFixed(1)}" y="${frameY.toFixed(1)}" width="${frameW.toFixed(1)}" height="${frameH.toFixed(1)}" fill="none" stroke="rgba(58,52,40,0.55)" stroke-width="${(0.28 * u).toFixed(2)}"/>
  <rect x="${(frameX - 0.8 * u).toFixed(1)}" y="${(frameY - 0.8 * u).toFixed(1)}" width="${(frameW + 1.6 * u).toFixed(1)}" height="${(frameH + 1.6 * u).toFixed(1)}" fill="none" stroke="rgba(58,52,40,0.38)" stroke-width="${(0.14 * u).toFixed(2)}"/>
  <rect x="0" y="0" width="${w}" height="${bandH.toFixed(1)}" fill="${style.band}"/>
  <g fill="${style.text}" font-family="'Open Sans', 'Helvetica Neue', Arial, sans-serif" font-size="${gPx.toFixed(1)}" font-weight="600" text-anchor="middle" letter-spacing="${(gPx * 0.18).toFixed(2)}">
    ${genreLines
      .map((line, i) => {
        const y = bandH / 2 + (i - (genreLines.length - 1) / 2) * (gPx * 1.32) + gPx * 0.34;
        return `<text x="${w / 2}" y="${y.toFixed(1)}">${xmlEscape(line)}</text>`;
      })
      .join("\n    ")}
  </g>
  <g fill="${COVER_INK}" font-family="'PT Serif', Georgia, 'Times New Roman', serif" font-size="${tPx.toFixed(1)}" font-weight="700" text-anchor="middle">
    ${titleLines
      .map((line, i) => `<text x="${w / 2}" y="${(firstTitleY + i * tLineH).toFixed(1)}">${xmlEscape(line)}</text>`)
      .join("\n    ")}
  </g>
  <g stroke="${style.band}" stroke-width="${Math.max(1.2, 0.25 * u).toFixed(2)}">
    <line x1="${(w / 2 - ruleHalf).toFixed(1)}" y1="${ornamentY.toFixed(1)}" x2="${(w / 2 - gap).toFixed(1)}" y2="${ornamentY.toFixed(1)}"/>
    <line x1="${(w / 2 + gap).toFixed(1)}" y1="${ornamentY.toFixed(1)}" x2="${(w / 2 + ruleHalf).toFixed(1)}" y2="${ornamentY.toFixed(1)}"/>
  </g>
  <polygon points="${w / 2},${(ornamentY - diamond).toFixed(1)} ${(w / 2 + diamond).toFixed(1)},${ornamentY.toFixed(1)} ${w / 2},${(ornamentY + diamond).toFixed(1)} ${(w / 2 - diamond).toFixed(1)},${ornamentY.toFixed(1)}" fill="${style.band}"/>
  <g fill="${COVER_AUTHOR_INK}" font-family="'Open Sans', 'Helvetica Neue', Arial, sans-serif" font-size="${aPx.toFixed(1)}" font-weight="600" text-anchor="middle" letter-spacing="${(aPx * 0.2).toFixed(2)}">
    ${authorLines
      .map((line, i) => `<text x="${w / 2}" y="${(firstAuthorY + i * aLineH).toFixed(1)}">${xmlEscape(line)}</text>`)
      .join("\n    ")}
  </g>
  <line x1="${(w / 2 - 12 * u).toFixed(1)}" y1="${colophonRuleY.toFixed(1)}" x2="${(w / 2 + 12 * u).toFixed(1)}" y2="${colophonRuleY.toFixed(1)}" stroke="rgba(107,100,85,0.45)" stroke-width="${Math.max(0.75, 0.14 * u).toFixed(2)}"/>
  <text x="${w / 2}" y="${colophonY.toFixed(1)}" fill="${COVER_COLOPHON_INK}" font-family="'Open Sans', 'Helvetica Neue', Arial, sans-serif" font-size="${(3.2 * u).toFixed(1)}" font-weight="600" text-anchor="middle" letter-spacing="${(3.2 * u * 0.2).toFixed(2)}">${COVER_SERIES_LABEL}</text>
</svg>
`;
}
