import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { buildEpub, buildPdf, computeBuildHash } from "../src/lib/build";
import { layoutBook } from "../src/lib/layout";
import { parseParagraphs } from "../src/lib/text";
import type { BookData } from "../src/lib/bookdata";
import type { CreditSnapshot } from "../src/lib/credit";

function sampleBook(): BookData {
  return {
    work: {
      id: 6744,
      slug: "the-gift-of-the-magi-7256",
      title: "The Gift of the Magi",
      author: "O. Henry",
      language: "en",
      genres: ["fiksi"],
      subjects: ["Short stories"],
      description: "A story about two young people and their Christmas gifts.",
      gutenbergId: 7256,
      yearLabel: "1905",
    },
    officialTitle: null,
    chunks: [
      {
        chunkId: 1,
        index: 0,
        heading: null,
        paragraphs: [
          { id: "p0001", source: "The Gift of the Magi", translated: "The Gift of the Magi" },
          { id: "p0002", source: "by O. Henry", translated: "oleh O. Henry" },
          { id: "p0003", source: "One dollar and eighty-seven cents. That was all.", translated: "Satu dolar delapan puluh tujuh sen. Itu saja." },
        ],
      },
    ],
    totalChunks: 1,
    missingChunks: [],
  };
}

function sampleCredit(): CreditSnapshot {
  return {
    finisher: { user_id: 7, display_name: "Tim 80 Ribu", chunks: 1, claim_id: 1 },
    co_supporters: [],
    credit_line: "Terjemahan disupport oleh Tim 80 Ribu",
    co_supporter_lines: [],
    licence: "CC-BY-4.0",
    licence_name: "Creative Commons Attribution 4.0 Internasional (CC BY 4.0)",
    licence_url: "https://creativecommons.org/licenses/by/4.0/deed.id",
    models: [{ model: "contoh-model", provider: "contoh", route: "mcp", chunks: 1, claim_id: 1 }],
    model_line: "Diterjemahkan dengan contoh-model via MCP (contoh); QA: qa-heuristik-lokal-v1",
    qa_model: "qa-heuristik-lokal-v1",
    prompt_versions: ["id-en-v1"],
    contributors: [{ user_id: 7, display_name: "Tim 80 Ribu", chunks: 1, pct: 1 }],
    generated_at: "2020-01-01T00:00:00.000Z",
  };
}

