import { q, one } from "./db";
import { getAssembledBook } from "./bookdata";
import { validateChunk } from "./validate";
import { getGlossary } from "./source";
import { QA_LOCAL_MODEL, DEFAULT_AUDIT_RATE, DEFAULT_AUDIT_RATE_NEW, promptVersion } from "./config";
import { sha256Hex } from "./hash";
import { auditEndpoint, divergence, editorEndpoint, retranslate, reviewWholeBook } from "./ai-review";

export interface QaIssue {
  code: string;
  severity: "critical" | "major" | "minor" | "info";
  message: string;
  chunk_index?: number;
  paragraph_id?: string;
}

export interface QaReport {
  generated_at: string;
  chapters: number;
  chunks: number;
  paragraphs: number;
  source_chars: number;
  translated_chars: number;
  ratio: number;
  heuristic_issues: QaIssue[];
  external: {
    used: boolean;
    model: string | null;
    reviewed_chunks: number;
    verdict: string | null;
    issues: QaIssue[];
    error?: string;
  };
  audit: {
    rate: number;
    sampled_chunks: number[];
    threshold_note: string;
  };
  notes: string[];
}

/**
 * QA pass for a completed book: deterministic full-book checks on every
 * chunk plus, when QA_API_BASE/QA_API_KEY/QA_MODEL are configured, an AI
 * review of every paragraph. The model that actually ran is recorded on
 * qa_runs. Also creates random audit samples for the publish gate.
 *
 * Reading a whole novel takes minutes, so a contributor's last submission uses
 * `deferExternal`: that run stays "flagged" (the gate stays shut) until the
 * full run finishes. See /api/mcp and `bun run qa`.
 */
