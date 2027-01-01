import { getPool, q, one } from "./db";
import { generateClaimCode, sha256Hex, normalizeClaimCode } from "./hash";
import {
  LICENCE_VERSION,
  LEASE_FIRST_CHUNK_MS,
  LEASE_EXTENSION_MS,
  LEASE_HARD_CAP_MS,
} from "./config";

export type ClaimMode = "single" | "multi" | "pack100";
export type ClaimStatus = "active" | "completed" | "expired" | "revoked";
export type ClaimBookStatus = "active" | "completed" | "expired" | "revoked";

export interface ClaimRow {
  id: number;
  user_id: number;
  mode: ClaimMode;
  code_hash: string;
  code_last4: string | null;
  status: ClaimStatus;
  licence_version: string;
  client_route: string;
  created_at: string;
  updated_at: string;
}

export interface ClaimBookRow {
  id: number;
  claim_id: number;
  work_id: number;
  position: number;
  status: ClaimBookStatus;
  first_chunk_deadline: string;
  lease_expires_at: string;
  hard_cap_at: string;
  first_chunk_at: string | null;
  last_chunk_at: string | null;
  completed_at: string | null;
  accepted_count: number;
  total_count: number;
}

export interface ClaimConflict {
  workId: number;
  title: string;
  claimedBy: string | null;
  progressPct: number;
  leaseRemainingMs: number;
}

export type CreateClaimResult =
  | {
      ok: true;
      claimId: number;
      code: string;
      mode: ClaimMode;
      books: Array<{ workId: number; title: string }>;
    }
  | { ok: false; error: string; message: string; conflicts?: ClaimConflict[] };

/**
 * Expire leases that ran out (lease_expires_at) or hit the 7-day hard cap.
 * Partial progress is kept: accepted chunks stay accepted; the book simply
 * returns to `available` so the next contributor can resume from there.
 */
export async function sweepExpiredClaims(): Promise<number> {
  const res = await q<{ n: number }>(`
    with expired as (
      update claim_books cb
         set status = 'expired', updated_at = now()
       where cb.status = 'active'
         and (cb.lease_expires_at <= now() or cb.hard_cap_at <= now())
      returning cb.work_id, cb.claim_id
    ),
    w as (
      update works set status = 'available', updated_at = now()
       where id in (select work_id from expired)
         and status in ('claimed', 'in_progress')
    )
    select count(*)::int as n from expired
  `);
  // Separate statement on purpose: inside the CTE above, claim_books still
  // looks the way it did before the update, so the claim would never close.
  await q(`
    update claims c
       set status = case when exists (select 1 from claim_books cb where cb.claim_id = c.id and cb.status <> 'completed')
                           or not exists (select 1 from claim_books cb where cb.claim_id = c.id)
                         then 'expired' else 'completed' end,
           updated_at = now()
     where c.status = 'active'
       and not exists (select 1 from claim_books cb where cb.claim_id = c.id and cb.status = 'active')
  `);
  return res[0]?.n ?? 0;
}

function conflictDetails(rows: Array<Record<string, any>>): ClaimConflict[] {
  const now = Date.now();
  return rows.map((r) => ({
    workId: r.work_id,
    title: r.title,
    claimedBy: r.display_name ?? null,
    progressPct: r.total_count > 0 ? Math.round((r.accepted_count / r.total_count) * 100) : 0,
    leaseRemainingMs: Math.max(0, new Date(r.lease_expires_at).getTime() - now),
  }));
}

async function activeConflicts(workIds: number[]): Promise<ClaimConflict[]> {
  if (!workIds.length) return [];
  const rows = await q(
    `select cb.work_id, w.title, cb.accepted_count, cb.total_count, cb.lease_expires_at, u.display_name
       from claim_books cb
       join works w on w.id = cb.work_id
       join claims c on c.id = cb.claim_id
       join users u on u.id = c.user_id
      where cb.status = 'active' and cb.work_id = any($1::int[])`,
    [workIds],
  );
  return conflictDetails(rows);
}

