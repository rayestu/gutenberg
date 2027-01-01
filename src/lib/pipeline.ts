import { getPool, q, one } from "./db";
import {
  findClaimByCode,
  findClaimByRef,
  getClaimBooks,
  sweepExpiredClaims,
  refreshClaimBookCounts,
  type ClaimBookView,
  type ClaimRow,
} from "./claims";
import { prepareWorkSource, getGlossary } from "./source";
import { hashTranslatedParagraphs, normalizeParagraphs, sha256Hex, type Paragraph as StoredParagraph } from "./hash";
import { validateChunk, type ValidationResult } from "./validate";
import { chunkInstructions, promptVersion } from "./prompt";
import { LEASE_EXTENSION_MS, LEASE_FIRST_CHUNK_MS } from "./config";
import { runQaForWork } from "./qa";
import { heavyWorkElsewhere, queueJob, recentPrepareFailure } from "./jobs";
import { estimateTokens, type Paragraph } from "./text";

const CHUNK_ID_RE = /^w(\d+)-c(\d+)$/;

export function chunkPublicId(workId: number, chunkIndex: number): string {
  return `w${workId}-c${String(chunkIndex).padStart(3, "0")}`;
}

export function parseChunkPublicId(id: string): { workId: number; chunkIndex: number } | null {
  const m = CHUNK_ID_RE.exec((id || "").trim());
  if (!m) return null;
  return { workId: Number(m[1]), chunkIndex: Number(m[2]) };
}

function leaseInfo(book: { lease_expires_at: string | Date; hard_cap_at: string | Date; first_chunk_deadline: string | Date; first_chunk_at: string | null }) {
  const now = Date.now();
  const rem = (v: string | Date) => Math.max(0, new Date(v).getTime() - now);
  return {
    lease_expires_at: new Date(book.lease_expires_at).toISOString(),
    hard_cap_at: new Date(book.hard_cap_at).toISOString(),
    first_chunk_deadline: new Date(book.first_chunk_deadline).toISOString(),
    first_chunk_done: Boolean(book.first_chunk_at),
    lease_remaining_minutes: Math.floor(rem(book.lease_expires_at) / 60000),
    hard_cap_remaining_minutes: Math.floor(rem(book.hard_cap_at) / 60000),
    extension_hours_per_chunk: LEASE_EXTENSION_MS / 3_600_000,
    first_chunk_hours: LEASE_FIRST_CHUNK_MS / 3_600_000,
  };
}

function progressOf(done: number, total: number) {
  return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
}