describe("deterministic EPUB/PDF builds", () => {
  it("same content + credit always yields the same build hash", () => {
    const h1 = computeBuildHash(sampleBook(), sampleCredit());
    const h2 = computeBuildHash(sampleBook(), sampleCredit());
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);

    // Changing the credit or a translated paragraph must change the hash.
    const otherCredit = sampleCredit();
    otherCredit.credit_line = "Terjemahan disupport oleh Orang Lain";
    otherCredit.finisher.display_name = "Orang Lain";
    expect(computeBuildHash(sampleBook(), otherCredit)).not.toBe(h1);

    const edited = sampleBook();
    edited.chunks[0].paragraphs[2].translated = "Satu dolar delapan puluh tujuh sen. Hanya itu.";
    expect(computeBuildHash(edited, sampleCredit())).not.toBe(h1);
  });

  it("EPUB is byte-identical across builds and follows the container rules", async () => {
    const book = sampleBook();
    const credit = sampleCredit();
    const hash = computeBuildHash(book, credit);
    const a = await buildEpub(book, credit, hash);
    const b = await buildEpub(book, credit, hash);
    expect(Buffer.compare(a, b)).toBe(0);

    const zip = await JSZip.loadAsync(a);
    const names = Object.keys(zip.files);
    // mimetype must be the very first entry and stored uncompressed.
    expect(names[0]).toBe("mimetype");
    expect(await zip.file("mimetype")!.async("string")).toBe("application/epub+zip");
    const firstLocalHeader = a.subarray(0, 30);
    expect(firstLocalHeader.readUInt16LE(8)).toBe(0); // compression method 0 = stored
    expect(firstLocalHeader.readUInt32LE(18)).toBe(20); // compressed size = len("application/epub+zip")
    expect(firstLocalHeader.readUInt32LE(22)).toBe(20); // uncompressed size

    expect(names).not.toContain("META-INF/");
    expect(names).not.toContain("OEBPS/");
    expect(names).toEqual(expect.arrayContaining(["META-INF/container.xml", "OEBPS/content.opf", "OEBPS/nav.xhtml", "OEBPS/toc.ncx", "OEBPS/chapter-001.xhtml"]));

    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    expect(opf).toContain("<dc:language>id</dc:language>");
    expect(opf).toContain("<dc:source>https://www.gutenberg.org/ebooks/7256</dc:source>");
    expect(opf).toContain("CC-BY-4.0");
    expect(opf).toContain("<meta property=\"dcterms:modified\">2020-01-01T00:00:00Z</meta>");
    // Deterministic UUID is derived from the build hash.
    const uuid = opf.match(/urn:uuid:([0-9a-f-]+)/)?.[1] ?? "";
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(hash.startsWith(uuid.replace(/-/g, "").slice(0, 8))).toBe(true);

    const creditPage = await zip.file("OEBPS/credit.xhtml")!.async("string");
    expect(creditPage).toContain("Terjemahan disupport oleh Tim 80 Ribu");
    expect(creditPage).toContain("CC BY 4.0");
    const about = await zip.file("OEBPS/about.xhtml")!.async("string");
    expect(about).toContain("Terjemahan otomatis");
    expect(about).toContain("bukan terjemahan manusia");
    expect(about).toContain("contoh-model");
    expect(about).toContain("qa-heuristik-lokal-v1");
    expect(about).toContain("#7256");
    const chapter = await zip.file("OEBPS/chapter-001.xhtml")!.async("string");
    expect(chapter).toContain("Satu dolar delapan puluh tujuh sen. Itu saja.");
  });

  it("PDF is byte-identical across builds and is a valid PDF", async () => {
    const book = sampleBook();
    const credit = sampleCredit();
    const a = await buildPdf(book, credit);
    const b = await buildPdf(book, credit);
    expect(Buffer.compare(a, b)).toBe(0);
    expect(a.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(a.subarray(-6).toString("latin1").trim()).toBe("%%EOF");
    // PDF info dates are fixed.
    const raw = a.toString("latin1");
    expect(raw).toContain("20200101000000Z");
  });

  it("handles multi-chunk books with chapter headings and front matter", async () => {
    const book = sampleBook();
    book.chunks = [
      { chunkId: 1, index: 0, heading: null, paragraphs: [{ id: "p0001", source: "CHAPTER I.", translated: "BAB I.", heading: true }, { id: "p0002", source: "Hello.", translated: "Halo." }] },
      { chunkId: 2, index: 1, heading: "CHAPTER I.", paragraphs: [{ id: "p0003", source: "CHAPTER II.", translated: "BAB II.", heading: true }, { id: "p0004", source: "World.", translated: "Dunia." }] },
    ];
    book.totalChunks = 2;
    const credit = sampleCredit();
    credit.co_supporters = [{ user_id: 9, display_name: "Rani", chunks: 1, pct: 0.5, claim_id: 2 }];
    credit.co_supporter_lines = ["Rani"];
    credit.contributors.push({ user_id: 9, display_name: "Rani", chunks: 1, pct: 0.5 });
    const hash = computeBuildHash(book, credit);
    const zip = await JSZip.loadAsync(await buildEpub(book, credit, hash));
    const names = Object.keys(zip.files);
    expect(names).toEqual(expect.arrayContaining(["OEBPS/chapter-001.xhtml", "OEBPS/chapter-002.xhtml"]));
    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"\/>/g)].map((m) => m[1]);
    // front matter (title, credit, about) then chapters in order
    expect(spine.slice(-2)).toEqual(["chapter-001", "chapter-002"]);
    const creditPage = await zip.file("OEBPS/credit.xhtml")!.async("string");
    expect(creditPage).toContain("Rani");
  });
});

