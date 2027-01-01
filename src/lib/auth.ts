import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { one, q } from "./db";
import { randomToken, sha256Hex } from "./hash";
import { ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_PASSWORD_MIN_LENGTH, adminCredentialsAreSafe, isSecureAppUrl } from "./config";

// ---------------------------------------------------------------------------
// Admin session: single shared admin login (username + password) for now.
// Contributors do NOT have accounts — they only type a supporter name when
// claiming, and that name is what appears in the credit.
// ---------------------------------------------------------------------------
export const ADMIN_COOKIE = "gb_admin";
const ADMIN_SESSION_DAYS = 7;
const ADMIN_EMAIL = "admin@contoh.id";

export function cleanDisplayName(name: string): string {
  return (name || "").replace(/\s+/g, " ").trim().slice(0, 60);
}

async function ensureAdminUser(): Promise<{ id: number; display_name: string }> {
  const existing = await one<{ id: number; display_name: string }>(`select id, display_name from users where email = $1`, [ADMIN_EMAIL]);
  if (existing) {
    await q(`update users set is_admin = true where id = $1`, [existing.id]);
    return existing;
  }
  const created = await one<{ id: number; display_name: string }>(
    `insert into users(email, display_name, is_admin) values ($1, 'Admin', true)
     on conflict (email) do update set is_admin = true
     returning id, display_name`,
    [ADMIN_EMAIL],
  );
  return created!;
}

function safeEqual(a: string, b: string): boolean {
  const ha = Buffer.from(sha256Hex(a), "hex");
  const hb = Buffer.from(sha256Hex(b), "hex");
  return timingSafeEqual(ha, hb);
}

export async function adminLogin(usernameInput: string, passwordInput: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!adminCredentialsAreSafe()) {
    return { ok: false, error: `Login admin dikunci: atur ADMIN_PASSWORD minimal ${ADMIN_PASSWORD_MIN_LENGTH} karakter di server.` };
  }
  const username = (usernameInput || "").trim();
  const password = passwordInput || "";
  if (!safeEqual(username, ADMIN_USERNAME) || !safeEqual(password, ADMIN_PASSWORD)) {
    return { ok: false, error: "Nama pengguna atau kata sandi admin salah." };
  }
  const admin = await ensureAdminUser();
  await q(`delete from sessions where expires_at <= now()`);
  const token = randomToken(32);
  const expires = new Date(Date.now() + ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000);
  await q(`insert into sessions(token_hash, user_id, expires_at) values ($1,$2,$3)`, [sha256Hex(token), admin.id, expires]);
  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureAppUrl(),
    path: "/",
    expires,
  });
  return { ok: true };
}

export interface AdminUser {
  id: number;
  display_name: string;
  email: string | null;
}

export async function getAdminUser(): Promise<AdminUser | null> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  try {
    const row = await one<AdminUser & { sess_expires: string }>(
      `select u.id, u.display_name, u.email, s.expires_at as sess_expires
         from sessions s join users u on u.id = s.user_id
        where s.token_hash = $1 and u.is_admin = true`,
      [sha256Hex(token)],
    );
    if (!row || new Date(row.sess_expires).getTime() <= Date.now()) return null;
    return { id: row.id, display_name: row.display_name, email: row.email };
  } catch {
    return null;
  }
}

export async function requireAdmin(): Promise<AdminUser> {
  const admin = await getAdminUser();
  if (!admin) throw new Error("UNAUTHORIZED_ADMIN");
  return admin;
}

export async function adminLogout(): Promise<void> {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (token) await q(`delete from sessions where token_hash = $1`, [sha256Hex(token)]);
  store.set(ADMIN_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

// ---------------------------------------------------------------------------
// Anonymous contributors: find-or-create a user row by display name.
// ---------------------------------------------------------------------------
export function validateSupporterName(nameInput: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = cleanDisplayName(nameInput);
  if (name.length < 2) return { ok: false, error: "Nama kontributor minimal 2 karakter." };
  if (name.length > 60) return { ok: false, error: "Nama kontributor maksimal 60 karakter." };
  if (!/[A-Za-zÀ-ÿ]/.test(name)) return { ok: false, error: "Nama kontributor harus mengandung huruf." };
  if (/^(admin|administrator|sistem|system|anonim|anonymous)$/i.test(name)) {
    return { ok: false, error: "Nama itu dipakai sistem. Pilih nama lain." };
  }
  if (/[\u0000-\u001F\u007F<>]/.test(name)) return { ok: false, error: "Nama kontributor mengandung karakter yang tidak diperbolehkan." };
  return { ok: true, name };
}

export async function getOrCreateContributor(nameInput: string): Promise<{ id: number; display_name: string }> {
  const name = cleanDisplayName(nameInput);
  const existing = await one<{ id: number; display_name: string }>(
    `select id, display_name from users where email is null and lower(display_name) = lower($1)`,
    [name],
  );
  if (existing) return existing;
  try {
    const created = await one<{ id: number; display_name: string }>(
      `insert into users(email, display_name, is_admin) values (null, $1, false) returning id, display_name`,
      [name],
    );
    return created!;
  } catch (err: any) {
    if (err?.code === "23505") {
      const retry = await one<{ id: number; display_name: string }>(
        `select id, display_name from users where email is null and lower(display_name) = lower($1)`,
        [name],
      );
      if (retry) return retry;
    }
    throw err;
  }
}
