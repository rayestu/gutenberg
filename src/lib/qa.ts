import { q, one } from "./db";
import { getAssembledBook } from "./bookdata";
import { validateChunk } from "./validate";
import { getGlossary } from "./source";
import { QA_LOCAL_MODEL, DEFAULT_AUDIT_RATE, DEFAULT_AUDIT_RATE_NEW, promptVersion } from "./config";
import { sha256Hex } from "./hash";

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
    sampled_chunks: number;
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

async function callExternalQa(
  book: NonNullable<Awaited<ReturnType<typeof getAssembledBook>>>,
): Promise<QaReport["external"]> {
  const base = process.env.QA_API_BASE?.trim();
  const key = process.env.QA_API_KEY?.trim();
  const model = process.env.QA_MODEL?.trim();
  if (!base || !key || !model) {
    return { used: false, model: null, sampled_chunks: 0, verdict: null, issues: [] };
  }
  // Evenly spaced sample of chunks, bounded prompt size.
  const chunks = book.chunks;
  const pickIdx = new Set<number>();
  const want = Math.min(chunks.length, 4);
  for (let i = 0; i < want; i++) pickIdx.add(Math.floor((i * chunks.length) / want));
  const samples = [...pickIdx].map((ci) => {
    const c = chunks[ci];
    const paras = c.paragraphs.length <= 14 ? c.paragraphs : [...c.paragraphs.slice(0, 7), ...c.paragraphs.slice(-7)];
    return {
      chunk_index: c.index,
      paragraphs: paras.map((p) => ({ id: p.id, source: p.source.slice(0, 1500), translated: p.translated.slice(0, 1800) })),
    };
  });
  const prompt = [
    "You are a senior Indonesian literary editor reviewing a machine translation from English.",
    "For each sampled paragraph compare source and Indonesian translation. Report only real problems: mistranslation, omission, added meaning, wrong names/numbers, untranslated English, broken Indonesian.",
    "Ignore stylistic preferences. Return JSON only with shape: {\"verdict\":\"pass\"|\"fail\",\"issues\":[{\"chunk_index\":number,\"paragraph_id\":\"p0001\",\"severity\":\"critical\"|\"major\"|\"minor\",\"problem\":\"short explanation in Indonesian\"}]}",
    "verdict is fail only if there is at least one critical or major issue.",
    JSON.stringify({ book: book.work.title, author: book.work.author, samples }),
  ].join("\n");
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: "system", content: "You are a meticulous Indonesian literary editor. Output JSON only." },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) {
      return { used: true, model, sampled_chunks: samples.length, verdict: "error", issues: [], error: `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const jsonText = content.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    const start = jsonText.indexOf("{");
    const end = jsonText.lastIndexOf("}");
    const parsed = JSON.parse(start >= 0 && end > start ? jsonText.slice(start, end + 1) : jsonText);
    const issues: QaIssue[] = Array.isArray(parsed.issues)
      ? parsed.issues.map((it: any) => ({
          code: "external_qa",
          severity: it.severity === "critical" || it.severity === "major" ? "major" : "minor",
          message: String(it.problem ?? "").slice(0, 400),
          chunk_index: typeof it.chunk_index === "number" ? it.chunk_index : undefined,
          paragraph_id: typeof it.paragraph_id === "string" ? it.paragraph_id : undefined,
        }))
      : [];
    const verdict = parsed.verdict === "fail" ? "fail" : "pass";
    return { used: true, model, sampled_chunks: samples.length, verdict, issues };
  } catch (err) {
    return {
      used: true,
      model,
      sampled_chunks: samples.length,
      verdict: "error",
      issues: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * QA pass for a completed book: deterministic full-book checks on every
 * chunk plus, when QA_API_BASE/QA_API_KEY/QA_MODEL are configured, an AI
 * editorial review of a bounded sample. The model that actually ran is
 * recorded on qa_runs. Also creates random audit samples for the publish gate.
 */
export async function runQaForWork(workId: number, claimId?: number): Promise<{ status: "passed" | "failed" | "flagged"; model: string; qaRunId: number; report: QaReport }> {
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

  const external = await callExternalQa(book);
  for (const it of external.issues) {
    issues.push({ ...it, code: "external_qa" });
  }
  if (external.used && external.verdict === "error") {
    issues.push({ code: "external_qa_error", severity: "major", message: `QA AI gagal dijalankan: ${external.error ?? "error"}` });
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
  for (const ci of sampled) {
    const chunk = book.chunks.find((c) => c.index === ci);
    if (!chunk) continue;
    await q(`insert into audit_samples(work_id, chunk_id, status, notes) values ($1,$2,'pending',$3)`, [
      workId,
      chunk.chunkId,
      `Sampel audit acak (laju ${Math.round(rate * 100)}%${prior === 0 ? ", kontributor baru" : ""}).`,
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
      threshold_note: process.env.AUDIT_API_BASE
        ? "Audit retranslasi eksternal dikonfigurasi; menunggu verifikasi."
        : "Model audit eksternal belum dikonfigurasi; sampel menunggu tinjauan admin atau override.",
    },
    notes: [
      "QA otomatis, bukan suntingan manusia.",
      external.used ? `QA AI dijalankan dengan ${model}.` : `QA AI eksternal tidak dikonfigurasi; digunakan validator heuristik lokal (${QA_LOCAL_MODEL}).`,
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
