import { describe, expect, it } from "vitest";
import { buildGlossary, chunkParagraphs, languageScores, parseParagraphs, stripGutenbergBoilerplate } from "../src/lib/text";
import { validateChunk } from "../src/lib/validate";
import { generateClaimCode, hashTranslatedParagraphs, normalizeClaimCode, normalizeParagraphs } from "../src/lib/hash";
import { claimPrompt } from "../src/lib/prompt";

const SOURCE = [
  { id: "p0001", text: "The Starry Night" },
  { id: "p0002", text: "It was a bright cold day in April, and the clocks were striking thirteen. Winston Smith slipped quickly through the glass doors, but not quickly enough to prevent a swirl of gritty dust from entering along with him." },
  { id: "p0003", text: "“We have thirty dollars,” said Julia, “and the room costs 8 dollars a night. That leaves us with very little for supper.”" },
];

const GOOD = [
  { id: "p0001", text: "Malam Berbintang" },
  { id: "p0002", text: "Itu hari yang cerah dan dingin di bulan April, dan jam-jam berdentang tiga belas kali. Winston Smith bergegas melewati pintu kaca, tetapi tidak cukup cepat untuk mencegah segulung debu berpasir masuk bersamanya." },
  { id: "p0003", text: "“Kita punya tiga puluh dolar,” kata Julia, “dan kamar itu berharga 8 dolar semalam. Itu menyisakan sangat sedikit untuk makan malam kita.”" },
];

describe("Project Gutenberg boilerplate stripping", () => {
  const raw = [
    "The Project Gutenberg eBook of The Gift of the Magi, by O. Henry",
    "",
    "This ebook is for the use of anyone anywhere in the United States",
    "",
    "*** START OF THE PROJECT GUTENBERG EBOOK THE GIFT OF THE MAGI ***",
    "",
    "One dollar and eighty-seven cents. That was all.",
    "",
    "*** END OF THE PROJECT GUTENBERG EBOOK THE GIFT OF THE MAGI ***",
    "",
    "Updated editions will replace the previous one.",
    "Project Gutenberg Literary Archive Foundation",
  ].join("\n");

  it("removes header, footer, licence lines and branding", () => {
    const res = stripGutenbergBoilerplate(raw);
    expect(res.hadStartMarker).toBe(true);
    expect(res.hadEndMarker).toBe(true);
    expect(res.text).toContain("One dollar and eighty-seven cents.");
    expect(res.text).not.toMatch(/project gutenberg/i);
    expect(res.text).not.toMatch(/START OF|END OF/);
  });

  it("parses paragraphs with stable ids and detects headings", () => {
    const paras = parseParagraphs("CHAPTER I\n\nThe Beginning\n\nIt was a bright cold day.\n\n* * *\n\nAnother paragraph.");
    expect(paras[0]).toMatchObject({ id: "p0001", text: "CHAPTER I", heading: true });
    expect(paras.map((p) => p.id)).toEqual(["p0001", "p0002", "p0003", "p0004"]);
    expect(paras.some((p) => p.text === "* * *")).toBe(false);
  });
});