/**
 * Create a claim atomically. Modes:
 *  - single: exactly one chosen book
 *  - multi:  several chosen books (all or nothing)
 *  - pack100: the next up-to-100 most-popular unclaimed eligible books
 * The partial unique index claim_books_one_active_per_work guarantees that
 * only one active claim can ever exist per book, even under concurrent clicks.
 */
export async function createClaim(input: {
  userId: number;
  mode: ClaimMode;
  workIds?: number[];
  route?: "mcp" | "github";
  acceptLicence: boolean;
}): Promise<CreateClaimResult> {
  const { userId, mode, acceptLicence } = input;
  const route = input.route ?? "mcp";
  if (!acceptLicence) {
    return {
      ok: false,
      error: "licence_not_accepted",
      message: "Kamu harus menyetujui lisensi terjemahan (CC BY 4.0) sebelum mengklaim buku.",
    };
  }
  await sweepExpiredClaims();

  const user = await one<{ id: number; banned_at: string | null }>(`select id, banned_at from users where id = $1`, [userId]);
  if (!user) return { ok: false, error: "user_not_found", message: "Akun tidak ditemukan." };
  if (user.banned_at) return { ok: false, error: "user_banned", message: "Akun ini diblokir dari fitur kontribusi." };

  // Anti-abuse: claim rate limits per account.
  const recent = await one<{ n: number }>(
    `select count(*)::int as n from claims where user_id = $1 and created_at > now() - interval '24 hours'`,
    [userId],
  );
  const active = await one<{ n: number }>(
    `select count(*)::int as n from claim_books cb join claims c on c.id = cb.claim_id where c.user_id = $1 and cb.status = 'active'`,
    [userId],
  );
  const recentLimit = mode === "pack100" ? 1 : 10;
  const activeLimit = mode === "pack100" ? 100 : 10;
  if ((recent?.n ?? 0) >= recentLimit) {
    return { ok: false, error: "rate_limited", message: "Batas klaim per akun dalam 24 jam tercapai. Coba lagi besok." };
  }
  if ((active?.n ?? 0) >= activeLimit) {
    return { ok: false, error: "too_many_active_claims", message: "Terlalu banyak klaim aktif. Selesaikan atau tunggu klaim kedaluwarsa." };
  }

  let requestedIds: number[] = [];
  if (mode === "single" || mode === "multi") {
    requestedIds = [...new Set((input.workIds ?? []).map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
    if (requestedIds.length === 0) return { ok: false, error: "no_books", message: "Pilih minimal satu buku." };
    if (mode === "single" && requestedIds.length !== 1) {
      return { ok: false, error: "invalid_selection", message: "Mode satu buku hanya boleh memilih satu buku." };
    }
    if (mode === "multi" && (requestedIds.length < 2 || requestedIds.length > 20)) {
      return { ok: false, error: "invalid_selection", message: "Pilih 2 sampai 20 buku untuk mode beberapa buku." };
    }
  }

  const code = generateClaimCode();
  const codeHash = sha256Hex(normalizeClaimCode(code));
  const client = await getPool().connect();
  try {
    await client.query("begin");

    let selected: Array<{ id: number; title: string; chunk_count: number | null; status: string }> = [];

    if (mode === "pack100") {
      const res = await client.query(
        `select w.id, w.title, w.chunk_count, w.status
           from works w
          where w.rights_status = 'eligible'
            and w.status = 'available'
            and w.language in ('en','id')
            and not exists (select 1 from claim_books cb where cb.work_id = w.id and cb.status = 'active')
          order by (w.curated_order is null) asc, w.curated_order asc nulls last, w.popularity_rank asc nulls last, w.downloads_30d desc nulls last, w.id asc
          limit 100
          for update of w skip locked`,
      );
      selected = res.rows;
      if (selected.length === 0) {
        await client.query("rollback");
        return { ok: false, error: "no_books_available", message: "Tidak ada buku eligibel yang belum diklaim untuk paket 100." };
      }
    } else {
      const res = await client.query(
        `select w.id, w.title, w.chunk_count, w.status, w.rights_status
           from works w where w.id = any($1::int[]) order by w.id for update`,
        [requestedIds],
      );
      const rows = res.rows;
      const byId = new Map(rows.map((r) => [r.id, r]));
      const problems: string[] = [];
      const notEligible: number[] = [];
      for (const id of requestedIds) {
        const w = byId.get(id);
        if (!w) problems.push(`Buku #${id} tidak ditemukan.`);
        else if (w.rights_status !== "eligible") problems.push(`"${w.title}" belum lolos filter hak cipta.`);
        else if (w.status === "claimed" || w.status === "in_progress") notEligible.push(id);
        else if (w.status !== "available") problems.push(`"${w.title}" berstatus ${w.status} dan tidak bisa diklaim.`);
      }
      if (problems.length) {
        await client.query("rollback");
        return { ok: false, error: "invalid_selection", message: problems.join(" ") };
      }
      const conflicts = await activeConflictsByIds(client, notEligible);
      if (conflicts.length) {
        await client.query("rollback");
        return {
          ok: false,
          error: "claimed",
          message: conflicts.map((c) => `"${c.title}" sedang diterjemahkan oleh ${c.claimedBy ?? "kontributor lain"}.`).join(" "),
          conflicts,
        };
      }
      selected = rows;
    }

    if (selected.length === 0) {
      await client.query("rollback");
      return { ok: false, error: "no_books_available", message: "Tidak ada buku yang bisa diklaim." };
    }

    const claimRes = await client.query(
      `insert into claims(user_id, mode, code_hash, code_last4, status, licence_version, client_route)
       values ($1,$2,$3,$4,'active',$5,$6) returning id`,
      [userId, mode, codeHash, code.slice(-4), LICENCE_VERSION, route],
    );
    const claimId = claimRes.rows[0].id as number;
    await client.query(`insert into licence_acceptances(user_id, claim_id, version) values ($1,$2,$3)`, [
      userId,
      claimId,
      LICENCE_VERSION,
    ]);

    let position = 0;
    for (const w of selected) {
      position++;
      const acc = await client.query(
        `select count(*)::int as n from chunk_submissions cs join chunks c on c.id = cs.chunk_id
          where c.work_id = $1 and cs.status = 'accepted'`,
        [w.id],
      );
      const accepted = acc.rows[0].n as number;
      await client.query(
        `insert into claim_books(claim_id, work_id, position, status, first_chunk_deadline, lease_expires_at, hard_cap_at, accepted_count, total_count)
         values ($1,$2,$3,'active', now() + ($4::bigint * interval '1 millisecond'), now() + ($4::bigint * interval '1 millisecond'), now() + ($5::bigint * interval '1 millisecond'), $6, $7)`,
        [claimId, w.id, position, LEASE_FIRST_CHUNK_MS, LEASE_HARD_CAP_MS, accepted, w.chunk_count ?? 0],
      );
      await client.query(`update works set status = 'claimed', updated_at = now() where id = $1`, [w.id]);
      await client.query(
        `insert into work_events(work_id, claim_id, type, data) values ($1,$2,'claimed',$3)`,
        [w.id, claimId, JSON.stringify({ user_id: userId, mode, position })],
      );
    }

    await client.query("commit");
    return {
      ok: true,
      claimId,
      code,
      mode,
      books: selected.map((w) => ({ workId: w.id, title: w.title })),
    };
  } catch (err: any) {
    try {
      await client.query("rollback");
    } catch {
      /* ignore */
    }
    if (err?.code === "23505") {
      // Lost the race for at least one book; report who is working on it.
      const conflicts = await activeConflictsByIds(client, requestedIds);
      return {
        ok: false,
        error: "claimed",
        message: conflicts.length
          ? conflicts.map((c) => `"${c.title}" sedang diterjemahkan oleh ${c.claimedBy ?? "kontributor lain"}.`).join(" ")
          : "Buku baru saja diklaim kontributor lain. Coba lagi.",
        conflicts,
      };
    }
    throw err;
  } finally {
    client.release();
  }
}

async function activeConflictsByIds(client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }, ids: number[]): Promise<ClaimConflict[]> {
  if (!ids.length) return [];
  const res = await client.query(
    `select cb.work_id, w.title, cb.accepted_count, cb.total_count, cb.lease_expires_at, u.display_name
       from claim_books cb
       join works w on w.id = cb.work_id
       join claims c on c.id = cb.claim_id
       join users u on u.id = c.user_id
      where cb.status = 'active' and cb.work_id = any($1::int[])`,
    [ids],
  );
  return conflictDetails(res.rows);
}

export async function findClaimByCode(codeInput: string): Promise<(ClaimRow & { display_name: string; email: string | null }) | null> {
  const code = normalizeClaimCode(codeInput);
  if (!/^GB-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)) return null;
  return one<ClaimRow & { display_name: string; email: string | null }>(
    `select c.*, u.display_name, u.email from claims c join users u on u.id = c.user_id where c.code_hash = $1`,
    [sha256Hex(code)],
  );
}

