/**
 * Integration tests for the claim → chunk → credit → publish-gate path.
 * They need the Postgres/PGlite server (`bun run db:up`) and skip cleanly when
 * it is not reachable. Every row created here is removed at the end.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { closePool, one, q } from "../src/lib/db";
import { createClaim, getClaimBooks } from "../src/lib/claims";
import { getNextChunk, submitChunk } from "../src/lib/pipeline";
import { computeCreditSnapshot } from "../src/lib/credit";
import { evaluatePublishGate } from "../src/lib/build";

// Six distinct paragraph pairs so every chunk translation is unique (QA
// treats identical chunk translations as a critical duplication error).
const SOURCES = [
  "The old lighthouse stood alone on the rocky shore while the grey waves rolled in from the sea. Every evening the keeper climbed the narrow stairs and lit the lamp for the ships far away.",
  "In the early morning the gardener opened the wooden gate and walked slowly along the path between the tall green hedges. The air smelled of wet earth and fresh flowers after the rain.",
  "The cook stirred the thick soup in the iron pot and tasted it with a small spoon. She added a pinch of salt, then called the children to set the table for supper.",
  "Several fishing boats returned to the harbor before the storm arrived, and the sailors tied their ropes tightly to the stone wall. Dark clouds were already covering the sky above the hill.",
  "The young student found an old book on the highest shelf of the silent library and opened it with careful hands. A yellow letter fell from between the pages and landed on the dusty floor.",
  "The train moved slowly through the quiet valley while the passengers watched the river shining under the evening light. An old woman offered bread to the child sitting beside the window.",
];
const TRANSLATIONS = [
  "Mercusuar tua itu berdiri sendiri di pantai berbatu sementara ombak kelabu bergulung masuk dari laut. Setiap malam penjaganya menaiki tangga sempit dan menyalakan lampu untuk kapal-kapal yang jauh di sana.",
  "Pada pagi-pagi benar tukang kebun membuka gerbang kayu dan berjalan perlahan di sepanjang lorong di antara pagar hijau yang tinggi. Udara berbau tanah basah dan bunga segar setelah hujan.",
  "Koki itu mengaduk sup kental di panci besi dan mencicipinya dengan sendok kecil. Ia menambahkan sejumput garam, lalu memanggil anak-anak untuk menata meja makan malam.",
  "Beberapa perahu nelayan kembali ke pelabuhan sebelum badai datang, dan para pelaut mengikat tali mereka erat-erat ke dinding batu. Awan gelap sudah menutupi langit di atas bukit.",
  "Siswa muda itu menemukan sebuah buku tua di rak tertinggi perpustakaan yang sunyi dan membukanya dengan tangan hati-hati. Sepucuk surat kuning jatuh dari sela halaman dan mendarat di lantai berdebu.",
  "Kereta api itu bergerak perlahan melewati lembah yang tenang sementara para penumpang mengamati sungai berkilau di bawah cahaya senja. Seorang perempuan tua menawarkan roti kepada anak yang duduk di samping jendela.",
];

const workIds: number[] = [];
const userIds: number[] = [];
let dbAvailable = false;

async function makeWork(chunkCount: number, tag: string): Promise<number> {
  const slug = `zz-test-${tag}-${randomUUID().slice(0, 8)}`;
  const work = await one<{ id: number }>(
    `insert into works(slug, title, title_norm, author_text, language, rights_status, status, chunk_count, genres, primary_genre, word_count, token_estimate, issued_year)
     values ($1, $2, $3, 'Test Author', 'en', 'eligible', 'available', $4, array['fiksi'], 'fiksi', 500, 600, 2000)
     returning id`,
    [slug, `Integration Test ${tag}`, `integration test ${tag}`, chunkCount],
  );
  const workId = work!.id;
  workIds.push(workId);
  // getAssembledBook() joins the primary edition, so give the fixture one.
  await q(
    `insert into editions(work_id, gutenberg_id, title, language, format_type, is_primary)
     values ($1, $2, $3, 'en', 'Text', true)`,
    [workId, 990000000 + workId, `Integration Test ${tag}`],
  );
  for (let i = 0; i < chunkCount; i++) {
    const par = `p${String(i + 1).padStart(4, "0")}`;
    const source = SOURCES[i % SOURCES.length];
    await q(
      `insert into chunks(work_id, chunk_index, paragraph_start, paragraph_end, paragraphs, heading, source_chars, token_estimate)
       values ($1,$2,$3,$3,$4::jsonb,null,$5,$6)`,
      [workId, i, i * 10 + 1, JSON.stringify([{ id: par, text: source }]), source.length, 200],
    );
  }
  return workId;
}

async function makeUser(tag: string): Promise<number> {
  const name = `Uji ${tag} ${randomUUID().slice(0, 6)}`;
  const user = await one<{ id: number }>(`insert into users(email, display_name) values (null, $1) returning id`, [name]);
  userIds.push(user!.id);
  return user!.id;
}

function translated(paragraphId: string, chunkIndex: number) {
  return [{ id: paragraphId, text: TRANSLATIONS[chunkIndex % TRANSLATIONS.length] }];
}

async function cleanup() {
  for (const id of workIds) await q(`delete from chunk_submissions where work_id = $1`, [id]);
  for (const id of userIds) await q(`delete from claims where user_id = $1`, [id]);
  for (const id of workIds) await q(`delete from works where id = $1`, [id]);
  for (const id of userIds) await q(`delete from users where id = $1`, [id]);
}

beforeAll(async () => {
  try {
    await q(`select 1`);
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  if (dbAvailable) {
    try {
      await cleanup();
    } finally {
      await closePool();
    }
  } else {
    await closePool().catch(() => {});
  }
});

describe("claims, leases, resume and credit (DB integration)", () => {
  it("enforces one active claim, expires leases, resumes accepted chunks, credits ≥20% co-supporters and blocks on pending audit", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const workId = await makeWork(5, "lima");
    const user1 = await makeUser("satu");
    const user2 = await makeUser("dua");

    const claimA = await createClaim({ userId: user1, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimA.ok).toBe(true);
    if (!claimA.ok) return;
    expect(claimA.code).toMatch(/^GB-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // One active claim per book, even for a different contributor.
    const dup = await createClaim({ userId: user2, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toBe("claimed");

    // First chunk, idempotent repeat, and immutability conflict.
    const nextA = await getNextChunk(claimA.code.toLowerCase().replace(/-/g, " "));
    expect(nextA.ok && nextA.chunk_id).toBe(`w${workId}-c000`);
    if (!nextA.ok || nextA.status === "done") throw new Error("expected first chunk");
    const first = await submitChunk({
      code: claimA.code,
      chunkId: nextA.chunk_id,
      paragraphs: translated("p0001", 0),
      clientInfo: { model: "integration-test-model", provider: "local", client: "vitest" },
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.duplicate).toBe(false);
      expect(first.progress).toMatchObject({ done: 1, total: 5 });
      expect(first.lease.first_chunk_done).toBe(true);
      expect(first.lease.lease_remaining_minutes).toBeGreaterThan(700); // +12h after acceptance, not 2h
    }
    const repeat = await submitChunk({ code: claimA.code, chunkId: nextA.chunk_id, paragraphs: translated("p0001", 0) });
    expect(repeat.ok && repeat.duplicate).toBe(true);
    const conflict = await submitChunk({
      code: claimA.code,
      chunkId: nextA.chunk_id,
      paragraphs: [{ id: "p0001", text: TRANSLATIONS[0].replace("Mercusuar tua itu", "Menara lampu tua itu") }],
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error).toBe("chunk_already_completed");

    // Let the lease run out: the claim expires, the work becomes available,
    // and the accepted chunk stays accepted.
    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1`, [claimA.claimId]);
    const claimB = await createClaim({ userId: user2, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimB.ok).toBe(true);
    if (!claimB.ok) return;
    const oldBooks = await getClaimBooks(claimA.claimId);
    expect(oldBooks[0].status).toBe("expired");
    expect(oldBooks[0].accepted_count).toBe(1);

    // Resume: the new contributor starts at the first unaccepted chunk.
    const nextB = await getNextChunk(claimB.code);
    expect(nextB.ok && nextB.chunk_id).toBe(`w${workId}-c001`);
    if (!nextB.ok || nextB.status === "done") throw new Error("expected second chunk");

    for (let i = 1; i < 5; i++) {
      const target = await getNextChunk(claimB.code);
      expect(target.ok).toBe(true);
      if (!target.ok || target.status === "done") throw new Error("expected pending chunk");
      expect(target.chunk_id).toBe(`w${workId}-c${String(i).padStart(3, "0")}`);
      const res = await submitChunk({
        code: claimB.code,
        chunkId: target.chunk_id,
        paragraphs: translated(`p${String(i + 1).padStart(4, "0")}`, i),
        clientInfo: { model: "integration-test-model", provider: "local", client: "vitest" },
      });
      expect(res.ok).toBe(true);
      if (i < 4 && res.ok) expect(res.book_status).toBe("active");
    }

    // Pending random audit sample blocks the normal publish gate.
    const pending = await one<{ n: number }>(`select count(*)::int as n from audit_samples where work_id = $1 and status = 'pending'`, [workId]);
    expect(pending?.n ?? 0).toBeGreaterThan(0);
    const gateBlocked = await evaluatePublishGate(workId);
    expect(gateBlocked.ok).toBe(false);
    expect(gateBlocked.qaStatus).toBe("passed");
    expect(gateBlocked.auditPending).toBeGreaterThan(0);

    // Credit: finisher gets the exact line; 1/5 = 20% earns co-supporter status.
    const credit = await computeCreditSnapshot(workId);
    expect(credit.credit_line).toBe("Terjemahan disupport oleh " + (await one<{ display_name: string }>(`select display_name from users where id = $1`, [user2]))!.display_name);
    expect(credit.co_supporters).toHaveLength(1);
    expect(credit.co_supporters[0]).toMatchObject({ user_id: user1, chunks: 1, pct: 0.2 });
    expect(credit.co_supporter_lines[0]).toMatch(/^Terjemahan disupport oleh /);
    expect(credit.model_line).toContain("integration-test-model");
    expect(credit.licence).toBe("CC-BY-4.0");

    // Passing the audit sample unblocks the gate.
    await q(`update audit_samples set status = 'passed', notes = 'integration test' where work_id = $1`, [workId]);
    const gateOpen = await evaluatePublishGate(workId);
    expect(gateOpen.ok).toBe(true);
    expect(gateOpen.reasons).toEqual([]);
    expect(gateOpen.auditPassed).toBe(true);

    // A single passing audit sample is not enough for a 5-chunk book if more are pending.
    await q(`insert into audit_samples(work_id, status, notes) values ($1, 'pending', 'uji tambahan')`, [workId]);
    const gateAgain = await evaluatePublishGate(workId);
    expect(gateAgain.ok).toBe(false);
  }, 60_000);

  it("does not credit a co-supporter below 20% (1 of 6 chunks)", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const workId = await makeWork(6, "enam");
    const user1 = await makeUser("tiga");
    const user2 = await makeUser("empat");

    const claimA = await createClaim({ userId: user1, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimA.ok).toBe(true);
    if (!claimA.ok) return;
    const c0 = await getNextChunk(claimA.code);
    expect(c0.ok).toBe(true);
    if (!c0.ok || c0.status === "done") throw new Error("expected first chunk");
    expect((await submitChunk({ code: claimA.code, chunkId: c0.chunk_id, paragraphs: translated("p0001", 0) })).ok).toBe(true);

    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1`, [claimA.claimId]);
    const claimB = await createClaim({ userId: user2, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimB.ok).toBe(true);
    if (!claimB.ok) return;

    for (let i = 1; i < 6; i++) {
      const next = await getNextChunk(claimB.code);
      if (!next.ok || next.status === "done") throw new Error("expected pending chunk");
      const res = await submitChunk({
        code: claimB.code,
        chunkId: next.chunk_id,
        paragraphs: translated(`p${String(i + 1).padStart(4, "0")}`, i),
        clientInfo: { model: "integration-test-model", provider: "local", client: "vitest" },
      });
      expect(res.ok).toBe(true);
    }

    const credit = await computeCreditSnapshot(workId);
    expect(credit.contributors.find((c) => c.user_id === user1)?.pct).toBeCloseTo(1 / 6, 2);
    expect(credit.co_supporters).toEqual([]);
    expect(credit.co_supporter_lines).toEqual([]);
  }, 60_000);

  it("rejects claims without licence acceptance and invalid single selections", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const workId = await makeWork(1, "satu");
    const user = await makeUser("lima");
    const noLicence = await createClaim({ userId: user, mode: "single", workIds: [workId], acceptLicence: false });
    expect(noLicence.ok).toBe(false);
    if (!noLicence.ok) expect(noLicence.error).toBe("licence_not_accepted");

    const badSelection = await createClaim({ userId: user, mode: "single", workIds: [workId, workId + 999999], acceptLicence: true });
    expect(badSelection.ok).toBe(false);
    if (!badSelection.ok) expect(badSelection.error).toBe("invalid_selection");
  }, 30_000);
});