describe("chunking and glossary", () => {
  it("chunks by token budget without splitting paragraphs or losing any", () => {
    const paras = Array.from({ length: 30 }, (_, i) => ({
      id: `p${String(i + 1).padStart(4, "0")}`,
      text: `Paragraf ${i + 1}. ` + "kata ".repeat(120),
    }));
    const chunks = chunkParagraphs(paras, { minTokens: 100, targetTokens: 300, maxTokens: 500 });
    expect(chunks.length).toBeGreaterThan(1);
    const flat = chunks.flatMap((c) => c.paragraphs.map((p) => p.id));
    expect(flat).toEqual(paras.map((p) => p.id));
    for (const c of chunks) {
      expect(c.paragraphStart).toBe(Number(c.paragraphs[0].id.slice(1)));
      expect(c.paragraphEnd).toBe(Number(c.paragraphs[c.paragraphs.length - 1].id.slice(1)));
    }
  });

  it("builds a glossary of frequent mid-sentence proper nouns only", () => {
    const paras = [
      { id: "p0001", text: "The Gift of the Magi" },
      { id: "p0002", text: "Della counted the coins. Then Della cried. Jim watched Della, and Jim smiled. Della called Jim, and Jim answered Della while Jim waited." },
      { id: "p0003", text: "Jim said Della should rest." },
    ];
    const g = buildGlossary(paras, "The Gift of the Magi");
    const terms = g.map((e) => e.term);
    expect(terms).toContain("Della");
    expect(terms).toContain("Jim");
    expect(terms).not.toContain("The");
    expect(terms.length).toBeLessThanOrEqual(10);
  });

  it("does not mistake a capitalised \"Let\" for a name", () => {
    const paras = [{ id: "p0001", text: "Alice sighed. Let me see. Alice ran. Let me think. Alice sat. Let me go. Then Alice slept." }];
    const terms = buildGlossary(paras, "Alice").map((e) => e.term);
    expect(terms).toContain("Alice");
    expect(terms).not.toContain("Let");
  });

  it("detects Indonesian vs English function words", () => {
    const id = languageScores("Itu adalah hari yang cerah dan dingin di bulan April karena semua orang sudah pergi ke pasar.");
    expect(id.idHits).toBeGreaterThan(4);
    const en = languageScores("It was a bright cold day in April and the clocks were striking thirteen.");
    expect(en.enHits).toBeGreaterThan(en.idHits);
  });
});

describe("chunk validator", () => {
  it("accepts a faithful Indonesian translation", () => {
    const res = validateChunk({ source: SOURCE, translated: GOOD });
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
    expect(res.stats.paragraphs).toBe(3);
  });

  it("rejects missing, extra, duplicate and out-of-order paragraph ids", () => {
    const missing = validateChunk({ source: SOURCE, translated: GOOD.slice(0, 2) });
    expect(missing.ok).toBe(false);
    expect(missing.errors.map((e) => e.code)).toContain("missing_paragraph");

    const extra = validateChunk({ source: SOURCE, translated: [...GOOD, { id: "p0004", text: "Tambahan." }] });
    expect(extra.errors.map((e) => e.code)).toContain("extra_paragraph");

    const dup = validateChunk({ source: SOURCE, translated: [GOOD[0], GOOD[0], GOOD[1]] });
    expect(dup.errors.map((e) => e.code)).toContain("duplicate_paragraph");

    const order = validateChunk({ source: SOURCE, translated: [GOOD[0], GOOD[2], GOOD[1]] });
    expect(order.errors.map((e) => e.code)).toContain("out_of_order");
  });

  it("rejects lost numbers and glossary mismatches", () => {
    const noNumber = GOOD.map((p) => (p.id === "p0003" ? { ...p, text: p.text.replace("8 dolar", "delapan dolar") } : p));
    const res = validateChunk({ source: SOURCE, translated: noNumber });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "number_mismatch")).toBe(true);

    const glossary = [{ term: "Winston", rendering: "Winston", kind: "character" }, { term: "Julia", rendering: "Yulia", kind: "character" }];
    const bad = GOOD.map((p) => ({ ...p, text: p.text.replace("Julia", "Julia") }));
    const res2 = validateChunk({ source: SOURCE, translated: bad, glossary });
    expect(res2.ok).toBe(false);
    expect(res2.errors.some((e) => e.code === "glossary_mismatch" && e.message.includes("Yulia"))).toBe(true);
  });

  it("rejects English text, refusals, markdown fences and empty paragraphs", () => {
    const english = validateChunk({ source: SOURCE, translated: SOURCE });
    expect(english.ok).toBe(false);
    expect(english.errors.some((e) => e.code === "not_indonesian")).toBe(true);

    const refusal = validateChunk({
      source: SOURCE,
      translated: [{ id: "p0001", text: "Maaf, saya tidak bisa menerjemahkan teks ini." }, GOOD[1], GOOD[2]],
    });
    expect(refusal.errors.some((e) => e.code === "refusal_or_meta")).toBe(true);

    const fence = validateChunk({ source: SOURCE, translated: [{ ...GOOD[0], text: "```\n" + GOOD[0].text + "\n```" }, GOOD[1], GOOD[2]] });
    expect(fence.errors.some((e) => e.code === "refusal_or_meta")).toBe(true);

    const empty = validateChunk({ source: SOURCE, translated: [GOOD[0], { id: "p0002", text: "   " }, GOOD[2]] });
    expect(empty.errors.some((e) => e.code === "empty_paragraph")).toBe(true);
  });

  it("rejects huge omissions via total length ratio", () => {
    const short = GOOD.map((p) => (p.id === "p0002" ? { ...p, text: "Hari itu cerah." } : p));
    const res = validateChunk({ source: SOURCE, translated: short });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.code === "paragraph_length" || e.code === "length_ratio")).toBe(true);
  });

  it("accepts JSON string paragraphs like the MCP tool receives", () => {
    const res = validateChunk({ source: SOURCE, translated: JSON.stringify(GOOD) });
    expect(res.ok).toBe(true);
    const bad = validateChunk({ source: SOURCE, translated: "{not json" });
    expect(bad.errors.map((e) => e.code)).toContain("invalid_format");
  });
});

