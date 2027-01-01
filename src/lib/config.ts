// Central configuration and constants for the project.

export const APP_NAME = "Buku Klasik Gratis";
export const APP_TAGLINE = "Buka akses buku gratis untuk Indonesia";

// --- Licence (open decision #1; default CC BY 4.0, per requirements) --------
export const LICENCE_CODE = "CC-BY-4.0";
export const LICENCE_VERSION = "cc-by-4.0-v1";
export const LICENCE_NAME = "Creative Commons Attribution 4.0 Internasional (CC BY 4.0)";
export const LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/deed.id";
export const LICENCE_SUMMARY =
  "Terjemahan ini dirilis oleh penerjemah di bawah lisensi CC BY 4.0: siapa pun boleh menyalin, menyebarkan, dan mengadaptasi terjemahan ini untuk kepentingan apa pun, termasuk komersial, asalkan nama penerjemah dicantumkan.";
export const CREDIT_PREFIX = "Terjemahan disupport oleh";
export const CTA_LABEL = "Patungan terjemahkan";
export const RIGHTS_RULE_LABEL = "masa berlaku hak cipta habis setelah penulis wafat + 70 tahun (UU Hak Cipta Indonesia)";

// --- Leases (section 5) -----------------------------------------------------
export const LEASE_FIRST_CHUNK_MS = 2 * 60 * 60 * 1000; // 2 hours to first chunk
export const LEASE_EXTENSION_MS = 12 * 60 * 60 * 1000; // +12 hours per accepted chunk
export const LEASE_HARD_CAP_MS = 7 * 24 * 60 * 60 * 1000; // 7-day hard cap per book

// --- Prompt & style ---------------------------------------------------------
// Prompt version identifier recorded on every submission.
export const PROMPT_BASE_VERSION = "id-en-v1";
// Register (open decision #2): "aku-kamu" (modern) or "aku-kau" (literary).
export const STYLE_REGISTER = (process.env.STYLE_REGISTER || "aku-kamu") as "aku-kamu" | "aku-kau" | "saya-anda";

export function promptVersion(): string {
  return `${PROMPT_BASE_VERSION}.${STYLE_REGISTER}`;
}

export function registerBrief(register = STYLE_REGISTER): string {
  if (register === "aku-kau") {
    return 'Sudut pandang orang pertama narasi memakai "aku"; sapaan orang kedua memakai "kau" (ragam sastra). Pertahankan register ini di seluruh buku.';
  }
  if (register === "saya-anda") {
    return 'Sudut pandang orang pertama narasi memakai "saya"; sapaan orang kedua memakai "Anda" (ragam formal). Pertahankan register ini di seluruh buku.';
  }
  return 'Sudut pandang orang pertama narasi memakai "aku"; sapaan orang kedua memakai "kamu" (ragam modern yang tetap sastrawi). Pertahankan register ini di seluruh buku.';
}

// --- QA / audit -------------------------------------------------------------
export const QA_LOCAL_MODEL = "qa-heuristik-lokal-v1";
export const DEFAULT_AUDIT_RATE = Number(process.env.AUDIT_RATE || 0.1);
export const DEFAULT_AUDIT_RATE_NEW = Number(process.env.AUDIT_RATE_NEW || 0.25);

export const BOOK_STATUS_LABEL: Record<string, string> = {
  unavailable_rights: "Belum bisa diterjemahkan",
  needs_review: "Menunggu tinjauan hak cipta",
  available: "Siap diterjemahkan",
  claimed: "Sedang diterjemahkan",
  in_progress: "Sedang diterjemahkan",
  qa: "Pemeriksaan kualitas",
  published: "Sudah terbit",
};

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

// --- Admin login (one admin account; contributors have no accounts) ---------
export const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin";
export const ADMIN_PASSWORD_MIN_LENGTH = 12;

/** Outside local development the admin login stays shut until a real password is set. */
export function adminCredentialsAreSafe(): boolean {
  let local = false;
  try {
    local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(appUrl()).hostname);
  } catch {
    local = false;
  }
  if (local && process.env.NODE_ENV !== "production") return true;
  // The owner can knowingly accept a weak password for a while.
  if (process.env.ADMIN_ALLOW_WEAK_PASSWORD === "1") return true;
  return ADMIN_PASSWORD.length >= ADMIN_PASSWORD_MIN_LENGTH && ADMIN_PASSWORD.toLowerCase() !== ADMIN_USERNAME.toLowerCase();
}

export function isSecureAppUrl(): boolean {
  return (process.env.APP_URL || "").startsWith("https://");
}

export const GITHUB_REPO_URL = process.env.GITHUB_REPO_URL || "https://github.com/rayestu/gutenberg";
export const MCP_URL = `${appUrl()}/api/mcp`;
