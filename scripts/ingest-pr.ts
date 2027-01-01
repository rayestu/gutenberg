/**
 * PR ingest for the GitHub instruction pack (Route B).
 *
 * Scans submissions/<slug>/<chunk_id>.json (+ sibling .source.json) and feeds
 * each chunk through the SAME pipeline as Route A: local validation, then
 * submitChunk(). Idempotent: chunks already accepted with the same text are
 * reported as duplicates. Intended to run after a pack PR is merged (CI or
 * `bun run ingest:pr`).
 *
 *   bun scripts/ingest-pr.ts [--dir submissions] [--dry-run]
 *
 * The claim code is read from each submission file's `claim_code` field (or
 * the GB_PACK_CLAIM_CODE env var as a fallback). Once a claim is completed
 * the code is harmless; admin can revoke leaked claims at any time.
 */
import "./load-env";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { validateChunk } from "../src/lib/validate";
import { submitChunk } from "../src/lib/pipeline";
import { closePool } from "../src/lib/db";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const dirArgIdx = args.indexOf("--dir");
const baseDir = resolve(dirArgIdx >= 0 && args[dirArgIdx + 1] ? args[dirArgIdx + 1] : "submissions");

interface Submission {
  claim_code?: string;
  chunk_id: string;
  paragraphs: Array<{ id: string; text: string }>;
  client_info?: { model?: string; provider?: string; client?: string; version?: string };
}
interface SourceFile {
  chunk_id: string;
  glossary?: Array<{ term: string; rendering: string; kind: string }>;
  source_paragraphs: Array<{ id: string; text: string; heading?: boolean }>;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (entry.endsWith(".json") && !entry.endsWith(".source.json")) out.push(p);
  }
  return out.sort();
}

async function main() {
  const files = walk(baseDir);
  console.log(`Ingest PR: ${files.length} file terjemahan di ${baseDir}${dryRun ? " (dry-run)" : ""}`);
  let accepted = 0;
  let duplicate = 0;
  let failed = 0;
  let skipped = 0;
  const seen = new Set<string>();

  for (const file of files) {
    const rel = file.replace(process.cwd() + "/", "");
    let sub: Submission;
    try {
      sub = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      console.error(`GAGAL ${rel}: JSON tidak valid (${err instanceof Error ? err.message : err})`);
      failed++;
      continue;
    }
    const key = sub.chunk_id;
    if (seen.has(key)) {
      console.error(`GAGAL ${rel}: chunk_id ${key} muncul lebih dari sekali di PR ini.`);
      failed++;
      continue;
    }
    seen.add(key);

    const sourcePath = file.replace(/\.json$/, ".source.json");
    if (!existsSync(sourcePath)) {
      console.error(`GAGAL ${rel}: file sumber ${sourcePath.slice(process.cwd().length + 1)} tidak ada.`);
      failed++;
      continue;
    }
    const source: SourceFile = JSON.parse(readFileSync(sourcePath, "utf8"));
    if (source.chunk_id !== sub.chunk_id) {
      console.error(`GAGAL ${rel}: chunk_id ${sub.chunk_id} tidak cocok dengan sumber ${source.chunk_id}.`);
      failed++;
      continue;
    }
    const validation = validateChunk({
      source: source.source_paragraphs.map((p) => ({ id: p.id, text: p.text, ...(p.heading ? { heading: true } : {}) })),
      translated: sub.paragraphs,
      glossary: source.glossary ?? [],
    });
    if (!validation.ok) {
      console.error(`GAGAL ${rel}: ${validation.errors.length} galat validasi:`);
      for (const e of validation.errors) console.error(`  - [${e.code}] ${e.message}${e.paragraph_id ? ` (${e.paragraph_id})` : ""}`);
      failed++;
      continue;
    }

    const code = sub.claim_code || process.env.GB_PACK_CLAIM_CODE || "";
    if (!code) {
      console.error(`GAGAL ${rel}: claim_code kosong (isi di file atau set GB_PACK_CLAIM_CODE).`);
      failed++;
      continue;
    }
    if (dryRun) {
      console.log(`OK (dry-run) ${sub.chunk_id}: validasi lulus, ${validation.stats.paragraphs} paragraf.`);
      accepted++;
      continue;
    }
    try {
      const res = await submitChunk({
        code,
        chunkId: sub.chunk_id,
        paragraphs: sub.paragraphs,
        clientInfo: sub.client_info ?? {},
      });
      if (res.ok) {
        if ("duplicate" in res && res.duplicate) {
          console.log(`DUPLIKAT ${sub.chunk_id}: teks sama sudah tersimpan (no-op).`);
          duplicate++;
        } else {
          console.log(`DITERIMA ${sub.chunk_id}: ${validation.stats.paragraphs} paragraf, rasio ${Math.round(validation.stats.ratio * 100)}%.`);
          accepted++;
        }
      } else if (res.error === "chunk_already_completed") {
        console.log(`DILEWATI ${sub.chunk_id}: chunk sudah diselesaikan dengan teks lain sebelumnya.`);
        skipped++;
      } else {
        console.error(`GAGAL ${sub.chunk_id}: ${res.message ?? res.error}`);
        failed++;
      }
    } catch (err) {
      console.error(`GAGAL ${sub.chunk_id}: ${err instanceof Error ? err.message : err}`);
      failed++;
    }
  }

  console.log(`\nRingkasan: ${accepted} diterima, ${duplicate} duplikat, ${skipped} dilewati, ${failed} gagal.`);
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error("Ingest PR gagal:", err);
    process.exitCode = 1;
  })
  .finally(() => closePool());