describe("hashing, normalization and claim codes", () => {
  it("idempotent content hash ignores whitespace-only differences", () => {
    const a = normalizeParagraphs(GOOD);
    const b = normalizeParagraphs(GOOD.map((p) => ({ id: p.id, text: "  " + p.text.replace(/ /g, "   ") + "\n" })));
    expect(hashTranslatedParagraphs(a)).toBe(hashTranslatedParagraphs(b));
    const c = normalizeParagraphs(GOOD.map((p) => (p.id === "p0003" ? { ...p, text: p.text + " " } : p)));
    expect(hashTranslatedParagraphs(c)).toBe(hashTranslatedParagraphs(a));
    const d = normalizeParagraphs(GOOD.map((p) => (p.id === "p0003" ? { ...p, text: p.text.replace("8", "9") } : p)));
    expect(hashTranslatedParagraphs(d)).not.toBe(hashTranslatedParagraphs(a));
  });

  it("generates GB-XXXX-XXXX-XXXX claim codes and normalizes user input", () => {
    for (let i = 0; i < 30; i++) {
      const code = generateClaimCode();
      expect(code).toMatch(/^GB-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(normalizeClaimCode(code.toLowerCase().replace(/-/g, " "))).toBe(code);
    }
  });
});

describe("claimPrompt formatting", () => {
  it("quotes single, multi, and 4+ book titles properly and uses pack/klaim.ts for GitHub route", () => {
    const one = claimPrompt({ claimCode: "GB-AAAA-BBBB-CCCC", bookTitles: ["Dracula"], supporterName: "rayestu", route: "mcp" });
    expect(one).toContain('Terjemahkan buku "Dracula" ke Bahasa Indonesia');

    const two = claimPrompt({ claimCode: "GB-AAAA-BBBB-CCCC", bookTitles: ["Dracula", "Emma"], supporterName: "rayestu", route: "mcp" });
    expect(two).toContain('Terjemahkan buku "Dracula", "Emma" ke Bahasa Indonesia');

    const four = claimPrompt({ claimCode: "GB-AAAA-BBBB-CCCC", bookTitles: ["A", "B", "C", "D"], supporterName: "rayestu", route: "github" });
    expect(four).toContain('Terjemahkan buku "A", "B", "C", dan 1 buku lain ke Bahasa Indonesia');
    expect(four).toContain("bun pack/klaim.ts next --code GB-AAAA-BBBB-CCCC");
    expect(four).not.toContain("tools/klaim");
  });
});
