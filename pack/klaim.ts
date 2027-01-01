#!/usr/bin/env bun
/**
 * GitHub instruction pack CLI for Route B contributors.
 *
 *   bun pack/klaim.ts next --code GB-XXXX-XXXX-XXXX [--server URL]
 *   bun pack/klaim.ts validate submissions/<slug>/<chunk_id>.json
 *   bun pack/klaim.ts submit --file submissions/<slug>/<chunk_id>.json [--server URL]
 *   bun pack/klaim.ts progress --code GB-XXXX-XXXX-XXXX [--server URL]
 *
 * It talks to the same MCP server (/api/mcp) as Route A and uses the same
 * validator (/src/lib/validate.ts) locally, so errors are identical.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { normalizeClaimCode, sha256Hex } from "../src/lib/hash";
import { validateChunk } from "../src/lib/validate";

const DEFAULT_SERVER = process.env.PACK_SERVER_URL || process.env.APP_URL || "http://localhost:3000";
const ROOT = resolve(import.meta.dir, "..");

type ClientInfo = { model: string; provider: string; client: string; version?: string };

interface SubmissionFile {
  /** Hash of the claim code: says which claim this is without giving the code away. */
  claim_ref?: string;
  /** Only in files made by older versions. Must not be published. */
  claim_code?: string;
  chunk_id: string;
  work: { id: number; slug: string; title: string; author: string };
  client_info: ClientInfo;
  paragraphs: Array<{ id: string; text: string }>;
}

interface SourceFile {
  chunk_id: string;
  work: { id: number; slug: string; title: string; author: string };
  heading: string | null;
  prompt_version: string;
  glossary: Array<{ term: string; rendering: string; kind: string }>;
  source_paragraphs: Array<{ id: string; text: string; heading?: boolean }>;
  instructions?: string;
}

function arg(name: string, fallback = ""): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

let rpcId = 0;
async function callTool(server: string, name: string, args: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${server.replace(/\/+$/, "")}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Server MCP membalas HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  const body: any = await res.json();
  if (body.error) throw new Error(`Kesalahan MCP ${body.error.code}: ${body.error.message}`);
  const result = body.result;
  const text = result?.content?.find((c: any) => c.type === "text")?.text ?? "";
  let payload: any;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = result?.structuredContent ?? { raw: text };
  }
  return { isError: Boolean(result?.isError), payload };
}

function slugForWork(work: { slug?: string; id: number }): string {
  return work.slug || `work-${work.id}`;
}