describe("chapters come from the text, not from the work chunks", () => {
  const para = (source: string, translated = source, heading = false) => ({ id: "x", source, translated, heading });
  const prose = "It is a truth universally acknowledged, that a single man in possession of a good fortune must be in want of a wife.";
  const book = (...chunks: ReturnType<typeof para>[][]): BookData => ({
    ...sampleBook(),
    work: { ...sampleBook().work, title: "Pride and Prejudice", author: "Jane Austen" },
    chunks: chunks.map((paragraphs, index) => ({ chunkId: index + 1, index, heading: "SALAH", paragraphs })),
  });

  it("finds preface and chapters, and drops captions, printed contents and emphasis marks", () => {
    const sections = layoutBook(
      book(
        [
          para("[Illustration:"),
          para("GEORGE ALLEN PUBLISHER", "PENERBIT GEORGE ALLEN", true),
          para("RUSKIN HOUSE ]", "RUSKIN HOUSE ]", true),
          para("by Jane Austen,", "karya Jane Austen,"),
          para("PREFACE.", "KATA PENGANTAR.", true),
          para(`_${prose}_`, "_Isi pengantar._"),
        ],
        [
          para("PAGE", "HALAMAN", true),
          para("Heading to Chapter I. 1", "Judul Bab I. 1"),
          para("[Illustration: PRIDE AND PREJUDICE"),
          para("Chapter I.]", "Bab I.]", true),
          para(prose, "Adalah kebenaran."),
          para("and they went on to"),
          para("[Illustration:"),
          para("“A caption”"),
          para("[Copyright 1894 by George Allen.]]"),
          para("London at once.", "London segera."),
          para("CHAPTER II.", "CHAPTER II.", true),
        ],
        [para(prose, "Lanjutan bab dua.")],
      ),
    );
    expect(sections.map((s) => s.title)).toEqual(["Kata Pengantar", "Bab I", "Bab II"]);
    expect(sections[0].blocks).toEqual([{ kind: "text", text: "Isi pengantar." }]);
    expect(JSON.stringify(sections)).not.toMatch(/Illustration|Copyright|caption|HALAMAN|SALAH|GEORGE/);
    expect(sections[2].blocks).toEqual([{ kind: "text", text: "Lanjutan bab dua." }]);
  });

  it("joins a sentence that a picture split in two", () => {
    const s = layoutBook(book([para("CHAPTER I.", "BAB I.", true), para("they travelled slowly to", "mereka pergi ke"), para("[Illustration: x]"), para("the town.", "kota.")]));
    expect(s[0].blocks).toEqual([{ kind: "text", text: "mereka pergi ke kota." }]);
  });

  it("never mistakes first-person prose after a contents list for the list", () => {
    const me = "When I came home I found that I had lost the key, and I thought that I must wait until I could ask the neighbour whom I knew best, so I sat down.";
    const s = layoutBook(book([para("CONTENTS", "ISI", true), para("CHAPTER I. Home CHAPTER II. Away CHAPTER III. Back"), para("CHAPTER I.", "BAB I.", true), para(me, "Saat aku pulang."), para("CHAPTER II.", "BAB II.", true), para(prose, "Dua.")]));
    expect(s.map((x) => [x.title, x.blocks.length])).toEqual([["Bab I", 1], ["Bab II", 1]]);
  });

  it("puts the cover first, as a real image, in both files", async () => {
    const b = sampleBook();
    const credit = sampleCredit();
    const zip = await JSZip.loadAsync(await buildEpub(b, credit, computeBuildHash(b, credit)));
    const opf = await zip.file("OEBPS/content.opf")!.async("string");
    expect(opf).toContain('properties="cover-image"');
    expect(opf).toContain('<meta name="cover" content="cover-image"/>');
    expect(opf.match(/<itemref idref="([^"]+)"/)![1]).toBe("coverpage");
    const png = await zip.file("OEBPS/cover.png")!.async("nodebuffer");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(1200);
    // XHTML knows only the five XML entities; others stop strict readers.
    for (const name of Object.keys(zip.files).filter((n) => n.endsWith(".xhtml"))) {
      expect(await zip.file(name)!.async("string"), name).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#)/);
    }
  });
});

describe("source parsing", () => {
  it("leaves out pictures and emphasis marks but keeps a heading inside a picture", () => {
    const p = parseParagraphs("_A long first sentence.\n\nSecond one._\n\n[Illustration:\n\n“Caption”\n\n[Copyright 1894.]]\n\n[Illustration: ·PRIDE·\n\nChapter I.]\n\nIt began.");
    expect(p.map((x) => x.text)).toEqual(["A long first sentence.", "Second one.", "Chapter I.", "It began."]);
    expect(p[2].heading).toBe(true);
  });
});