export async function ensurePreparedForClaim(book: ClaimBookView): Promise<{ ok: true; book: ClaimBookView } | { ok: false; error: string; message: string }> {
  if (!book.chunk_count || book.chunk_count === 0) {
    try {
      await prepareWorkSource(book.work_id);
    } catch (err) {
      return {
        ok: false,
        error: "source_unavailable",
        message: `Teks sumber untuk "${book.title}" belum bisa disiapkan: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
  const refreshed = await refreshClaimBookCounts(book.id);
  const bookRow = await one<ClaimBookView>(
    `select cb.*, w.title, w.author_text as author, w.slug, w.status as work_status, w.downloads_30d, w.curated_order, w.popularity_rank, w.chunk_count
       from claim_books cb join works w on w.id = cb.work_id where cb.id = $1`,
    [book.id],
  );
  return { ok: true, book: { ...(bookRow as ClaimBookView), accepted_count: refreshed?.accepted_count ?? book.accepted_count } };
}

/** Final check of a finished book, here or in the job runner. */
async function checkFinishedBook(workId: number, claimId: number): Promise<{ status: string; model: string | null }> {
  if (heavyWorkElsewhere()) {
    await queueJob("qa", workId);
    return { status: "queued", model: null };
  }
  const qa = await runQaForWork(workId, claimId, { deferExternal: true });
  return { status: qa.status, model: qa.model };
}

/** Mark a claim book completed (all chunks accepted) and move the work to QA. */
async function finalizeCompletedClaimBook(claimBookId: number): Promise<{ workId: number; claimId: number } | null> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const cb = await client.query(`select * from claim_books where id = $1 for update`, [claimBookId]);
    const book = cb.rows[0];
    if (!book || book.status !== "active") {
      await client.query("rollback");
      return null;
    }
    const pending = await client.query(
      `select count(*)::int as n from chunks c where c.work_id = $1
         and not exists (select 1 from chunk_submissions cs where cs.chunk_id = c.id and cs.status = 'accepted')`,
      [book.work_id],
    );
    if (pending.rows[0].n > 0) {
      await client.query("rollback");
      return null;
    }
    await client.query(
      `update claim_books set status = 'completed', completed_at = now(), updated_at = now(),
          accepted_count = (select count(*)::int from chunk_submissions cs join chunks c on c.id = cs.chunk_id where c.work_id = $2 and cs.status = 'accepted'),
          total_count = greatest(total_count, (select count(*)::int from chunks where work_id = $2))
        where id = $1`,
      [claimBookId, book.work_id],
    );
    await client.query(`update works set status = 'qa', updated_at = now() where id = $1 and status in ('claimed','in_progress','available')`, [book.work_id]);
    const other = await client.query(`select count(*)::int as n from claim_books where claim_id = $1 and status = 'active'`, [book.claim_id]);
    if (other.rows[0].n === 0) {
      await client.query(`update claims set status = 'completed', updated_at = now() where id = $1 and status = 'active'`, [book.claim_id]);
    }
    await client.query(`insert into work_events(work_id, claim_id, type, data) values ($1,$2,'claim_book_completed','{}')`, [book.work_id, book.claim_id]);
    await client.query("commit");
    return { workId: book.work_id, claimId: book.claim_id };
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Tool: get_claim
// ---------------------------------------------------------------------------
export async function getClaimInfo(codeInput: string) {
  await sweepExpiredClaims();
  const claim = await findClaimByCode(codeInput);
  if (!claim) return { ok: false as const, error: "invalid_code", message: "Kode klaim tidak dikenal. Periksa kembali penulisan kode (format GB-XXXX-XXXX-XXXX)." };
  const books = await getClaimBooks(claim.id);
  const now = Date.now();
  return {
    ok: true as const,
    claim: {
      mode: claim.mode,
      status: claim.status,
      route: claim.client_route,
      licence: claim.licence_version,
      supporter: claim.display_name,
      created_at: new Date(claim.created_at).toISOString(),
    },
    books: books.map((b) => ({
      work_id: b.work_id,
      title: b.title,
      author: b.author,
      status: b.status,
      work_status: b.work_status,
      progress: progressOf(b.accepted_count, b.chunk_count ?? b.total_count),
      lease: leaseInfo(b),
      expired: b.status === "active" && (new Date(b.lease_expires_at).getTime() <= now || new Date(b.hard_cap_at).getTime() <= now),
    })),
    next_step:
      claim.status === "revoked"
        ? "Klaim ini telah dicabut oleh admin."
        : books.some((b) => b.status === "active")
          ? "Panggil get_next_chunk dengan claim_code yang sama untuk mengambil potongan teks berikutnya."
          : books.some((b) => b.status !== "completed")
            ? "Klaim kedaluwarsa. Buku yang belum selesai kembali tersedia; klaim ulang di situs."
            : "Semua buku dalam klaim ini selesai diterjemahkan.",
  };
}

// ---------------------------------------------------------------------------
// Tool: get_next_chunk
// ---------------------------------------------------------------------------
// How long one request waits for a text that is being prepared elsewhere. Short
// enough for the time limits of MCP clients.
const PREPARE_WAIT_MS = 40_000;

/**
 * The next chunk to translate. If the book is still being prepared, wait for it
 * and, when that takes too long, tell the client to ask again on its own.
 */
export async function getNextChunk(codeInput: string, waitMs = PREPARE_WAIT_MS) {
  const until = Date.now() + waitMs;
  let res = await findNextChunk(codeInput);
  while (res.ok && res.status === "preparing" && Date.now() < until) {
    await new Promise((r) => setTimeout(r, Math.min(3_000, waitMs)));
    const ready = await one(`select 1 from works where id = any($1::int[]) and chunk_count > 0 limit 1`, [res.work_ids]);
    const gaveUp = ready ? null : await recentPrepareFailure(res.work_ids[0]);
    if (ready || gaveUp) res = await findNextChunk(codeInput);
  }
  return res;
}

async function findNextChunk(codeInput: string) {
  await sweepExpiredClaims();
  const claim = await findClaimByCode(codeInput);
  if (!claim) return { ok: false as const, error: "invalid_code", message: "Kode klaim tidak dikenal." };
  if (claim.status === "revoked") return { ok: false as const, error: "claim_revoked", message: "Klaim ini telah dicabut oleh admin." };

  for (let attempt = 0; attempt < 25; attempt++) {
    const books = await getClaimBooks(claim.id);
    const active = books.filter((b) => b.status === "active");
    if (active.length === 0) {
      if (books.length > 0 && books.every((b) => b.status === "completed")) {
        return {
          ok: true as const,
          status: "done" as const,
          message: "Semua chunk dalam klaim ini sudah selesai diterjemahkan. Buku sedang menunggu QA dan penerbitan.",
          claim_status: "completed",
        };
      }
      return {
        ok: false as const,
        error: "claim_expired",
        message: `Klaim sudah kedaluwarsa${books.some((b) => b.status === "completed") ? ` (${books.filter((b) => b.status === "completed").length} dari ${books.length} buku selesai)` : ""}. Chunk yang sudah tersimpan tetap aman; buku yang belum selesai kembali tersedia untuk diklaim ulang.`,
      };
    }

    let progressed = false;
    const preparing: number[] = [];
    for (const book of active) {
      if (heavyWorkElsewhere() && !book.chunk_count) {
        const failure = await recentPrepareFailure(book.work_id);
        if (failure && active.length === 1) {
          return { ok: false as const, error: "source_unavailable", message: `Teks sumber untuk "${book.title}" belum bisa disiapkan: ${failure}` };
        }
        if (!failure) {
          await queueJob("prepare", book.work_id);
          preparing.push(book.work_id);
        }
        continue;
      }
      const prep = await ensurePreparedForClaim(book);
      if (!prep.ok) return prep;
      const b = prep.book;

      const pendingChunk = await one<{
        id: number;
        work_id: number;
        chunk_index: number;
        paragraphs: Paragraph[];
        heading: string | null;
        token_estimate: number;
      }>(
        `select c.id, c.work_id, c.chunk_index, c.paragraphs, c.heading, c.token_estimate
           from chunks c
          where c.work_id = $1
            and not exists (select 1 from chunk_submissions cs where cs.chunk_id = c.id and cs.status = 'accepted')
          order by c.chunk_index asc
          limit 1`,
        [b.work_id],
      );

      if (!pendingChunk) {
        const fin = await finalizeCompletedClaimBook(b.id);
        if (fin) await checkFinishedBook(fin.workId, fin.claimId);
        progressed = true;
        break;
      }

      const total = b.chunk_count ?? b.total_count;
      const done = b.accepted_count;
      const glossary = await getGlossary(b.work_id);

      // Last ~3 sentences of the previous accepted chunk, for context.
      let previousContext: string | null = null;
      if (pendingChunk.chunk_index > 0) {
        const prev = await one<{ paragraphs: StoredParagraph[] }>(
          `select cs.paragraphs from chunk_submissions cs join chunks c on c.id = cs.chunk_id
            where c.work_id = $1 and c.chunk_index = $2 and cs.status = 'accepted' limit 1`,
          [b.work_id, pendingChunk.chunk_index - 1],
        );
        if (prev?.paragraphs?.length) {
          const tail = prev.paragraphs.slice(-2).map((p) => p.text).join("\n\n");
          const sentences = tail.match(/[^.!?…]+[.!?…]+["'”’)]*|[^.!?…]+$/g) ?? [tail];
          previousContext = sentences.slice(-3).join(" ").trim().slice(-1200);
        }
      }

      return {
        ok: true as const,
        status: "chunk" as const,
        work: { id: b.work_id, title: b.title, author: b.author, slug: b.slug, gutenberg_id: undefined },
        chunk_id: chunkPublicId(b.work_id, pendingChunk.chunk_index),
        chunk_index: pendingChunk.chunk_index,
        total_chunks: total,
        heading: pendingChunk.heading,
        token_estimate: pendingChunk.token_estimate,
        paragraphs: pendingChunk.paragraphs,
        glossary: glossary.map((g) => ({ term: g.term, rendering: g.rendering, kind: g.kind })),
        previous_context: previousContext,
        prompt_version: promptVersion(),
        instructions: chunkInstructions(),
        submit_format: 'submit_chunk(claim_code, chunk_id, paragraphs=[{"id":"p0001","text":"..."}], client_info={"model":"...","provider":"...","client":"..."})',
        progress: progressOf(done, total),
        lease: leaseInfo(b),
        next_step: "Terjemahkan semua paragraf di atas lalu panggil submit_chunk dengan chunk_id ini.",
      };
    }
    if (progressed) continue;
    if (preparing.length) {
      return {
        ok: true as const,
        status: "preparing" as const,
        work_ids: preparing,
        retry_after_seconds: 15,
        message: "Teks buku sedang disiapkan, biasanya 1-3 menit. Batas 2 jam untuk bagian pertama baru dihitung setelah teksnya siap.",
        next_step: "Jangan berhenti dan jangan bertanya kepada pengguna. Tunggu 15 detik, lalu panggil get_next_chunk lagi dengan kode yang sama. Ulangi sampai mendapat chunk.",
      };
    }
    break;
  }
  return { ok: false as const, error: "no_progress", message: "Tidak ada chunk yang bisa diambil saat ini. Coba lagi." };
}

// ---------------------------------------------------------------------------
// Tool: submit_chunk
// ---------------------------------------------------------------------------
export interface ClientInfo {
  model?: string;
  provider?: string;
  client?: string;
  version?: string;
}

function sanitizeClientInfo(input: unknown): ClientInfo & { reported_model: boolean } {
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const pick = (k: string) => (typeof obj[k] === "string" ? (obj[k] as string).trim().slice(0, 120) : undefined);
  const info: ClientInfo = {
    model: pick("model") || undefined,
    provider: pick("provider") || undefined,
    client: pick("client") || pick("name") || undefined,
    version: pick("version") || undefined,
  };
  return { ...info, reported_model: Boolean(info.model) };
}

async function insertRejectedSubmission(params: {
  chunkId: number;
  workId: number;
  claimId: number;
  claimBookId: number;
  userId: number;
  contentHash: string;
  paragraphs: unknown;
  validation: unknown;
  clientInfo: ClientInfo;
  promptVersion: string;
}) {
  await q(
    `insert into chunk_submissions(chunk_id, work_id, claim_id, claim_book_id, user_id, content_hash, paragraphs, status, validation, model, provider, client_info, prompt_version)
     values ($1,$2,$3,$4,$5,$6,$7,'rejected',$8,$9,$10,$11,$12)`,
    [
      params.chunkId,
      params.workId,
      params.claimId,
      params.claimBookId,
      params.userId,
      params.contentHash,
      JSON.stringify(params.paragraphs ?? []),
      JSON.stringify(params.validation ?? {}),
      params.clientInfo.model ?? null,
      params.clientInfo.provider ?? null,
      JSON.stringify({ client: params.clientInfo.client, version: params.clientInfo.version }),
      params.promptVersion,
    ],
  );
}

/**
 * `opts.mergedPr` is for scripts/ingest-pr.ts only and must never be reachable
 * from the network: a maintainer already reviewed and merged the work, so the
 * claim is found by its public hash and may have expired while the pull
 * request was waiting.
 */
export async function submitChunk(
  input: { code: string; chunkId: string; paragraphs: unknown; clientInfo?: unknown },
  opts: { mergedPr?: { claimRef?: string } } = {},
) {
  await sweepExpiredClaims();
  const claim = opts.mergedPr?.claimRef ? await findClaimByRef(opts.mergedPr.claimRef) : await findClaimByCode(input.code);
  if (!claim) return { ok: false as const, error: "invalid_code", message: "Kode klaim tidak dikenal." };
  if (claim.status === "revoked") return { ok: false as const, error: "claim_revoked", message: "Klaim ini telah dicabut oleh admin." };
  const user = await one<{ banned_at: string | null }>(`select banned_at from users where id = $1`, [claim.user_id]);
  if (user?.banned_at) return { ok: false as const, error: "user_banned", message: "Akun ini diblokir." };

  const parsed = parseChunkPublicId(input.chunkId);
  if (!parsed) return { ok: false as const, error: "invalid_chunk_id", message: "chunk_id tidak valid. Gunakan chunk_id persis seperti yang dikembalikan get_next_chunk." };
  const chunk = await one<{ id: number; work_id: number; chunk_index: number; paragraphs: Paragraph[]; token_estimate: number }>(
    `select id, work_id, chunk_index, paragraphs, token_estimate from chunks where work_id = $1 and chunk_index = $2`,
    [parsed.workId, parsed.chunkIndex],
  );
  if (!chunk) return { ok: false as const, error: "invalid_chunk_id", message: "Chunk tidak ditemukan untuk buku ini." };

  const cb = await one<ClaimBookRowWithWork>(
    `select cb.*, w.title, w.chunk_count from claim_books cb join works w on w.id = cb.work_id where cb.claim_id = $1 and cb.work_id = $2`,
    [claim.id, chunk.work_id],
  );
  if (!cb) return { ok: false as const, error: "chunk_not_in_claim", message: "Chunk ini bukan bagian dari klaim kamu." };

  const clientInfo = sanitizeClientInfo(input.clientInfo);
  const promptVer = promptVersion();
  const glossary = await getGlossary(chunk.work_id);

  const late = Boolean(opts.mergedPr) && cb.status === "expired";
  if (late) {
    const other = await one<{ n: number }>(`select count(*)::int as n from claim_books where work_id = $1 and status = 'active'`, [chunk.work_id]);
    if ((other?.n ?? 0) > 0) {
      return { ok: false as const, error: "claimed_by_other", message: "Klaim asal sudah kedaluwarsa dan buku ini sedang dikerjakan kontributor lain. Jalankan ingest lagi setelah klaim itu selesai." };
    }
  }
  if (cb.status === "expired" && !late) {
    return { ok: false as const, error: "claim_expired", message: "Klaim untuk buku ini sudah kedaluwarsa. Chunk yang sudah tersimpan tetap aman; klaim ulang buku untuk melanjutkan." };
  }
  if (cb.status === "revoked") {
    return { ok: false as const, error: "claim_revoked", message: "Klaim ini telah dicabut oleh admin." };
  }

  // Is the chunk already accepted? Then submissions are idempotent by content hash.
  const existing = await one<{ id: number; content_hash: string; paragraphs: StoredParagraph[] }>(
    `select id, content_hash, paragraphs from chunk_submissions where chunk_id = $1 and status = 'accepted'`,
    [chunk.id],
  );
  const shapeValid = Array.isArray(input.paragraphs) && (input.paragraphs as any[]).every((p) => p && typeof p.id === "string" && typeof p.text === "string");
  const submittedHash = shapeValid
    ? hashTranslatedParagraphs(input.paragraphs as Array<{ id: string; text: string }>)
    : sha256Hex(JSON.stringify(input.paragraphs ?? null));

  if (existing) {
    if (submittedHash === existing.content_hash) {
      const fresh = await refreshClaimBookCounts(cb.id);
      return {
        ok: true as const,
        duplicate: true,
        chunk_id: chunkPublicId(chunk.work_id, chunk.chunk_index),
        message: "Chunk ini sudah tersimpan dengan teks yang sama. Tidak ada perubahan (no-op).",
        warnings: [],
        progress: progressOf(fresh?.accepted_count ?? cb.accepted_count, cb.chunk_count ?? cb.total_count),
        lease: fresh ? leaseInfo(fresh) : leaseInfo(cb),
        book_status: cb.status,
        next_step: cb.status === "completed" ? "Semua chunk selesai. Panggil get_next_chunk untuk memastikan." : "Panggil get_next_chunk untuk chunk berikutnya.",
      };
    }
    // Conflict: a completed chunk cannot be overwritten. Log for QA/admin.
    const conflictValidation = { conflict: true, message: "Completed chunk submitted with different text", submitted_hash: submittedHash, accepted_hash: existing.content_hash };
    await insertRejectedSubmission({
      chunkId: chunk.id,
      workId: chunk.work_id,
      claimId: claim.id,
      claimBookId: cb.id,
      userId: claim.user_id,
      contentHash: submittedHash,
      paragraphs: input.paragraphs,
      validation: conflictValidation,
      clientInfo,
      promptVersion: promptVer,
    });
    await q(`insert into work_events(work_id, claim_id, type, data) values ($1,$2,'chunk_conflict',$3)`, [
      chunk.work_id,
      claim.id,
      JSON.stringify({ chunk_id: chunk.id, chunk_index: chunk.chunk_index }),
    ]);
    return {
      ok: false as const,
      error: "chunk_already_completed",
      message: `Chunk ${chunkPublicId(chunk.work_id, chunk.chunk_index)} sudah selesai diterjemahkan dengan teks lain dan tidak bisa ditimpa. Konflik dicatat untuk QA/admin. Lanjutkan ke chunk berikutnya dengan get_next_chunk.`,
      chunk_id: chunkPublicId(chunk.work_id, chunk.chunk_index),
    };
  }
  if (cb.status === "completed") {
    return { ok: false as const, error: "claim_completed", message: "Buku ini sudah selesai dalam klaim ini." };
  }

  // Validate the submission.
  const validation: ValidationResult = validateChunk({
    source: chunk.paragraphs,
    translated: input.paragraphs,
    glossary,
  });
  const warnings = validation.warnings.map((w) => `${w.code}: ${w.message}`);
  if (!clientInfo.reported_model) warnings.push("client_info.model tidak diisi; model penerjemah tidak akan tercatat.");

  if (!validation.ok) {
    await insertRejectedSubmission({
      chunkId: chunk.id,
      workId: chunk.work_id,
      claimId: claim.id,
      claimBookId: cb.id,
      userId: claim.user_id,
      contentHash: submittedHash,
      paragraphs: input.paragraphs,
      validation,
      clientInfo,
      promptVersion: promptVer,
    });
    return {
      ok: false as const,
      error: "validation_failed",
      chunk_id: chunkPublicId(chunk.work_id, chunk.chunk_index),
      message: "Validasi gagal. Perbaiki semua error lalu panggil submit_chunk lagi untuk chunk yang sama.",
      errors: validation.errors,
      warnings,
      stats: validation.stats,
      progress: progressOf(cb.accepted_count, cb.chunk_count ?? cb.total_count),
      lease: leaseInfo(cb),
    };
  }

  // Accept atomically.
  const normalized = normalizeParagraphs((input.paragraphs as Array<{ id: string; text: string }>).map((p) => ({ id: p.id, text: p.text })));
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const lock = await client.query(`select * from claim_books where id = $1 for update`, [cb.id]);
    const book = lock.rows[0];
    if (!book || (book.status !== "active" && !(late && book.status === "expired"))) {
      await client.query("rollback");
      return { ok: false as const, error: "claim_expired", message: "Klaim tidak lagi aktif (kedaluwarsa, selesai, atau dicabut)." };
    }
    const race = await client.query(`select id, content_hash from chunk_submissions where chunk_id = $1 and status = 'accepted'`, [chunk.id]);
    if (race.rows.length) {
      await client.query("rollback");
      if (race.rows[0].content_hash === submittedHash) {
        return { ok: true as const, duplicate: true, chunk_id: chunkPublicId(chunk.work_id, chunk.chunk_index), message: "Sudah tersimpan (no-op).", warnings, progress: progressOf(book.accepted_count, book.total_count), lease: leaseInfo(book), book_status: book.status, next_step: "Panggil get_next_chunk." };
      }
      return { ok: false as const, error: "chunk_already_completed", message: "Chunk ini baru saja diselesaikan dengan teks lain." };
    }

    await client.query(
      `insert into chunk_submissions(chunk_id, work_id, claim_id, claim_book_id, user_id, content_hash, paragraphs, status, validation, model, provider, client_info, prompt_version, accepted_at)
       values ($1,$2,$3,$4,$5,$6,$7,'accepted',$8,$9,$10,$11,$12, now())`,
      [
        chunk.id,
        chunk.work_id,
        claim.id,
        cb.id,
        claim.user_id,
        submittedHash,
        JSON.stringify(normalized),
        JSON.stringify(validation),
        clientInfo.model ?? null,
        clientInfo.provider ?? null,
        JSON.stringify({ client: clientInfo.client ?? null, version: clientInfo.version ?? null, reported_model: clientInfo.reported_model }),
        promptVer,
      ],
    );

    const counts = await client.query(
      `select
         (select count(*)::int from chunk_submissions cs join chunks c on c.id = cs.chunk_id where c.work_id = $1 and cs.status = 'accepted') as accepted,
         (select count(*)::int from chunks where work_id = $1) as total`,
      [chunk.work_id],
    );
    const accepted = counts.rows[0].accepted as number;
    const total = counts.rows[0].total as number;
    const completed = accepted >= total && total > 0;

    const updated = await client.query(
      `update claim_books set
          accepted_count = $2,
          total_count = $3,
          first_chunk_at = coalesce(first_chunk_at, now()),
          last_chunk_at = now(),
          lease_expires_at = least(hard_cap_at, now() + ($4::bigint * interval '1 millisecond')),
          status = case when $5 then 'completed' else status end,
          completed_at = case when $5 then now() else completed_at end,
          updated_at = now()
        where id = $1
        returning *`,
      [cb.id, accepted, total, LEASE_EXTENSION_MS, completed],
    );
    // Work on one book keeps the rest of the same claim alive, so books waiting
    // their turn in a multi-book claim do not lapse. Each book
    // still ends at its own 7-day hard cap.
    await client.query(
      `update claim_books set
          lease_expires_at = greatest(lease_expires_at, least(hard_cap_at, now() + ($3::bigint * interval '1 millisecond'))),
          updated_at = now()
        where claim_id = $1 and id <> $2 and status = 'active'`,
      [claim.id, cb.id, LEASE_EXTENSION_MS],
    );
    // A late merged chunk does not take the book back: it stays available.
    if (completed || !late) {
      await client.query(
        `update works set status = $2, updated_at = now() where id = $1 and status in ('claimed','in_progress','available')`,
        [chunk.work_id, completed ? "qa" : "in_progress"],
      );
    }
    if (completed) {
      const other = await client.query(`select count(*)::int as n from claim_books where claim_id = $1 and status = 'active'`, [claim.id]);
      if (other.rows[0].n === 0) {
        await client.query(`update claims set status = 'completed', updated_at = now() where id = $1 and status = 'active'`, [claim.id]);
      }
    }
    await client.query(`insert into work_events(work_id, claim_id, type, data) values ($1,$2,'chunk_accepted',$3)`, [
      chunk.work_id,
      claim.id,
      JSON.stringify({ chunk_index: chunk.chunk_index, model: clientInfo.model ?? null, provider: clientInfo.provider ?? null }),
    ]);
    await client.query("commit");

    const qaSummary = completed ? await checkFinishedBook(chunk.work_id, claim.id) : null;

    return {
      ok: true as const,
      duplicate: false,
      chunk_id: chunkPublicId(chunk.work_id, chunk.chunk_index),
      message: completed
        ? "Chunk terakhir diterima. Buku lengkap dan masuk antrean QA."
        : "Chunk diterima dan disimpan. Lease diperpanjang.",
      warnings,
      stats: validation.stats,
      progress: progressOf(accepted, total),
      lease: leaseInfo(updated.rows[0]),
      book_status: completed ? "completed" : "active",
      qa: qaSummary,
      next_step: completed ? "Buku selesai. Panggil get_next_chunk untuk buku berikutnya dalam klaim ini atau dapatkan status done." : "Panggil get_next_chunk untuk chunk berikutnya.",
    };
  } catch (err: any) {
    await client.query("rollback");
    if (err?.code === "23505") {
      return { ok: false as const, error: "chunk_already_completed", message: "Chunk ini sudah diselesaikan oleh permintaan lain." };
    }
    throw err;
  } finally {
    client.release();
  }
}

interface ClaimBookRowWithWork extends ClaimBookRowLite {}

interface ClaimBookRowLite {
  id: number;
  claim_id: number;
  work_id: number;
  accepted_count: number;
  total_count: number;
  status: string;
  lease_expires_at: string | Date;
  hard_cap_at: string | Date;
  first_chunk_deadline: string | Date;
  first_chunk_at: string | null;
  title: string;
  chunk_count: number | null;
}

// ---------------------------------------------------------------------------
// Tool: get_progress
// ---------------------------------------------------------------------------
export async function getProgress(codeInput: string) {
  await sweepExpiredClaims();
  const claim = await findClaimByCode(codeInput);
  if (!claim) return { ok: false as const, error: "invalid_code", message: "Kode klaim tidak dikenal." };
  const books = await getClaimBooks(claim.id);
  return {
    ok: true as const,
    claim: { mode: claim.mode, status: claim.status, supporter: claim.display_name },
    books: books.map((b) => ({
      work_id: b.work_id,
      title: b.title,
      status: b.status,
      progress: progressOf(b.accepted_count, b.chunk_count ?? b.total_count),
      lease: leaseInfo(b),
    })),
    next_step:
      claim.status === "completed"
        ? "Semua buku selesai. Menunggu QA/penerbitan."
        : claim.status === "expired"
          ? "Klaim kedaluwarsa. Klaim ulang di situs untuk melanjutkan."
          : claim.status === "revoked"
            ? "Klaim dicabut admin."
            : "Panggil get_next_chunk untuk melanjutkan.",
  };
}

export { estimateTokens };
