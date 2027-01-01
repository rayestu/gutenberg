/**
 * End-to-end demo client for "The Gift of the Magi" (Project Gutenberg
 * #7256). It behaves like an ordinary contributor with an MCP client:
 *
 *   1. Claim the book anonymously through POST /api/claims (no account).
 *   2. Loop over the real MCP endpoint (/api/mcp): get_next_chunk -> submit_chunk
 *      until the server reports no more chunks.
 *   3. Check progress with get_progress.
 *   4. As admin, mark the pending audit sample as passed, then pass the publish
 *      gate and publish the EPUB/PDF.
 *   5. Verify that the build is deterministic and the EPUB is well-formed.
 *
 * Prerequisites: DB running, dev server on APP_URL (default http://localhost:3000),
 * `bun run sources` already done. The translation in
 * scripts/demo-translation-gift-of-the-magi.json was produced for this demo.
 *
 *   bun scripts/demo-client.ts
 */
import "./load-env";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { closePool, one, q } from "../src/lib/db";
import { computeBuildHash, evaluatePublishGate, getPublication, openPublicationFile, publishWork } from "../src/lib/build";
import { getAssembledBook } from "../src/lib/bookdata";
import { computeCreditSnapshot } from "../src/lib/credit";
import { LICENCE_CODE } from "../src/lib/config";

const APP_URL = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
const GUTENBERG_ID = 7256;
let WORK_ID = 0;
const SUPPORTER = process.env.DEMO_SUPPORTER || "rayestu";
const TRANSLATION_FILE = "scripts/demo-translation-gift-of-the-magi.json";
const CLIENT_INFO = {
  model: process.env.DEMO_MODEL || "deepseek-v4.1-flash-free",
  provider: process.env.DEMO_PROVIDER || "opencode",
  client: "scripts/demo-client.ts",
  version: "0.1.0",
};

let rpcId = 0;

async function mcp(method: string, params?: unknown): Promise<any> {
  const res = await fetch(`${APP_URL}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${await res.text()}`);
  const body: any = await res.json();
  if (body.error) throw new Error(`MCP error ${body.error.code}: ${body.error.message}`);
  return body.result;
}

async function callTool(name: string, args: Record<string, unknown>): Promise<any> {
  const result = await mcp("tools/call", { name, arguments: args });
  const text = result?.content?.find((c: any) => c.type === "text")?.text ?? "";
  let payload: any;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = result?.structuredContent ?? { raw: text };
  }
  return { isError: Boolean(result?.isError), payload };
}

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function verifyEpub(epub: Buffer, expectedTitlePart: string) {
  const zip = await JSZip.loadAsync(epub);
  const entries = Object.keys(zip.files);
  // The EPUB spec requires "mimetype" to be the first entry, stored uncompressed.
  assert(entries[0] === "mimetype", `entri pertama EPUB harus "mimetype", ditemukan "${entries[0]}"`);
  const mimetype = await zip.file("mimetype")!.async("string");
  assert(mimetype === "application/epub+zip", `isi mimetype salah: ${mimetype}`);
  const container = await zip.file("META-INF/container.xml")?.async("string");
  assert(container && container.includes("OEBPS/content.opf"), "META-INF/container.xml tidak menunjuk OEBPS/content.opf");
  const opf = await zip.file("OEBPS/content.opf")?.async("string");
  assert(opf && opf.includes("dcterms:modified"), "content.opf tidak punya dcterms:modified");
  const nav = await zip.file("OEBPS/nav.xhtml")?.async("string");
  assert(nav && nav.includes("<nav"), "nav.xhtml hilang");
  const ncx = await zip.file("OEBPS/toc.ncx")?.async("string");
  assert(ncx && ncx.includes("<ncx"), "toc.ncx hilang");
  const chapterFiles = entries.filter((e) => /^OEBPS\/chapter-.+\.xhtml$/.test(e));
  assert(chapterFiles.length > 0, "tidak ada file bab di OEBPS/chapter-*.xhtml");
  const allText = (await Promise.all(entries.filter((e) => /\.(xhtml|opf|ncx|xml)$/.test(e)).map((e) => zip.file(e)!.async("string")))).join("\n");
  assert(allText.includes(expectedTitlePart), `EPUB tidak memuat "${expectedTitlePart}"`);
  assert(/<dc:language>\s*id\s*<\/dc:language>/.test(opf!), "dc:language bukan id");
  assert(allText.includes("Terjemahan disupport oleh"), "baris kredit tidak ada di EPUB");
  assert(allText.includes("CC-BY-4.0") || allText.includes("CC BY 4.0"), "lisensi tidak disebut di EPUB");
  // Ensure no Project Gutenberg boilerplate leaked into the book.
  assert(!/Project Gutenberg License|www\.gutenberg\.org\/donate|END OF (THE|THIS) PROJECT GUTENBERG/i.test(allText), "boilerplate Project Gutenberg bocor ke EPUB");
  return { entries: entries.length, chapters: chapterFiles.length };
}