function submissionPaths(workSlug: string, chunkId: string) {
  const dir = join(ROOT, "submissions", workSlug);
  return { dir, file: join(dir, `${chunkId}.json`), source: join(dir, `${chunkId}.source.json`) };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** Claim codes stay in this git-ignored file so pull requests never expose them. */
function codeFile(dir: string): string {
  return join(dir, ".klaim");
}

function validateFile(file: string): { ok: boolean; submission: SubmissionFile; source: SourceFile } {
  const abs = resolve(file);
  const submission = readJson<SubmissionFile>(abs);
  const sourcePath = abs.replace(/\.json$/, ".source.json");
  if (!existsSync(sourcePath)) {
    throw new Error(`File sumber ${sourcePath} tidak ditemukan. Jalankan "bun pack/klaim.ts next --code <kode>" dulu di folder ini.`);
  }
  const source = readJson<SourceFile>(sourcePath);
  if (submission.chunk_id !== source.chunk_id) {
    throw new Error(`chunk_id tidak cocok: file ${submission.chunk_id}, sumber ${source.chunk_id}.`);
  }
  if (submission.claim_code) {
    const msg = "File ini memuat claim_code (rahasia). Hapus claim_code sebelum membuka pull request.";
    if (flag("pr")) throw new Error(msg);
    console.log(`  peringatan: ${msg}`);
  }
  if (flag("pr") && !/^[0-9a-f]{64}$/.test(submission.claim_ref ?? "")) {
    throw new Error("claim_ref tidak ada atau tidak valid. Jalankan `next` dengan versi paket terbaru.");
  }
  const result = validateChunk({
    source: source.source_paragraphs.map((p) => ({ id: p.id, text: p.text, ...(p.heading ? { heading: true } : {}) })),
    translated: submission.paragraphs,
    glossary: source.glossary,
  });
  if (result.ok) {
    console.log(`VALID ${submission.chunk_id}: ${result.stats.paragraphs} paragraf, rasio ${Math.round(result.stats.ratio * 100)}%.`);
    for (const w of result.warnings) console.log(`  peringatan [${w.code}] ${w.message}`);
  } else {
    console.log(`TIDAK VALID ${submission.chunk_id}: ${result.errors.length} galat.`);
    for (const e of result.errors) console.log(`  - [${e.code}] ${e.message}${e.paragraph_id ? ` (paragraf ${e.paragraph_id})` : ""}`);
    for (const w of result.warnings) console.log(`  peringatan [${w.code}] ${w.message}`);
  }
  return { ok: result.ok, submission, source };
}

async function cmdNext() {
  const code = arg("code");
  if (!code) throw new Error("Wajib: --code GB-XXXX-XXXX-XXXX");
  const server = arg("server", DEFAULT_SERVER);
  let data = (await callTool(server, "get_next_chunk", { claim_code: code })).payload;
  const started = Date.now();
  while (data.ok && data.status === "preparing") {
    if (Date.now() - started > 30 * 60_000) throw new Error("Teks buku belum siap setelah 30 menit. Jalankan perintah yang sama lagi nanti; batas waktumu belum berjalan.");
    console.log("Menyiapkan buku… biasanya 1-3 menit. Tidak perlu melakukan apa-apa.");
    await new Promise((r) => setTimeout(r, (Number(data.retry_after_seconds) || 15) * 1000));
    data = (await callTool(server, "get_next_chunk", { claim_code: code })).payload;
  }
  if (!data.ok) throw new Error(`get_next_chunk gagal: ${data.message ?? JSON.stringify(data)}`);
  if (data.status === "done") {
    console.log("Semua chunk dalam klaim ini sudah selesai diterjemahkan. Jalankan: bun pack/klaim.ts progress --code " + code);
    return;
  }
  const work = { id: data.work.id, slug: data.work.slug, title: data.work.title, author: data.work.author };
  const paths = submissionPaths(slugForWork(work), data.chunk_id);
  mkdirSync(paths.dir, { recursive: true });
  const source: SourceFile = {
    chunk_id: data.chunk_id,
    work,
    heading: data.heading ?? null,
    prompt_version: data.prompt_version,
    glossary: data.glossary ?? [],
    source_paragraphs: data.paragraphs.map((p: any) => ({ id: p.id, text: p.text, ...(p.heading ? { heading: true } : {}) })),
    instructions: data.instructions,
  };
  writeFileSync(codeFile(paths.dir), normalizeClaimCode(code) + "\n", { mode: 0o600 });
  writeFileSync(paths.source, JSON.stringify(source, null, 2) + "\n");
  const template: SubmissionFile = {
    claim_ref: sha256Hex(normalizeClaimCode(code)),
    chunk_id: data.chunk_id,
    work,
    client_info: {
      model: process.env.PACK_MODEL || "GANTI_DENGAN_NAMA_MODEL_YANG_KAMU_PAKAI",
      provider: process.env.PACK_PROVIDER || "GANTI_DENGAN_PENYEDIA",
      client: process.env.PACK_CLIENT || "pack/klaim.ts",
      version: "1.0.0",
    },
    paragraphs: data.paragraphs.map((p: any) => ({ id: p.id, text: "" })),
  };
  if (existsSync(paths.file)) {
    console.log(`File terjemahan sudah ada, tidak ditimpa: ${paths.file}`);
  } else {
    writeFileSync(paths.file, JSON.stringify(template, null, 2) + "\n");
  }
  console.log(`Chunk ${data.chunk_id} — ${data.work.title} (${data.work.author})`);
  console.log(`  ${data.paragraphs.length} paragraf, ± ${data.token_estimate} token, ${data.progress?.done ?? 0}/${data.progress?.total ?? "?"} selesai`);
  console.log(`  Sumber : ${paths.source}`);
  console.log(`  Isi    : ${paths.file}`);
  console.log("");
  console.log("Langkah berikutnya:");
  console.log(`  1. Terjemahkan semua paragraf di ${paths.file} (id & urutan sama, jangan ubah source json).`);
  console.log("  2. Isi client_info dengan model & penyedia yang benar-benar kamu pakai.");
  console.log("  3. Validasi lokal: bun pack/klaim.ts validate " + paths.file.replace(ROOT + "/", ""));
  console.log("  4. Kirim:          bun pack/klaim.ts submit  --file " + paths.file.replace(ROOT + "/", ""));
  console.log("     atau buka pull request berisi file .json + .source.json; setelah digabung, ingest menjalankan validasi & submit yang sama.");
  if (source.glossary.length) {
    console.log("");
    console.log("Glosarium wajib (pakai persis): " + source.glossary.map((g) => `${g.term} → ${g.rendering}`).join("; "));
  }
  console.log("");
  console.log("Aturan: chunk pertama dalam 2 jam sejak klaim; tiap chunk yang diterima memperpanjang batas waktu 12 jam; batas keras 7 hari. Jangan pernah mengubah .source.json.");
}

async function cmdValidate() {
  const file = process.argv[3];
  if (!file) throw new Error("Pakai: bun pack/klaim.ts validate submissions/<slug>/<chunk_id>.json");
  const { ok } = validateFile(file);
  if (!ok) process.exitCode = 1;
}

async function cmdSubmit() {
  const file = arg("file") || process.argv[3];
  if (!file) throw new Error("Pakai: bun pack/klaim.ts submit --file submissions/<slug>/<chunk_id>.json");
  const server = arg("server", DEFAULT_SERVER);
  const { ok, submission } = validateFile(file);
  if (!ok) {
    console.log("Perbaiki semua galat di atas lalu jalankan submit lagi. Tidak ada yang dikirim ke server.");
    process.exitCode = 1;
    return;
  }
  const saved = codeFile(dirname(resolve(file)));
  const code = arg("code") || submission.claim_code || (existsSync(saved) ? readFileSync(saved, "utf8").trim() : "");
  if (!code) throw new Error("Kode klaim tidak ditemukan. Pakai --code GB-XXXX-XXXX-XXXX.");
  const res = await callTool(server, "submit_chunk", {
    claim_code: code,
    chunk_id: submission.chunk_id,
    paragraphs: submission.paragraphs,
    client_info: submission.client_info,
  });
  const data = res.payload;
  if (data.ok) {
    console.log(`DITERIMA ${data.chunk_id} (duplikat=${Boolean(data.duplicate)}, progres ${data.progress?.done ?? "?"}/${data.progress?.total ?? "?"}).`);
    if (data.qa) console.log(data.qa.model ? `QA buku: ${data.qa.status} (${data.qa.model})` : "Buku sedang diperiksa otomatis. Kamu tidak perlu menunggu.");
    console.log(data.next_step ?? "Panggil get_next_chunk untuk chunk berikutnya.");
  } else {
    console.log(`DITOLAK: ${data.message ?? JSON.stringify(data)}`);
    if (Array.isArray(data.errors)) {
      for (const e of data.errors) console.log(`  - [${e.code}] ${e.message}${e.paragraph_id ? ` (paragraf ${e.paragraph_id})` : ""}`);
    }
    process.exitCode = 1;
  }
}

async function cmdProgress() {
  const code = arg("code");
  if (!code) throw new Error("Wajib: --code GB-XXXX-XXXX-XXXX");
  const server = arg("server", DEFAULT_SERVER);
  const res = await callTool(server, "get_progress", { claim_code: code });
  const data = res.payload;
  if (!data.ok) throw new Error(`get_progress gagal: ${data.message ?? JSON.stringify(data)}`);
  console.log(`Klaim ${data.claim.status} — ${data.claim.supporter} (${data.claim.mode})`);
  for (const b of data.books ?? []) {
    console.log(`  ${b.title}: ${b.progress.done}/${b.progress.total} chunk (${b.progress.pct}%) · ${b.status} · lease sisa ± ${b.lease?.lease_remaining_minutes ?? 0} menit (batas keras ± ${b.lease?.hard_cap_remaining_minutes ?? 0} menit)`);
  }
  console.log(data.next_step ?? "");
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === "next") return cmdNext();
  if (cmd === "validate") return cmdValidate();
  if (cmd === "submit") return cmdSubmit();
  if (cmd === "progress") return cmdProgress();
  console.log(`Paket GitHub Buku Klasik Gratis

  bun pack/klaim.ts next --code <KODE> [--server URL]     ambil chunk berikutnya & buat file terjemahan
  bun pack/klaim.ts validate <file.json>                   validasi lokal dengan validator yang sama
  bun pack/klaim.ts submit --file <file.json> [--server]   validasi lalu kirim via MCP
  bun pack/klaim.ts progress --code <KODE> [--server]      lihat progres & sisa lease

Variabel lingkungan: PACK_SERVER_URL (default ${DEFAULT_SERVER}), PACK_MODEL, PACK_PROVIDER, PACK_CLIENT.`);
}

main().catch((err) => {
  console.error("GAGAL:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
