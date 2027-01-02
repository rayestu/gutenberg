/**
 * Integration tests for the claim → chunk → credit → publish-gate path.
 * They need the Postgres/PGlite server (`bun run db:up`) and skip cleanly when
 * it is not reachable. Every row created here is removed at the end.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { closePool, one, q } from "../src/lib/db";
import { createClaim, getClaimBooks, getClaimById, sweepExpiredClaims } from "../src/lib/claims";
import { normalizeClaimCode, sha256Hex } from "../src/lib/hash";
import { runQaForWork } from "../src/lib/qa";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { getNextChunk, submitChunk } from "../src/lib/pipeline";
import { getWorkCard, listRandomAvailable, searchCatalogue } from "../src/lib/catalogue";
import { computeCreditSnapshot } from "../src/lib/credit";
import { buildDraft, evaluatePublishGate, getPublication, openPublicationFile, publishWork, rebuildPublication, unpublishWork } from "../src/lib/build";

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
  it("enforces one active claim, expires leases, resumes accepted chunks, credits every contributor and blocks on pending audit", async (ctx) => {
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
    if (!nextA.ok || nextA.status !== "chunk") throw new Error("expected first chunk");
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
    if (!nextB.ok || nextB.status !== "chunk") throw new Error("expected second chunk");

    for (let i = 1; i < 5; i++) {
      const target = await getNextChunk(claimB.code);
      expect(target.ok).toBe(true);
      if (!target.ok || target.status !== "chunk") throw new Error("expected pending chunk");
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

    // Credit: finisher gets the exact line; everyone else is listed too.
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

  it("credits a contributor with a single chunk, however small the share", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const workId = await makeWork(6, "enam");
    const user1 = await makeUser("tiga");
    const user2 = await makeUser("empat");

    const claimA = await createClaim({ userId: user1, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimA.ok).toBe(true);
    if (!claimA.ok) return;
    const c0 = await getNextChunk(claimA.code);
    expect(c0.ok).toBe(true);
    if (!c0.ok || c0.status !== "chunk") throw new Error("expected first chunk");
    expect((await submitChunk({ code: claimA.code, chunkId: c0.chunk_id, paragraphs: translated("p0001", 0) })).ok).toBe(true);

    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1`, [claimA.claimId]);
    const claimB = await createClaim({ userId: user2, mode: "single", workIds: [workId], acceptLicence: true, route: "mcp" });
    expect(claimB.ok).toBe(true);
    if (!claimB.ok) return;

    for (let i = 1; i < 6; i++) {
      const next = await getNextChunk(claimB.code);
      if (!next.ok || next.status !== "chunk") throw new Error("expected pending chunk");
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
    expect(credit.co_supporters.map((c) => c.user_id)).toEqual([user1]);
    expect(credit.co_supporter_lines).toHaveLength(1);
  }, 60_000);

  it("allows at most five books in one claim", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const ids: number[] = [];
    for (let i = 0; i < 6; i++) ids.push(await makeWork(1, `batas-${i}`));
    const user = await makeUser("batas");
    const six = await createClaim({ userId: user, mode: "multi", workIds: ids, acceptLicence: true });
    expect(six).toMatchObject({ ok: false, error: "invalid_selection" });
    const five = await createClaim({ userId: user, mode: "multi", workIds: ids.slice(0, 5), acceptLicence: true });
    expect(five.ok).toBe(true);
  });

  it("keeps queued books in a multi-book claim alive and closes the claim when they lapse", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const a = await makeWork(2, "antre-a");
    const b = await makeWork(2, "antre-b");
    const user = await makeUser("antre");
    const claim = await createClaim({ userId: user, mode: "multi", workIds: [a, b], acceptLicence: true });
    if (!claim.ok) throw new Error(claim.message);
    const minutesLeft = async (workId: number) =>
      (await one<{ m: number }>(`select extract(epoch from lease_expires_at - now())::int / 60 as m from claim_books where claim_id = $1 and work_id = $2`, [claim.claimId, workId]))!.m;
    expect(await minutesLeft(b)).toBeLessThanOrEqual(120);

    expect((await submitChunk({ code: claim.code, chunkId: `w${a}-c000`, paragraphs: translated("p0001", 0) })).ok).toBe(true);
    expect(await minutesLeft(b)).toBeGreaterThan(700);

    // The hard cap still wins over the extension.
    await q(`update claim_books set hard_cap_at = now() + interval '3 hours', lease_expires_at = now() + interval '1 hour' where claim_id = $1 and work_id = $2`, [claim.claimId, b]);
    expect((await submitChunk({ code: claim.code, chunkId: `w${a}-c001`, paragraphs: translated("p0002", 1) })).ok).toBe(true);
    expect(await minutesLeft(b)).toBeLessThanOrEqual(180);

    // Book a is done; when b lapses the claim must close as expired, not "done".
    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1 and work_id = $2`, [claim.claimId, b]);
    await sweepExpiredClaims();
    expect((await getClaimById(claim.claimId))!.status).toBe("expired");
    const next = await getNextChunk(claim.code);
    expect(next.ok).toBe(false);
    if (!next.ok) {
      expect(next.error).toBe("claim_expired");
      expect(next.message).toContain("1 dari 2 buku selesai");
    }
  }, 60_000);

  it("accepts a merged pull request after the claim expired, without the code and without taking the book back", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const workId = await makeWork(3, "pr");
    const user1 = await makeUser("pr-satu");
    const user2 = await makeUser("pr-dua");
    const claim = await createClaim({ userId: user1, mode: "single", workIds: [workId], acceptLicence: true, route: "github" });
    if (!claim.ok) throw new Error(claim.message);
    const claimRef = sha256Hex(normalizeClaimCode(claim.code));
    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1`, [claim.claimId]);

    // The public hash is not a credential, and an expired code stays expired online.
    const asCode = await submitChunk({ code: claimRef, chunkId: `w${workId}-c000`, paragraphs: translated("p0001", 0) });
    expect(!asCode.ok && asCode.error).toBe("invalid_code");
    const online = await submitChunk({ code: claim.code, chunkId: `w${workId}-c000`, paragraphs: translated("p0001", 0) });
    expect(!online.ok && online.error).toBe("claim_expired");

    const merged = (i: number) =>
      submitChunk({ code: "", chunkId: `w${workId}-c00${i}`, paragraphs: translated(`p000${i + 1}`, i) }, { mergedPr: { claimRef } });
    expect((await merged(0)).ok).toBe(true);
    expect((await one<{ status: string }>(`select status from works where id = $1`, [workId]))!.status).toBe("available");

    // Someone else holds the book now: leave it alone.
    const other = await createClaim({ userId: user2, mode: "single", workIds: [workId], acceptLicence: true });
    if (!other.ok) throw new Error(other.message);
    const blocked = await merged(1);
    expect(!blocked.ok && blocked.error).toBe("claimed_by_other");
    await q(`update claim_books set lease_expires_at = now() - interval '1 minute' where claim_id = $1`, [other.claimId]);

    expect((await merged(1)).ok).toBe(true);
    expect((await merged(2)).ok).toBe(true);
    expect((await one<{ status: string }>(`select status from works where id = $1`, [workId]))!.status).toBe("qa");
    expect((await computeCreditSnapshot(workId)).finisher.user_id).toBe(user1);
    // Readers still see "being translated", with the name, until it is published.
    const card = (await getWorkCard(workId))!;
    expect(card).toMatchObject({ status: "qa", statusLabel: "Sedang diterjemahkan" });
    expect(card.worker).toBeTruthy();
  }, 60_000);

  it("queues a missing text, keeps the client waiting by itself, and reports a real failure", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    vi.stubEnv("HEAVY_WORK", "github");
    vi.stubEnv("GITHUB_JOBS_TOKEN", "");
    try {
      const workId = await makeWork(2, "siap");
      await q(`update works set chunk_count = null where id = $1`, [workId]);
      const claim = await createClaim({ userId: await makeUser("siap"), mode: "single", workIds: [workId], acceptLicence: true });
      if (!claim.ok) throw new Error(claim.message);
      for (let i = 0; i < 2; i++) expect(await getNextChunk(claim.code, 0)).toMatchObject({ ok: true, status: "preparing", retry_after_seconds: 15 });
      expect(await q(`select kind, status from jobs where work_id = $1`, [workId])).toEqual([{ kind: "prepare", status: "queued" }]);

      // Ready while the request is still open: the same call returns the chunk.
      const waiting = getNextChunk(claim.code, 10_000);
      await q(`update works set chunk_count = 2 where id = $1`, [workId]);
      expect(await waiting).toMatchObject({ ok: true, status: "chunk", chunk_id: `w${workId}-c000` });

      await q(`update works set chunk_count = null where id = $1`, [workId]);
      await q(`update jobs set status = 'failed', error = 'unduhan gagal' where work_id = $1`, [workId]);
      expect(await getNextChunk(claim.code, 0)).toMatchObject({ ok: false, error: "source_unavailable" });
    } finally {
      vi.unstubAllEnvs();
    }
  }, 30_000);

  describe("AI review", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("reads every paragraph, blocks on real problems, and never passes an audit sample by itself", async (ctx) => {
      if (!dbAvailable) return ctx.skip();
      const workId = await makeWork(3, "qa");
      const user = await makeUser("qa");
      const claim = await createClaim({ userId: user, mode: "single", workIds: [workId], acceptLicence: true });
      if (!claim.ok) throw new Error(claim.message);

      const seen = new Set<string>();
      let issues: unknown[] = [];
      let fail = false;
      const server = createServer((req, res) => {
        let body = "";
        req.on("data", (d) => (body += d));
        req.on("end", () => {
          if (fail) return void res.writeHead(400).end();
          const msg = JSON.parse(JSON.parse(body).messages[1].content);
          let reply: unknown;
          if (msg.book) {
            for (const p of msg.paragraphs) seen.add(p.id);
            reply = { issues };
          } else reply = { paragraphs: msg.paragraphs.map((p: any) => ({ id: p.id, text: "Terjemahan pembanding yang berbeda." })) };
          res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
        });
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      vi.stubEnv("QA_API_BASE", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      vi.stubEnv("QA_API_KEY", "kunci-uji");
      vi.stubEnv("QA_MODEL", "editor-uji");
      vi.stubEnv("AUDIT_MODEL", "audit-uji");
      vi.stubEnv("AUDIT_MAX_DIVERGENCE", "");
      try {
        for (let i = 0; i < 3; i++) await submitChunk({ code: claim.code, chunkId: `w${workId}-c00${i}`, paragraphs: translated(`p000${i + 1}`, i) });
        // The last submission answers right away; the gate waits for the AI.
        expect(seen.size).toBe(0);
        expect((await evaluatePublishGate(workId)).qaStatus).toBe("flagged");

        const good = await runQaForWork(workId);
        expect(good).toMatchObject({ status: "passed", model: "editor-uji" });
        expect([...seen].sort()).toEqual(["p0001", "p0002", "p0003"]);
        const samples = await q<{ status: string; model: string; divergence: string }>(`select status, model, divergence from audit_samples where work_id = $1`, [workId]);
        expect(samples.length).toBeGreaterThan(0);
        for (const s of samples) {
          expect(s).toMatchObject({ status: "pending", model: "audit-uji" });
          expect(Number(s.divergence)).toBeGreaterThan(0.3);
        }

        issues = [{ chunk_index: 1, paragraph_id: "p0002", severity: "major", problem: "Salah arti." }];
        expect((await runQaForWork(workId)).status).toBe("failed");
        fail = true;
        const broken = await runQaForWork(workId);
        expect(broken.status).toBe("failed");
        expect(broken.model).toBe("qa-heuristik-lokal-v1"); // no credit for a model that did not finish
      } finally {
        server.close();
      }
    }, 60_000);
  });

  describe("published files", () => {
    afterEach(() => vi.unstubAllEnvs());
    const read = async (workId: number, format: "epub" | "pdf") =>
      Buffer.from(await new Response(await openPublicationFile((await getPublication(workId))!, format)).arrayBuffer());

    it("moves from the database to R2 on rebuild, survives a failed upload, and is removed on unpublish", async (ctx) => {
      if (!dbAvailable) return ctx.skip();
      const workId = await makeWork(2, "r2");
      const user = await makeUser("r2");
      const claim = await createClaim({ userId: user, mode: "single", workIds: [workId], acceptLicence: true });
      if (!claim.ok) throw new Error(claim.message);
      for (let i = 0; i < 2; i++) await submitChunk({ code: claim.code, chunkId: `w${workId}-c00${i}`, paragraphs: translated(`p000${i + 1}`, i) });
      await q(`update audit_samples set status = 'passed' where work_id = $1`, [workId]);

      // A tiny S3: objects in a map, signature header required.
      const bucket = new Map<string, Buffer>();
      let broken = "";
      const server = createServer((req, res) => {
        const parts: Buffer[] = [];
        req.on("data", (d) => parts.push(d));
        req.on("end", () => {
          if (!/^AWS4-HMAC-SHA256 Credential=kunci\/\d+\/auto\/s3\//.test(req.headers.authorization ?? "")) return void res.writeHead(403).end();
          if (broken && req.method === broken && (broken !== "PUT" || req.url!.endsWith(".pdf"))) return void res.writeHead(403).end();
          if (req.method === "PUT") bucket.set(req.url!, Buffer.concat(parts));
          if (req.method === "DELETE") bucket.delete(req.url!);
          const obj = bucket.get(req.url!);
          if (req.method === "GET") return void res.writeHead(obj ? 200 : 404).end(obj);
          res.writeHead(req.method === "DELETE" ? 204 : 200).end();
        });
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const useR2 = () => {
        vi.stubEnv("R2_ACCOUNT_ID", "akun");
        vi.stubEnv("R2_ACCESS_KEY_ID", "kunci");
        vi.stubEnv("R2_SECRET_ACCESS_KEY", "rahasia");
        vi.stubEnv("R2_BUCKET", "buku-uji");
        vi.stubEnv("R2_ENDPOINT", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      };
      try {
        for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"]) vi.stubEnv(k, "");
        expect((await publishWork(workId, { by: "uji" })).ok).toBe(true);
        expect(await getPublication(workId)).toMatchObject({ epub_key: null, version: 1 });
        const epub = await read(workId, "epub");
        const pdf = await read(workId, "pdf");
        expect(epub.subarray(0, 2).toString()).toBe("PK");

        vi.stubEnv("R2_BUCKET", "buku-uji");
        await expect(rebuildPublication(workId, "uji")).rejects.toThrow("belum lengkap");

        useR2();
        expect((await rebuildPublication(workId, "uji")).ok).toBe(true);
        const pub = (await getPublication(workId))!;
        expect(pub).toMatchObject({ version: 2, epub_bytes: epub.length, pdf_bytes: pdf.length });
        expect(await one(`select epub, pdf from publications where work_id = $1`, [workId])).toEqual({ epub: null, pdf: null });
        expect((await read(workId, "epub")).equals(epub)).toBe(true);
        expect((await read(workId, "pdf")).equals(pdf)).toBe(true);
        expect(bucket.size).toBe(2);

        broken = "PUT"; // the EPUB uploads, the PDF fails
        await expect(rebuildPublication(workId, "uji")).rejects.toThrow("R2 membalas HTTP 403");
        expect((await getPublication(workId))!.epub_key).toBe(pub.epub_key);
        expect(bucket.size).toBe(2);

        broken = "";
        expect((await rebuildPublication(workId, "uji")).ok).toBe(true);
        expect((await getPublication(workId))!.epub_key).not.toBe(pub.epub_key);
        expect(bucket.size).toBe(2); // the previous edition was cleaned up

        expect(await unpublishWork(workId, "uji")).toEqual({ ok: true, filesLeft: [] });
        expect(bucket.size).toBe(0);
        expect(await getPublication(workId)).toBeNull();

        // Built ahead of time: publishing releases exactly those files.
        vi.stubEnv("HEAVY_WORK", "github");
        expect(await publishWork(workId, { by: "uji" })).toMatchObject({ ok: false, error: "building" });
        expect(await q(`select kind, status from jobs where work_id = $1`, [workId])).toEqual([{ kind: "build", status: "queued" }]);
        await buildDraft(workId);
        expect(bucket.size).toBe(2);
        expect(await getPublication(workId)).toBeNull(); // still waiting for an admin
        expect((await publishWork(workId, { by: "uji" })).ok).toBe(true);
        expect((await read(workId, "epub")).equals(epub)).toBe(true);
        expect(bucket.size).toBe(2);
        // A draft from before the latest check is never released.
        await buildDraft(workId);
        await runQaForWork(workId);
        await q(`update audit_samples set status = 'passed' where work_id = $1`, [workId]);
        expect(await publishWork(workId, { by: "uji" })).toMatchObject({ ok: false, error: "building" });
        vi.stubEnv("HEAVY_WORK", "");
        await unpublishWork(workId, "uji");
        bucket.clear();

        expect((await publishWork(workId, { by: "uji" })).ok).toBe(true);
        broken = "DELETE";
        const left = await unpublishWork(workId, "uji");
        expect(left.ok).toBe(true);
        expect(left.filesLeft).toHaveLength(2);
        expect(await getPublication(workId)).toBeNull();
      } finally {
        server.close();
      }
    }, 60_000);
  });

  it("counts shared limits in the database and starts over after the window", async () => {
    const { sharedRateLimit } = await import("../src/lib/ratelimit");
    const key = `uji:${Math.random()}`;
    const tries = await Promise.all(Array.from({ length: 5 }, () => sharedRateLimit(key, 3, 60_000)));
    expect(tries.filter(Boolean)).toHaveLength(3);
    const short = `uji:${Math.random()}`;
    expect(await sharedRateLimit(short, 1, 50)).toBe(true);
    expect(await sharedRateLimit(short, 1, 50)).toBe(false);
    await new Promise((r) => setTimeout(r, 80));
    expect(await sharedRateLimit(short, 1, 50)).toBe(true);
    await q(`delete from rate_limits where key = any($1)`, [[sha256Hex(key), sha256Hex(short)]]);
  });

  it("picks random books only from the ones still available, without repeats", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const ids = [await makeWork(1, "acak1"), await makeWork(1, "acak2"), await makeWork(1, "acak3")];
    await q(`update works set status = 'claimed' where id = $1`, [ids[0]]);
    const two = await listRandomAvailable(2);
    expect(new Set(two.map((w) => w.id)).size).toBe(2);
    const many = await listRandomAvailable(200);
    expect(many.every((w) => w.selectable)).toBe(true);
    expect(many.map((w) => w.id)).not.toContain(ids[0]);
  });

  it("lists books about Indonesia in shelf order and finds them by subject", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    const taken = await one<{ n: number }>(`select count(*)::int as n from editions where gutenberg_id in (11024, 67219)`);
    if (!taken!.n) {
      const [couperus, multatuli] = [await makeWork(1, "stille"), await makeWork(1, "havelaar")];
      await q(`update editions set gutenberg_id = 67219 where work_id = $1`, [couperus]);
      await q(`update editions set gutenberg_id = 11024 where work_id = $1`, [multatuli]);
      await q(`update works set language = 'nl', subjects = array['Java (Indonesia) -- Fiction'] where id = any($1::int[])`, [[couperus, multatuli]]);
    }
    const shelf = await searchCatalogue({ collection: "nusantara" });
    const ids = shelf.items.map((w) => w.gutenbergId);
    expect(ids.indexOf(11024)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(11024)).toBeLessThan(ids.indexOf(67219));
    const found = await searchCatalogue({ q: "indonesia", perPage: 100 });
    expect(found.items.map((w) => w.gutenbergId)).toContain(11024);
    expect((await searchCatalogue({ perPage: 1 })).total).toBeGreaterThanOrEqual(shelf.total);
  });

  it("has row level security on every table", async (ctx) => {
    if (!dbAvailable) return ctx.skip();
    expect(await q(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)).toEqual([]);
  });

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
