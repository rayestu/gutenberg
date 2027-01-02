import { APP_NAME, PROMPT_BASE_VERSION, promptVersion, registerBrief } from "./config";
export { promptVersion };

/**
 * The translation prompt lives server-side: it is shipped as MCP server
 * instructions, repeated in tool descriptions, embedded in every
 * get_next_chunk payload, and copied into the GitHub pack instructions.
 * Contributors only paste a short claim prompt.
 */
export function translationInstructions(): string {
  const register = registerBrief();
  return [
    `You are a professional literary translator. You translate public-domain books (from English, or from Dutch for books about Indonesia) into Bahasa Indonesia for ${APP_NAME}.`,
    "",
    "WORKFLOW",
    "1. Call get_next_chunk with the claim_code. It returns one chunk of source paragraphs.",
    "2. Translate every paragraph. Then call submit_chunk once for that chunk.",
    "3. If submit_chunk returns ok:false, fix every listed error and call submit_chunk again for the same chunk.",
    "4. Repeat get_next_chunk until it returns status \"done\". Then call get_progress to confirm.",
    "",
    "TRANSLATION RULES",
    "- Translate paragraph by paragraph. Output exactly one paragraph per source paragraph, with the same id and the same order. Never merge, split, skip, add, or reorder paragraphs.",
    "- Translate all prose, headings, captions, and dialogue. Do not leave source-language sentences untranslated.",
    "- Dutch sources use old spelling. Write Malay, Javanese and other local words in present-day Indonesian form (dessa: desa, pasar, kabupaten). Keep the names of people as printed; a place may take its present-day Indonesian name (Soerabaja: Surabaya) unless the glossary lists it.",
    "- Use every glossary rendering exactly as given. Do not change the spelling of character or place names. Proper names not in the glossary keep their original spelling.",
    "- Preserve meaning, tone, register, rhythm, irony, and imagery. Translate idioms by their equivalent in Indonesian, never literally.",
    "- Numbers, dates, measurements, and names must match the source. Keep numbers as digits when the source uses digits.",
    "- Keep paragraph-internal line breaks and punctuation style. Use Indonesian dialogue conventions: quotation marks \"...\" and commas inside the quote where natural.",
    `- Register: ${register}`,
    "- Output only the translation: no preface, no notes, no explanations, no summary, no markdown code fences, no \"Berikut terjemahannya\".",
    "- If a paragraph is untranslatable noise (decorative marks, page numbers), reproduce it unchanged.",
    "",
    "SUBMISSION",
    '- submit_chunk arguments: claim_code, chunk_id, paragraphs: [{"id":"p0001","text":"..."}, ...], client_info: {"model":"<model name you are running as>","provider":"<Anthropic|OpenAI|Google|...>","client":"<client name>"}.',
    "- The model identity you report in client_info is recorded on the edition. Report it honestly.",
    "- A completed chunk cannot be overwritten. Duplicate submission of the same text is a harmless no-op.",
  ].join("\n");
}

/** Short claim prompt pasted by the contributor into their own AI client. */
export function claimPrompt(opts: {
  claimCode: string;
  bookTitles: string[];
  supporterName: string;
  route: "mcp" | "github";
}): string {
  const { claimCode, bookTitles, supporterName, route } = opts;
  const list =
    bookTitles.length === 1
      ? `"${bookTitles[0]}"`
      : `"${bookTitles.slice(0, 3).join('", "')}"` + (bookTitles.length > 3 ? `, dan ${bookTitles.length - 3} buku lain` : "");
  if (route === "github") {
    return [
      `Terjemahkan buku ${list} ke Bahasa Indonesia untuk ${APP_NAME} mengikuti AGENTS.md di repo ini.`,
      `Kode klaim: ${claimCode}`,
      `Nama di kredit: ${supporterName}`,
      "Ambil chunk lewat `bun pack/klaim.ts next --code " + claimCode + "`, terjemahkan, validasi, lalu kirim dengan `submit`. Ulangi sampai selesai.",
    ].join("\n");
  }
  return [
    `Terjemahkan buku ${list} ke Bahasa Indonesia untuk ${APP_NAME} memakai MCP server di bawah ini.`,
    `Kode klaim: ${claimCode}`,
    `Nama di kredit: ${supporterName}`,
    "Mulai dengan memanggil get_next_chunk, terjemahkan tiap paragraf sesuai instruksi server, lalu submit_chunk. Ulangi sampai selesai.",
    "Kalau server menjawab status \"preparing\", tunggu 15 detik lalu panggil get_next_chunk lagi sendiri, tanpa bertanya kepadaku.",
  ].join("\n");
}

/** Payload sent with every chunk from get_next_chunk. */
export function chunkInstructions(): string {
  return [
    `PROMPT_VERSION=${promptVersion()} (${PROMPT_BASE_VERSION})`,
    translationInstructions(),
  ].join("\n");
}

export const VALIDATOR_CODES: Record<string, string> = {
  invalid_format: "Format paragraphs tidak valid.",
  missing_paragraph: "Paragraf wajib ada.",
  extra_paragraph: "Ada paragraf tambahan yang tidak ada di sumber.",
  duplicate_paragraph: "Id paragraf duplikat.",
  out_of_order: "Urutan paragraf tidak sesuai sumber.",
  empty_paragraph: "Paragraf kosong.",
  refusal_or_meta: "Teks berisi penolakan, catatan, atau basa-basi model.",
  paragraph_length: "Panjang paragraf terlalu jauh dari sumber.",
  length_ratio: "Panjang total terjemahan terlalu jauh dari sumber.",
  number_mismatch: "Angka atau tahun tidak cocok dengan sumber.",
  extra_number: "Ada angka tambahan yang tidak ada di sumber.",
  glossary_mismatch: "Istilah glosarium tidak memakai padanan yang ditetapkan.",
  name_spelling: "Ejaan nama berubah dari sumber.",
  not_indonesian: "Teks tidak terdeteksi sebagai Bahasa Indonesia.",
  possible_truncation: "Paragraf terakhir tampak terpotong.",
  merged_paragraphs: "Paragraf berisi lebih dari satu paragraf.",
};