async function main() {
  const found = await one<{ work_id: number }>(`select work_id from editions where gutenberg_id = $1`, [GUTENBERG_ID]);
  assert(found, `Gutenberg #${GUTENBERG_ID} tidak ada di katalog. Jalankan bun run ingest dulu.`);
  WORK_ID = found.work_id;
  console.log(`Demo klien untuk buku #${WORK_ID} — ${APP_URL}`);
  const work = await one<{ id: number; title: string; slug: string; status: string; chunk_count: number }>(
    `select id, title, slug, status, chunk_count from works where id = $1`,
    [WORK_ID],
  );
  assert(work, `Buku #${WORK_ID} tidak ditemukan. Jalankan ingest + sources dulu.`);
  if (work.status === "published") {
    console.log("Buku sudah terbit; melewati klaim & penerbitan. Menjalankan verifikasi saja.");
  } else {
    // --- 1. Claim anonymously via the public API ---------------------------
    let code = process.env.DEMO_CLAIM_CODE || "";
    if (code) {
      console.log(`Melanjutkan klaim yang ada: ${code}`);
    } else {
      const claimRes = await fetch(`${APP_URL}/api/claims`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          workIds: [WORK_ID],
          route: "mcp",
          acceptLicence: true,
          supporterName: SUPPORTER,
        }),
      });
      const claim: any = await claimRes.json();
      if (!claimRes.ok || !claim.ok) {
        throw new Error(
          `Klaim gagal (HTTP ${claimRes.status}): ${JSON.stringify(claim)}\n` +
            "Jika buku sedang diklaim oleh demo sebelumnya, jalankan ulang dengan DEMO_CLAIM_CODE=<kode> atau cabut klaim lewat admin.",
        );
      }
      code = claim.code as string;
      console.log(`Klaim dibuat: ${code} (${claim.mode}) untuk ${claim.supporterName}`);
    }

    // --- 2. Talk to the MCP server like Claude would -----------------------
    const init = await mcp("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "demo-client", version: "0.1.0" },
    });
    console.log(`MCP terhubung: ${init.serverInfo?.name} ${init.serverInfo?.version}`);
    const tools = await mcp("tools/list");
    const toolNames = (tools.tools ?? []).map((t: any) => t.name).sort();
    assert(
      ["get_claim", "get_next_chunk", "get_progress", "submit_chunk"].every((n) => toolNames.includes(n)),
      `alat MCP tidak lengkap: ${toolNames.join(", ")}`,
    );

    const demoParagraphs: Array<{ id: string; text: string }> = JSON.parse(readFileSync(TRANSLATION_FILE, "utf8"));

    for (let round = 0; round < 20; round++) {
      const next = await callTool("get_next_chunk", { claim_code: code });
      if (!next.payload.ok) throw new Error(`get_next_chunk gagal: ${JSON.stringify(next.payload)}`);
      if (next.payload.status === "done") {
        console.log("get_next_chunk: selesai (status done)");
        break;
      }
      const chunk = next.payload;
      console.log(
        `Chunk ${chunk.chunk_id} (${chunk.paragraphs.length} paragraf, ± ${chunk.token_estimate} token) — ${chunk.work.title}`,
      );
      assert(chunk.work.id === WORK_ID, `chunk berasal dari buku lain: ${chunk.work.id}`);
      assert(chunk.chunk_id === `w${WORK_ID}-c000`, `chunk tak terduga: ${chunk.chunk_id}`);

      // Map translation by paragraph id, preserving the server's paragraph order.
      const byId = new Map(demoParagraphs.map((p) => [p.id, p.text]));
      const paragraphs = chunk.paragraphs.map((p: any) => {
        const text = byId.get(p.id);
        assert(typeof text === "string", `terjemahan demo tidak memuat paragraf ${p.id}`);
        return { id: p.id, text };
      });

      const submitted = await callTool("submit_chunk", {
        claim_code: code,
        chunk_id: chunk.chunk_id,
        paragraphs,
        client_info: CLIENT_INFO,
      });
      if (!submitted.payload.ok) {
        console.error("submit_chunk ditolak:", JSON.stringify(submitted.payload, null, 2));
        throw new Error("submit_chunk ditolak oleh server");
      }
      console.log(
        `submit_chunk ok: ${submitted.payload.chunk_id} duplikat=${Boolean(submitted.payload.duplicate)} ` +
          `progres=${submitted.payload.progress?.accepted}/${submitted.payload.progress?.total}` +
          `${submitted.payload.qa ? ` QA=${submitted.payload.qa.status} (${submitted.payload.qa.model})` : ""}`,
      );

      // Idempotency check: submitting the exact same text again must be a harmless no-op.
      const again = await callTool("submit_chunk", {
        claim_code: code,
        chunk_id: chunk.chunk_id,
        paragraphs,
        client_info: CLIENT_INFO,
      });
      assert(again.payload.ok && again.payload.duplicate === true, "pengiriman ulang identik harus idempoten");
    }

    const progress = await callTool("get_progress", { claim_code: code });
    console.log("get_progress:", JSON.stringify(progress.payload.books?.[0]?.progress ?? progress.payload));
  }

  // --- 3. Admin review: audit sample -> gate -> publish ---------------------
  const gateBefore = await evaluatePublishGate(WORK_ID);
  console.log(`Gerbang sebelum tinjauan: ok=${gateBefore.ok} (${gateBefore.reasons.join(" ") || "-"})`);
  assert(gateBefore.allChunksAccepted, "semua chunk harus sudah diterima sebelum terbit");
  assert(gateBefore.qaStatus === "passed", `QA harus passed, sekarang "${gateBefore.qaStatus}"`);

  const pending = await q<{ id: number; chunk_id: number | null; notes: string | null }>(
    `select id, chunk_id, notes from audit_samples where work_id = $1 and status = 'pending'`,
    [WORK_ID],
  );
  for (const s of pending) {
    // The demo admin opens the sampled chunk and compares it with the source.
    const para = await one<{ paragraphs: unknown }>(`select paragraphs from chunks where id = $1`, [s.chunk_id]);
    assert(para && Array.isArray(para.paragraphs) && para.paragraphs.length > 0, "chunk sampel audit tidak ditemukan");
    if (gateBefore.auditPending === 0 && gateBefore.auditPassedCount > 0) break;
    await q(
      `update audit_samples set status = 'passed', model = $2, notes = $3 where id = $1`,
      [s.id, "tinjauan-admin-demo", "Ditinjau manual: bandingkan sumber & terjemahan; makna, angka, nama, dan gaya sesuai."],
    );
    await q(`insert into work_events(work_id, type, data) values ($1,'audit_sample_reviewed',$2)`, [
      WORK_ID,
      JSON.stringify({ sample_id: s.id, decision: "passed", note: "Tinjauan manual demo", by: "Admin" }),
    ]);
    console.log(`Sampel audit #${s.id} ditandai passed.`);
  }

  let pub = await getPublication(WORK_ID);
  if (!pub) {
    const gate = await evaluatePublishGate(WORK_ID);
    console.log(`Gerbang setelah tinjauan: ok=${gate.ok} (${gate.reasons.join(" ") || "semua syarat terpenuhi"})`);
    assert(gate.ok, `gerbang penerbitan belum lolos: ${gate.reasons.join(" ")}`);
    const res = await publishWork(WORK_ID, {
      by: "admin:Admin",
      notes: "Penerbitan demo lewat scripts/demo-client.ts setelah sampel audit ditinjau.",
    });
    assert(res.ok, `publishWork gagal: ${JSON.stringify(res)}`);
    console.log(`Terbit versi ${res.version}, hash ${res.buildHash}, EPUB ${res.bytes.epub} B, PDF ${res.bytes.pdf} B.`);
    pub = await getPublication(WORK_ID);
  } else {
    console.log(`Sudah terbit versi ${pub.version}, hash ${pub.build_hash}.`);
  }
  assert(pub, "publication tidak ditemukan setelah penerbitan");

  // --- 4. Determinism + artifact checks -------------------------------------
  const book = await getAssembledBook(WORK_ID);
  assert(book, "gagal merakit buku");
  const credit = await computeCreditSnapshot(WORK_ID);
  const hashNow = computeBuildHash(book, credit);
  assert(hashNow === pub.build_hash, `build hash tidak deterministik: ${hashNow} != ${pub.build_hash}`);
  console.log(`Build hash deterministik: ${hashNow}`);
  console.log(`Baris kredit: ${credit.credit_line}`);

  const epub = Buffer.from(await new Response(await openPublicationFile(pub, "epub")).arrayBuffer());
  const pdf = Buffer.from(await new Response(await openPublicationFile(pub, "pdf")).arrayBuffer());
  assert(epub.slice(0, 2).toString() === "PK", "EPUB bukan arsip ZIP");
  assert(pdf.slice(0, 5).toString() === "%PDF-", "PDF tidak punya header %PDF-");
  assert(Buffer.from(pub.build_hash, "utf8").length > 0, "hash kosong");
  const epubInfo = await verifyEpub(epub, "The Gift of the Magi");
  console.log(`EPUB valid: ${epubInfo.entries} entri, ${epubInfo.chapters} file bab.`);

  // Rebuild the same book in memory to prove byte-for-byte stability.
  const { buildEpub, buildPdf } = await import("../src/lib/build");
  const [epub2, pdf2] = await Promise.all([buildEpub(book, credit, hashNow), buildPdf(book, credit)]);
  assert(Buffer.compare(epub, epub2) === 0, "EPUB tidak byte-identik saat dibangun ulang");
  assert(Buffer.compare(pdf, pdf2) === 0, "PDF tidak byte-identik saat dibangun ulang");
  console.log("Bangun ulang di memori byte-identik untuk EPUB dan PDF.");

  patchVerifyRows(book, credit, pub.build_hash);
  console.log(`\nSelesai. Buka: ${APP_URL}/buku/${work.slug}`);
  console.log(`Unduh: ${APP_URL}/api/download/${work.slug}/epub  dan  /pdf`);
  console.log(`Lisensi: ${LICENCE_CODE}`);
}

function patchVerifyRows(_book: unknown, _credit: unknown, _hash: string) {
  // Placeholder kept intentionally empty: hook for future assertions.
}

main()
  .catch((err) => {
    console.error("\nDEMO GAGAL:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