export async function runQaForWork(workId: number, claimId?: number, opts: { deferExternal?: boolean } = {}): Promise<{ status: "passed" | "failed" | "flagged"; model: string; qaRunId: number; report: QaReport }> {
  const book = await getAssembledBook(workId);
  if (!book) throw new Error(`Work ${workId} not found`);
  const glossary = await getGlossary(workId);
  const issues: QaIssue[] = [];

  if (book.missingChunks.length) {
    issues.push({
      code: "missing_chunks",
      severity: "critical",
      message: `Chunk belum diterjemahkan: ${book.missingChunks.join(", ")}`,
    });
  }

  const sourceChars = book.chunks.reduce((n, c) => n + c.paragraphs.reduce((m, p) => m + p.source.length, 0), 0);
  const translatedChars = book.chunks.reduce((n, c) => n + c.paragraphs.reduce((m, p) => m + p.translated.length, 0), 0);
  const paragraphs = book.chunks.reduce((n, c) => n + c.paragraphs.length, 0);

  // Re-validate every accepted chunk independently of submission-time checks.
  let prevHash: string | null = null;
  let prevIndex = -1;
  for (const c of book.chunks) {
    const src = c.paragraphs.map((p) => ({ id: p.id, text: p.source }));
    const tr = c.paragraphs.map((p) => ({ id: p.id, text: p.translated }));
    const v = validateChunk({ source: src, translated: tr, glossary });
    for (const e of v.errors) {
      issues.push({
        code: `chunk_${e.code}`,
        severity: "major",
        message: e.message,
        chunk_index: c.index,
        paragraph_id: e.paragraph_id,
      });
    }
    const hash = sha256Hex(JSON.stringify(tr.map((p) => p.text)));
    if (hash === prevHash) {
      issues.push({
        code: "duplicate_chunk_translation",
        severity: "critical",
        chunk_index: c.index,
        message: `Terjemahan chunk ${c.index} identik dengan chunk ${prevIndex} — kemungkinan teks disalin.`,
      });
    }
    prevHash = hash;
    prevIndex = c.index;
  }
  if (sourceChars > 0) {
    const ratio = translatedChars / sourceChars;
    if (ratio < 0.6 || ratio > 2.0) {
      issues.push({ code: "global_ratio", severity: "major", message: `Rasio panjang total ${Math.round(ratio * 100)}%.` });
    }
  }

  const editor = editorEndpoint();
  const external: QaReport["external"] = { used: false, model: null, reviewed_chunks: 0, verdict: null, issues: [] };
  if (editor && opts.deferExternal) {
    issues.push({ code: "external_qa_pending", severity: "minor", message: "QA AI untuk seluruh buku belum selesai dijalankan." });
  } else if (editor) {
    try {
      external.issues = (await reviewWholeBook(book, editor)).map((it) => ({ ...it, code: "external_qa" }));
      external.used = true;
      external.model = editor.model;
      external.reviewed_chunks = book.chunks.length;
      external.verdict = external.issues.some((i) => i.severity !== "minor") ? "fail" : "pass";
      issues.push(...external.issues);
    } catch (err) {
      external.verdict = "error";
      external.error = err instanceof Error ? err.message : String(err);
      issues.push({ code: "external_qa_error", severity: "major", message: `QA AI gagal dijalankan: ${external.error}` });
    }
  }

  const hasCritical = issues.some((i) => i.severity === "critical");
  const hasMajor = issues.some((i) => i.severity === "major");
  const hasMinor = issues.some((i) => i.severity === "minor");
  let status: "passed" | "failed" | "flagged";
  if (hasCritical || hasMajor || external.verdict === "fail") status = "failed";
  else if (hasMinor) status = "flagged";
  else status = "passed";

  const model = external.used && external.model ? external.model : QA_LOCAL_MODEL;

  // Audit sampling for the publish gate.
  const finisher = await one<{ user_id: number }>(
    `select cb.claim_id, c.user_id from claim_books cb join claims c on c.id = cb.claim_id
      where cb.work_id = $1 and cb.status = 'completed' order by cb.completed_at desc nulls last limit 1`,
    [workId],
  );
  const uid = finisher?.user_id ?? null;
  let prior = 0;
  if (uid) {
    const r = await one<{ n: number }>(`select count(*)::int as n from claim_books cb join claims c on c.id = cb.claim_id where c.user_id = $1 and cb.status = 'completed' and cb.work_id <> $2`, [uid, workId]);
    prior = r?.n ?? 0;
  }
  const rate = prior === 0 ? DEFAULT_AUDIT_RATE_NEW : DEFAULT_AUDIT_RATE;
  const total = book.chunks.length;
  const n = Math.max(1, Math.ceil(total * rate));
  const idxs = book.chunks.map((c) => c.index);
  for (let i = idxs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
  }
  const sampled = idxs.slice(0, Math.min(n, idxs.length)).sort((a, b) => a - b);
  await q(`delete from audit_samples where work_id = $1 and status = 'pending'`, [workId]);
  const auditor = opts.deferExternal ? null : auditEndpoint();
  const limitRaw = process.env.AUDIT_MAX_DIVERGENCE?.trim();
  const limit = limitRaw ? Number(limitRaw) : NaN;
  for (const ci of sampled) {
    const chunk = book.chunks.find((c) => c.index === ci);
    if (!chunk) continue;
    let note = `Sampel audit acak (laju ${Math.round(rate * 100)}%${prior === 0 ? ", kontributor baru" : ""}).`;
    let dist: number | null = null;
    let sampleStatus: "pending" | "passed" = "pending";
    if (auditor) {
      try {
        const again = await retranslate(chunk.paragraphs, auditor);
        dist = divergence(again.join("\n"), chunk.paragraphs.map((p) => p.translated).join("\n"));
        note += ` Diterjemahkan ulang; selisih ${Math.round(dist * 100)}%.`;
        if (Number.isFinite(limit) && dist <= limit) {
          sampleStatus = "passed";
          note += ` Lulus otomatis (batas ${Math.round(limit * 100)}%).`;
        }
      } catch (err) {
        note += ` Terjemahan ulang gagal: ${err instanceof Error ? err.message : String(err)}.`;
      }
    }
    await q(`insert into audit_samples(work_id, chunk_id, status, model, divergence, notes) values ($1,$2,$3,$4,$5,$6)`, [
      workId,
      chunk.chunkId,
      sampleStatus,
      dist === null ? null : auditor!.model,
      dist,
      note,
    ]);
  }

  const report: QaReport = {
    generated_at: new Date().toISOString(),
    chapters: book.chunks.length,
    chunks: total,
    paragraphs,
    source_chars: sourceChars,
    translated_chars: translatedChars,
    ratio: sourceChars > 0 ? Number((translatedChars / sourceChars).toFixed(3)) : 0,
    heuristic_issues: issues.filter((i) => i.code !== "external_qa"),
    external,
    audit: {
      rate,
      sampled_chunks: sampled,
      threshold_note: !auditor
        ? "Model audit tidak dijalankan; semua sampel menunggu tinjauan admin."
        : Number.isFinite(limit)
          ? `Sampel dengan selisih sampai ${Math.round(limit * 100)}% lulus otomatis; sisanya menunggu tinjauan admin.`
          : "Sampel diterjemahkan ulang; admin memutuskan setiap sampel.",
    },
    notes: [
      "QA otomatis, bukan suntingan manusia.",
      external.used
        ? `QA AI membaca seluruh buku dengan ${model}.`
        : editor
          ? "QA AI belum berhasil dijalankan untuk buku ini."
          : `QA AI tidak dikonfigurasi; hanya pemeriksaan aturan lokal (${QA_LOCAL_MODEL}).`,
    ],
  };

  const inserted = await one<{ id: number }>(
    `insert into qa_runs(work_id, model, prompt_version, status, report) values ($1,$2,$3,$4,$5) returning id`,
    [workId, model, promptVersion(), status, JSON.stringify(report)],
  );

  await q(`insert into work_events(work_id, claim_id, type, data) values ($1,$2,'qa_completed',$3)`, [
    workId,
    claimId ?? null,
    JSON.stringify({ status, model, issues: issues.length }),
  ]);

  return { status, model, qaRunId: inserted!.id, report };
}
