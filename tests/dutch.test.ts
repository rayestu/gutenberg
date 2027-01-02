import { describe, expect, it } from "vitest";
import { dropPrintedIndex, englishHeading, isDutchHeadingLine } from "../src/lib/dutch";
import { layoutBook } from "../src/lib/layout";
import { buildGlossary, parseParagraphs } from "../src/lib/text";
import { validateChunk } from "../src/lib/validate";

const PROSE = "Ik heb zoo verlangd kennis te maken met een modern meisje, het fiere, zelfstandige meisje, dat zoo ten volle mijn sympathie heeft, en dat met vluggen pas haar weg door het leven gaat.";

describe("Dutch sources", () => {
  it("reads Dutch headings", () => {
    expect(englishHeading("EERSTE HOOFDSTUK[1]")).toBe("CHAPTER FIRST");
    expect(englishHeading("VYFTIENDE HOOFDSTUK")).toBe("CHAPTER 15");
    expect(englishHeading("Hoofdstuk IV. De reis")).toBe("CHAPTER IV. De reis");
    expect(englishHeading("INHOUD.")).toBe("CONTENTS");
    expect(englishHeading("JAPARA, 25 Mei 1899. (I.)")).toBe("BRIEF JAPARA, 25 MEI 1899. (I.)");
    expect(englishHeading(PROSE)).toBe(PROSE);
  });

  it("turns chapters into sections with Indonesian titles", () => {
    const source = parseParagraphs(`EERSTE HOOFDSTUK\n\n${PROSE}\n\nTWEEDE HOOFDSTUK\n\n${PROSE}\n\nEINDE.`, "nl");
    const book = {
      work: { title: "Een boek", author: "Kartini", language: "nl" },
      chunks: [{ paragraphs: source.map((p) => ({ id: p.id, source: p.text, translated: p.text, heading: p.heading })) }],
    } as unknown as Parameters<typeof layoutBook>[0];
    const sections = layoutBook(book);
    expect(sections.map((s) => s.title)).toEqual(["Bab 1", "Bab 2"]);
    expect(sections[1].blocks.at(-1)).toEqual({ kind: "center", text: "Tamat" });
  });

  it("keeps people's names, modernises places and does not freeze ordinary words", () => {
    const text = "Toen kwam Stella met de Javaansche Regent op Java uit Japara. Op Java, zeg ik. Maar Stella zag Japara niet. Het was Stella die Japara verliet. De Regent bleef.";
    const g = buildGlossary([{ id: "p0001", text }, { id: "p0002", text }], "", "nl");
    expect(Object.fromEntries(g.map((e) => [e.term, e.rendering]))).toEqual({ Stella: "Stella", Java: "Jawa", Japara: "Jepara" });
  });

  it("rejects a chunk left in Dutch", () => {
    const source = [{ id: "p0001", text: PROSE }];
    expect(validateChunk({ source, translated: source }).errors.map((e) => e.code)).toContain("not_indonesian");
    const ok = [{ id: "p0001", text: "Aku sudah begitu rindu berkenalan dengan seorang gadis modern, gadis yang gagah dan mandiri, yang sepenuhnya mendapat simpatiku, dan yang melangkah cepat menempuh jalan hidupnya sendiri." }];
    expect(validateChunk({ source, translated: ok }).errors).toEqual([]);
  });

  it("lists every letter and the closing memo, without footnote marks", () => {
    const lines = ["JAPARA, 25 Mei 1899. (I.)", "Begin 1900. (II.)", "8--9 Augustus 1901. (VIII).[1]"];
    for (const l of lines) expect(isDutchHeadingLine(l)).toBe(true);
    for (const l of ["KARTINI.", 'MAX HAVELAAR."', PROSE]) expect(isDutchHeadingLine(l)).toBe(false);
    const para = (source: string, translated = source) => ({ id: "p", source, translated, heading: false });
    const memo = [para("NEERGELEGD IN EENE NOTA MET HET OPSCHRIFT:", "DITULIS DALAM SEBUAH NOTA:"), para("GEEF DEN JAVAAN OPVOEDING!", "BERIKANLAH PENDIDIKAN!")];
    const book = {
      work: { title: "Een boek", author: "Kartini", language: "nl" },
      chunks: [{ paragraphs: [...lines.flatMap((l) => [para(l), para(PROSE)]), ...memo, para(PROSE)] }],
    } as unknown as Parameters<typeof layoutBook>[0];
    const sections = layoutBook(book);
    expect(sections.map((s) => s.title)).toEqual(["JAPARA, 25 Mei 1899. (I.)", "Begin 1900. (II.)", "8—9 Augustus 1901. (VIII)", "Berikanlah Pendidikan!"]);
    expect(sections[3].subtitle).toBe("Ditulis dalam Sebuah Nota");
  });

  it("drops a printed index but keeps real text", () => {
    const body = Array.from({ length: 20 }, () => ({ text: PROSE }));
    const index = [{ text: "REGISTER." }, { text: "Vrienden 3, 4, 60 Vriendschap 10, 42" }, { text: "Waarheid 147 Werken 61" }];
    expect(dropPrintedIndex([...body, ...index])).toHaveLength(20);
    expect(dropPrintedIndex([...body, { text: "REGISTER." }, { text: PROSE }])).toHaveLength(22);
  });
});
