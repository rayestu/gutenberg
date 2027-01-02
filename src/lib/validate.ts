import type { GlossaryEntry, Paragraph } from "./text";
import { languageScores } from "./text";
import { normalizeParagraphs, type Paragraph as P } from "./hash";
import { VALIDATOR_CODES } from "./prompt";

export interface ValidationIssue {
  code: string;
  message: string;
  paragraph_id?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  stats: {
    paragraphs: number;
    source_chars: number;
    translated_chars: number;
    ratio: number;
    id_hits: number;
    en_hits: number;
    words: number;
  };
}

const META_RE =
  /\b(?:I cannot translate|I can't translate|I'm sorry, but I (?:cannot|can't)|I am sorry, but I (?:cannot|can't)|As an AI(?: language model)?|Here is the (?:Indonesian )?translation|Here's the (?:Indonesian )?translation|Sure, here(?:'s| is) the translation|Maaf, saya tidak (?:bisa|dapat) menerjemahkan|Sebagai (?:sebuah )?(?:model )?(?:AI|kecerdasan buatan|asisten AI)|Berikut (?:adalah )?terjemahannya?|Ini adalah terjemahan)\b/i;

const TERMINAL_RE = /[.!?…"'”’»)\]]\s*$/;
const SOURCE_TERMINAL_RE = /[.!?…"'”’»)\]]\s*$/;

const NAME_STOP = new Set(
  `the a an and or but if then than that this these those when while with without into onto from upon about after again against all also any are at be because been before being both by can could did do does for had has have having he her here him his how i if in is it its me more most my no nor not now of off on once only other our out over own same she should so some such their them there they through to too under until up very was we were what when where which who whom why will with would you your chapter chapters part parts book books volume act scene section mr mrs ms miss sir lady lord dr st god lord heaven earth english french german latin greek roman rome london paris yes no well oh ah one two three four five six seven eight nine ten first second third`.split(
    /\s+/,
  ),
);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTerm(haystack: string, needle: string): boolean {
  if (!needle.trim()) return false;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(needle)}(?![\\p{L}\\p{N}])`, "iu");
  return re.test(haystack);
}

function digitRuns(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

function pushIssue(list: ValidationIssue[], code: string, message?: string, paragraphId?: string) {
  const base = VALIDATOR_CODES[code] ?? code;
  const msg = message ? `${base} ${message}` : base;
  list.push(paragraphId ? { code, message: msg, paragraph_id: paragraphId } : { code, message: msg });
}

export function validateChunk(input: {
  source: Paragraph[];
  translated: unknown;
  glossary?: GlossaryEntry[];
}): ValidationResult {
  const { source } = input;
  const glossary = input.glossary ?? [];
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  let translatedInput: unknown = input.translated;
  if (typeof translatedInput === "string") {
    try {
      translatedInput = JSON.parse(translatedInput);
    } catch {
      translatedInput = null;
    }
  }

  const sourceChars = source.reduce((n, p) => n + p.text.length, 0);

  if (!Array.isArray(translatedInput)) {
    pushIssue(errors, "invalid_format", "paragraphs harus berupa array [{id, text}].");
    return {
      ok: false,
      errors,
      warnings,
      stats: { paragraphs: source.length, source_chars: sourceChars, translated_chars: 0, ratio: 0, id_hits: 0, en_hits: 0, words: 0 },
    };
  }

  const raw = translatedInput as Array<{ id?: unknown; text?: unknown }>;
  const shapeOk = raw.every((p) => p && typeof p === "object" && typeof p.id === "string" && typeof p.text === "string");
  if (!shapeOk) {
    pushIssue(errors, "invalid_format", "Setiap paragraf harus punya id (string) dan text (string).");
    return {
      ok: false,
      errors,
      warnings,
      stats: { paragraphs: source.length, source_chars: sourceChars, translated_chars: 0, ratio: 0, id_hits: 0, en_hits: 0, words: 0 },
    };
  }

  const translated: P[] = normalizeParagraphs(raw.map((p) => ({ id: p.id as string, text: p.text as string })));
  const sourceIds = source.map((p) => p.id);
  const translatedIds = translated.map((p) => p.id);

  // --- Structure: ids, order, duplicates, missing, extra -------------------
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of translatedIds) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  for (const id of dupes) pushIssue(errors, "duplicate_paragraph", `Id "${id}" muncul lebih dari sekali.`, id);

  const sourceSet = new Set(sourceIds);
  const missing = sourceIds.filter((id) => !seen.has(id));
  for (const id of missing) pushIssue(errors, "missing_paragraph", `Paragraf "${id}" hilang.`, id);
  const extra = translatedIds.filter((id) => !sourceSet.has(id));
  for (const id of extra) pushIssue(errors, "extra_paragraph", `Paragraf "${id}" tidak ada di sumber.`, id);

  const commonSrc = sourceIds.filter((id) => seen.has(id));
  const commonOut = translatedIds.filter((id) => sourceSet.has(id));
  let orderOk = commonSrc.length === commonOut.length;
  if (orderOk) {
    for (let i = 0; i < commonSrc.length; i++) {
      if (commonSrc[i] !== commonOut[i]) {
        orderOk = false;
        pushIssue(errors, "out_of_order", `Urutan salah: seharusnya "${commonSrc[i]}", ditemukan "${commonOut[i]}".`, commonOut[i]);
        break;
      }
    }
  }
  // If paragraphs are missing, ordering cannot be trusted; skip order check noise.

  // If structure is broken badly, further checks are unreliable but still useful on matched ids.
  const byId = new Map(translated.map((p) => [p.id, p]));
  const matched: Array<{ src: Paragraph; out: P }> = [];
  for (const s of source) {
    const o = byId.get(s.id);
    if (o) matched.push({ src: s, out: o });
  }

  const translatedText = matched.map((m) => m.out.text).join("\n\n");
  const translatedChars = matched.reduce((n, m) => n + m.out.text.length, 0);
  const ratio = sourceChars > 0 ? translatedChars / sourceChars : 0;

  // --- Empty paragraphs ------------------------------------------------------
  for (const m of matched) {
    if (!m.out.text.trim()) pushIssue(errors, "empty_paragraph", `Paragraf "${m.out.id}" kosong.`, m.out.id);
  }

  // --- Refusals / meta / markdown fences ------------------------------------
  const firstOut = matched[0]?.out;
  const firstText = firstOut?.text ?? "";
  if (firstText.startsWith("```") || translatedText.includes("```")) {
    pushIssue(errors, "refusal_or_meta", "Teks berisi pagar kode markdown (```).");
  }
  if (META_RE.test(firstText) || (firstOut && /^\s*(?:catatan|note|terjemahan)\s*:/i.test(firstText))) {
    pushIssue(errors, "refusal_or_meta", `Paragraf pertama: "${firstText.slice(0, 80)}…"`, firstOut?.id);
  } else {
    for (const m of matched) {
      if (META_RE.test(m.out.text)) {
        pushIssue(errors, "refusal_or_meta", `Paragraf "${m.out.id}" berisi kalimat penolakan atau catatan model.`, m.out.id);
        break;
      }
    }
  }

  // --- Length ratio ---------------------------------------------------------
  for (const m of matched) {
    if (!m.out.text.trim()) continue;
    const r = m.out.text.length / Math.max(1, m.src.text.length);
    if (m.src.text.length >= 40) {
      if (r < 0.3 || r > 3.5) {
        if (r < 0.55 || r > 2.4) {
          pushIssue(
            errors,
            "paragraph_length",
            `Paragraf "${m.out.id}" panjangnya ${Math.round(r * 100)}% dari sumber (batas wajar 55%–240%).`,
            m.out.id,
          );
        }
      } else if (r < 0.55 || r > 2.4) {
        pushIssue(warnings, "paragraph_length", `Paragraf "${m.out.id}" panjangnya ${Math.round(r * 100)}% dari sumber.`, m.out.id);
      }
    } else if (r < 0.1 || r > 6) {
      pushIssue(warnings, "paragraph_length", `Paragraf pendek "${m.out.id}" panjangnya ${Math.round(r * 100)}% dari sumber.`, m.out.id);
    }
    if (m.out.text.includes("\n\n")) {
      pushIssue(warnings, "merged_paragraphs", `Paragraf "${m.out.id}" tampak berisi lebih dari satu paragraf.`, m.out.id);
    }
  }
  if (sourceChars >= 200 && (ratio < 0.6 || ratio > 2.0)) {
    pushIssue(errors, "length_ratio", `Rasio panjang total ${Math.round(ratio * 100)}% (batas 60%–200%).`);
  }

  // --- Numbers / dates ------------------------------------------------------
  const outDigits = digitRuns(translatedText);
  const outDigitSet = new Set(outDigits);
  const srcDigitSet = new Set<string>();
  const reportedMissing = new Set<string>();
  for (const m of matched) {
    const digits = digitRuns(m.src.text);
    for (const d of digits) {
      srcDigitSet.add(d);
      if (!outDigitSet.has(d) && !reportedMissing.has(d)) {
        reportedMissing.add(d);
        pushIssue(errors, "number_mismatch", `Angka "${d}" ada di sumber tetapi tidak ada di terjemahan.`, m.out.id);
      }
    }
  }
  const reportedExtra = new Set<string>();
  for (const m of matched) {
    for (const d of digitRuns(m.out.text)) {
      if (!srcDigitSet.has(d) && !reportedExtra.has(d)) {
        reportedExtra.add(d);
        pushIssue(warnings, "extra_number", `Angka "${d}" ada di terjemahan tetapi tidak ada di sumber.`, m.out.id);
      }
    }
  }

  // --- Glossary -------------------------------------------------------------
  const sourceFull = matched.map((m) => m.src.text).join("\n");
  for (const entry of glossary) {
    if (!containsTerm(sourceFull, entry.term)) continue;
    if (!containsTerm(translatedText, entry.rendering)) {
      pushIssue(
        errors,
        "glossary_mismatch",
        `Istilah "${entry.term}" wajib memakai padanan "${entry.rendering}".`,
      );
    }
  }

  // --- Name spellings (warning) ---------------------------------------------
  const glossaryTerms = new Set(glossary.map((g) => g.term.toLowerCase()));
  const glossaryRenderings = new Set(glossary.map((g) => g.rendering.toLowerCase()));
  const nameCounts = new Map<string, string>(); // name -> first paragraph id
  for (const m of matched) {
    if (m.src.heading) continue;
    const re = /(^|[.!?…]["'”’)\]]?\s+|\s)([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ’'-]{2,})/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(m.src.text))) {
      const word = mm[2];
      if (NAME_STOP.has(word.toLowerCase())) continue;
      if (glossaryTerms.has(word.toLowerCase()) || glossaryRenderings.has(word.toLowerCase())) continue;
      if (!nameCounts.has(word)) nameCounts.set(word, m.out.id);
    }
  }
  for (const [name, pid] of nameCounts) {
    if (name.length > 25) continue;
    const outForPid = byId.get(pid)?.text ?? "";
    const full = translatedText;
    if (!full.includes(name)) {
      pushIssue(warnings, "name_spelling", `Nama "${name}" tidak muncul dengan ejaan yang sama.`, pid);
    }
    void outForPid;
  }

  // --- Language detection ---------------------------------------------------
  const scores = languageScores(translatedText);
  if (scores.words >= 12) {
    const total = scores.idHits + scores.enHits;
    const enShare = total > 0 ? scores.enHits / total : 0;
    if (scores.idHits < 2 || enShare > 0.4) {
      pushIssue(
        errors,
        "not_indonesian",
        `Terdeteksi ${scores.idHits} kata fungsi Indonesia dan ${scores.enHits} kata fungsi bahasa sumber dari ${scores.words} kata. Pastikan seluruh teks diterjemahkan ke Bahasa Indonesia.`,
      );
    }
  } else if (scores.enHits > scores.idHits && scores.enHits >= 2) {
    pushIssue(warnings, "not_indonesian", "Teks sangat pendek dan terlihat masih berbahasa sumber.");
  }

  // --- Truncation -----------------------------------------------------------
  const last = matched[matched.length - 1];
  if (last && SOURCE_TERMINAL_RE.test(last.src.text) && last.out.text.trim() && !TERMINAL_RE.test(last.out.text.trim())) {
    pushIssue(warnings, "possible_truncation", `Paragraf terakhir "${last.out.id}" tidak diakhiri tanda baca penutup.`, last.out.id);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      paragraphs: matched.length,
      source_chars: sourceChars,
      translated_chars: translatedChars,
      ratio: Number(ratio.toFixed(3)),
      id_hits: scores.idHits,
      en_hits: scores.enHits,
      words: scores.words,
    },
  };
}
