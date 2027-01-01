// Indonesian copyright filter.
//
// Under Indonesian Copyright Law No. 28/2014 works are protected for the
// author's life + 70 years, counted from 1 January after the year of death.
// For publication in year Y the author must have died in Y - 71 or earlier.
// We apply the same test to every known creator of the source edition
// (author, translator, editor, illustrator, commentator) because Indonesian
// law protects each of their contributions separately.

export const RIGHTS_RULE = "id_law_28_2014_life_plus_70_v1";

export type RightsStatus = "eligible" | "ineligible" | "needs_review";

export type CreatorRole = "author" | "translator" | "editor" | "illustrator" | "other";

export interface Creator {
  raw: string;
  name: string; // "Austen, Jane"
  displayName: string; // "Jane Austen"
  sortName: string; // "Austen"
  role: CreatorRole;
  birthYear: number | null;
  deathYear: number | null;
  deathKnown: boolean;
  isCorporate: boolean;
}

export function publicationYear(): number {
  return Number(process.env.RIGHTS_PUBLICATION_YEAR) || new Date().getFullYear();
}

export function maxDeathYearFor(year = publicationYear()): number {
  return year - 71;
}

const CORPORATE_PATTERNS = [
  /\b(united states|united nations|great britain|church of|church|society|association|institute|committee|commission|congress|office|department|bureau|ministry|government|assembly|parliament|council|board|company|corporation|university|press|library|court|army|navy|service|agency|union|party|club|order of|bank|museum|gallery|station|observatory|academy|college|school|hospital|foundation|trust|inc\.?|ltd\.?|co\.)\b/i,
  /\(house name\)/i,
];

const NON_PERSON_NAMES = new Set([
  "anonymous",
  "various",
  "unknown",
  "unknown author",
  "no author",
  "n/a",
  "various authors",
]);

const ROLE_MAP: Record<string, CreatorRole> = {
  author: "author",
  translator: "translator",
  editor: "editor",
  illustrator: "illustrator",
};