/** Pull requests are public, so they carry the claim's hash instead of the code. */
export async function findClaimByRef(ref: string): Promise<(ClaimRow & { display_name: string; email: string | null }) | null> {
  if (!/^[0-9a-f]{64}$/.test(ref)) return null;
  return one<ClaimRow & { display_name: string; email: string | null }>(
    `select c.*, u.display_name, u.email from claims c join users u on u.id = c.user_id where c.code_hash = $1`,
    [ref],
  );
}

export interface ClaimBookView extends ClaimBookRow {
  title: string;
  author: string;
  slug: string;
  work_status: string;
  downloads_30d: number | null;
  curated_order: number | null;
  popularity_rank: number | null;
  chunk_count: number | null;
}

export async function getClaimBooks(claimId: number): Promise<ClaimBookView[]> {
  return q<ClaimBookView>(
    `select cb.*, w.title, w.author_text as author, w.slug, w.status as work_status, w.downloads_30d, w.curated_order, w.popularity_rank, w.chunk_count
       from claim_books cb join works w on w.id = cb.work_id
      where cb.claim_id = $1 order by cb.position`,
    [claimId],
  );
}

export async function getClaimById(claimId: number): Promise<ClaimRow | null> {
  return one<ClaimRow>(`select * from claims where id = $1`, [claimId]);
}

export async function revokeClaim(claimId: number): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const cb = await client.query(
      `update claim_books set status = 'revoked', updated_at = now() where claim_id = $1 and status = 'active' returning work_id`,
      [claimId],
    );
    for (const r of cb.rows) {
      await client.query(
        `update works set status = 'available', updated_at = now() where id = $1 and status in ('claimed','in_progress')`,
        [r.work_id],
      );
    }
    const c = await client.query(`update claims set status = 'revoked', updated_at = now() where id = $1`, [claimId]);
    await client.query("commit");
    return (c.rowCount ?? 0) > 0;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

/** Recompute accepted_count/total_count on one claim_book from the chunk tables. */
export async function refreshClaimBookCounts(claimBookId: number): Promise<ClaimBookRow | null> {
  await q(
    `update claim_books cb set
        accepted_count = (select count(*)::int from chunk_submissions cs join chunks c on c.id = cs.chunk_id where c.work_id = cb.work_id and cs.status = 'accepted'),
        total_count = coalesce((select chunk_count from works w where w.id = cb.work_id), 0),
        updated_at = now()
      where cb.id = $1`,
    [claimBookId],
  );
  return one<ClaimBookRow>(`select * from claim_books where id = $1`, [claimBookId]);
}
