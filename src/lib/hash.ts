import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export interface Paragraph {
  id: string;
  text: string;
}

export function normalizeParagraphText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Canonical form used for content hashes and storage. */
export function normalizeParagraphs(paragraphs: Paragraph[]): Paragraph[] {
  return paragraphs.map((p) => ({ id: p.id, text: normalizeParagraphText(p.text) }));
}

/** Content hash for idempotent chunk submission: sha256 over canonical JSON. */
export function hashTranslatedParagraphs(paragraphs: Paragraph[]): string {
  const canonical = normalizeParagraphs(paragraphs).map((p) => ({ id: p.id, text: p.text }));
  return sha256Hex(JSON.stringify(canonical));
}

// --- Tokens / codes ---------------------------------------------------------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Human-friendly capability token: GB-XXXX-XXXX-XXXX (12 chars from ~1e18 space). */
export function generateClaimCode(): string {
  const groups: string[] = [];
  for (let g = 0; g < 3; g++) {
    let s = "";
    const buf = randomBytes(12);
    for (let i = 0; i < 4; i++) s += CODE_ALPHABET[buf[i] % CODE_ALPHABET.length];
    groups.push(s);
  }
  return `GB-${groups.join("-")}`;
}

export function normalizeClaimCode(code: string): string {
  // Accept lowercase, spaces, missing or extra dashes: "gb jyvv hwyn n7dd" -> "GB-JYVV-HWYN-N7DD".
  const compact = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^GB[A-Z2-9]{12}$/.test(compact)) {
    return `GB-${compact.slice(2, 6)}-${compact.slice(6, 10)}-${compact.slice(10, 14)}`;
  }
  return (code || "").trim().toUpperCase();
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