/** Split a Gutenberg author string into individual creators. */
export function splitCreatorStrings(authorText: string): string[] {
  // Gutenberg separates people with "; ". A name may carry a role suffix
  // like "[Editor]"; a semicolon always starts the next person.
  return authorText
    .replace(/\s+/g, " ")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseYearToken(token: string): number | null {
  const m = token.match(/(\d{1,4})/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  if (/B\.?C\.?E?\.?|B\.C\.?/i.test(token)) return -n;
  return n;
}

function extractDates(part: string): { name: string; birthYear: number | null; deathYear: number | null; deathKnown: boolean } {
  const clean = part.trim().replace(/[.,;\s]+$/, "");
  // Both years, e.g. "1775-1817", "621? BCE-565? BCE", "ca. 1343-1400"
  const both = clean.match(
    /^(.*?),\s*(?:ca\.?\s*|c\.\s*|b\.\s*)?(\d{1,4}\??\s*(?:B\.?C\.?E?\.?)?|B\.?C\.?E?\.?\s*\d{1,4}\??)\s*[-–—]\s*(?:ca\.?\s*|c\.\s*)?(\d{1,4}\??\s*(?:B\.?C\.?E?\.?)?|B\.?C\.?E?\.?\s*\d{1,4}\??|)\s*$/i,
  );
  if (both && both[1].trim()) {
    const name = both[1].trim().replace(/,+$/, "");
    const birthYear = parseYearToken(both[2]);
    const deathRaw = both[3]?.trim();
    if (deathRaw) {
      const deathYear = parseYearToken(deathRaw);
      if (deathYear !== null) {
        return { name, birthYear, deathYear, deathKnown: true };
      }
    }
    return { name, birthYear, deathYear: null, deathKnown: false };
  }
  // Death year only, e.g. "Smith, John, -1885", "Smith, John, d. 1885" or "died 1885"
  const deathOnly = clean.match(/^(.*?),\s*(?:(?:d\.|died)\s*|[-–]\s*)(\d{4})\s*$/i);
  if (deathOnly && deathOnly[1].trim()) {
    return { name: deathOnly[1].trim(), birthYear: null, deathYear: Number(deathOnly[2]), deathKnown: true };
  }
  // Birth year only, e.g. "Doe, John, 1900-"
  const birthOnly = clean.match(/^(.*?),\s*(\d{4})\??\s*[-–]\s*$/);
  if (birthOnly && birthOnly[1].trim()) {
    return { name: birthOnly[1].trim(), birthYear: Number(birthOnly[2]), deathYear: null, deathKnown: false };
  }
  return { name: clean, birthYear: null, deathYear: null, deathKnown: false };
}

function displayNameFrom(name: string): { displayName: string; sortName: string } {
  const firstComma = name.indexOf(",");
  if (firstComma === -1) {
    return { displayName: name.trim(), sortName: name.trim() };
  }
  const last = name.slice(0, firstComma).trim();
  const rest = name.slice(firstComma + 1).trim();
  // "Marcus Aurelius, Emperor of Rome" -> keep as-is when the rest is a title
  if (/^(emperor|king|queen|pope|saint|st\.|sir|dame|lord|lady|prince|princess|duke|duchess|baron|count|countess|tsar|czar|khan|sultan|caliph|emir)\b/i.test(rest)) {
    return { displayName: `${rest} ${last}`.trim(), sortName: last };
  }
  const parts = rest.split(/\s+/).filter(Boolean);
  // "Austen, Jane" -> "Jane Austen"; "Doyle, Arthur Conan" -> "Arthur Conan Doyle"
  return { displayName: `${parts.join(" ")} ${last}`.trim(), sortName: last };
}

export function parseCreatorString(rawInput: string): Creator {
  let raw = rawInput.trim().replace(/\s+/g, " ");
  let role: CreatorRole = "author";
  const roleMatch = raw.match(/\[([^\]]+)\]\s*$/);
  if (roleMatch) {
    const label = roleMatch[1].trim().toLowerCase();
    const mapped = ROLE_MAP[label];
    role = mapped ?? "other";
    raw = raw.slice(0, roleMatch.index).trim().replace(/[.,;\s]+$/, "");
  }
  const dates = extractDates(raw);
  const name = dates.name.replace(/\s+/g, " ").trim();
  const { displayName, sortName } = displayNameFrom(name);
  const lower = raw.toLowerCase();
  const isCorporate =
    NON_PERSON_NAMES.has(lower) ||
    NON_PERSON_NAMES.has(name.toLowerCase()) ||
    CORPORATE_PATTERNS.some((re) => re.test(name)) ||
    (/\(house name\)/i.test(raw));
  return {
    raw: rawInput.trim(),
    name,
    displayName,
    sortName,
    role,
    birthYear: dates.birthYear,
    deathYear: dates.deathYear,
    deathKnown: dates.deathKnown,
    isCorporate,
  };
}

export function parseCreators(authorText: string): Creator[] {
  if (!authorText || !authorText.trim()) return [];
  return splitCreatorStrings(authorText).map(parseCreatorString);
}

export interface RightsEvaluation {
  status: RightsStatus;
  rule: string;
  publicationYear: number;
  maxDeathYear: number;
  maxCreatorDeathYear: number | null;
  flags: string[];
  reason: string;
  creators: Creator[];
}

export function evaluateRights(creators: Creator[], year = publicationYear()): RightsEvaluation {
  const threshold = maxDeathYearFor(year);
  const flags: string[] = [];
  const dated = creators.filter((c) => c.deathKnown);
  const maxDeath = dated.length ? Math.max(...dated.map((c) => c.deathYear as number)) : null;

  let status: RightsStatus;
  let reason: string;

  if (creators.length === 0) {
    flags.push("no_creator_listed");
  }
  const badCreators = creators.filter((c) => c.isCorporate);
  if (badCreators.length) flags.push("corporate_or_anonymous_creator");
  const unknownDeath = creators.filter((c) => !c.isCorporate && !c.deathKnown);
  if (unknownDeath.length) flags.push("creator_death_unknown");

  if (creators.length === 0 || badCreators.length || unknownDeath.length) {
    status = "needs_review";
    const bits: string[] = [];
    if (creators.length === 0) bits.push("tidak ada pencipta tercatat");
    if (badCreators.length) bits.push(`karya badan hukum/anonymous: ${badCreators.map((c) => c.name).join(", ")}`);
    if (unknownDeath.length) bits.push(`tahun wafat belum diketahui: ${unknownDeath.map((c) => c.name).join(", ")}`);
    reason = `Perlu tinjauan manual: ${bits.join("; ")}.`;
  } else if (maxDeath !== null && maxDeath > threshold) {
    status = "ineligible";
    const late = dated
      .filter((c) => (c.deathYear as number) > threshold)
      .sort((a, b) => (b.deathYear as number) - (a.deathYear as number));
    const worst = late[0];
    reason = `Wafat ${Math.abs(worst.deathYear as number)}${(worst.deathYear as number) < 0 ? " SM" : ""} > batas ${threshold}: ${worst.displayName} (${worst.role}). Terlindungi hingga akhir ${Math.abs(worst.deathYear as number) + 70}.`;
  } else {
    status = "eligible";
    reason = `Semua pencipta yang tercatat wafat paling lambat ${threshold} (terlama ${maxDeath}); domain publik di Indonesia untuk terbitan ${year}.`;
  }

  return {
    status,
    rule: RIGHTS_RULE,
    publicationYear: year,
    maxDeathYear: threshold,
    maxCreatorDeathYear: maxDeath,
    flags,
    reason,
    creators,
  };
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
