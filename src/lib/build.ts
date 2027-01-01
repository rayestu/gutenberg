import { randomUUID } from "node:crypto";
import JSZip from "jszip";
// The standalone build carries its font metrics inside; the normal one reads them
// from disk, which Workers do not have.
import PDFDocument from "pdfkit/js/pdfkit.standalone.js";
import { one, q } from "./db";
import { getAssembledBook, displayAuthor, type BookData } from "./bookdata";
import { computeCreditSnapshot, type CreditSnapshot } from "./credit";
import { sha256Hex } from "./hash";
import { deleteFiles, getFile, putFile, r2Enabled } from "./storage";
import { APP_NAME, CREDIT_PREFIX, LICENCE_CODE, LICENCE_NAME, LICENCE_URL, QA_LOCAL_MODEL, GITHUB_REPO_URL } from "./config";
import { heavyWorkElsewhere, queueJob } from "./jobs";
import { COVER_HEIGHT, COVER_WIDTH, fontFile, renderCoverPng } from "./cover-image";
import { layoutBook, type Section } from "./layout";

/** Fixed timestamp so repeated builds of the same content are byte-identical. */
const FIXED_DATE = new Date(Date.UTC(2020, 0, 1, 0, 0, 0));

export interface BuiltBook {
  epub: Buffer;
  pdf: Buffer;
  buildHash: string;
  epubFilename: string;
  pdfFilename: string;
}

export interface BuildMeta {
  title: string;
  originalTitle: string;
  author: string;
  gutenbergId: number;
  credit: CreditSnapshot;
  officialTitle: CreditSnapshot | null;
}

function xmlEscape(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function displayTitle(book: BookData): string {
  return book.officialTitle?.title || book.work.title;
}

function fullTitle(s: Section): string {
  return s.subtitle ? `${s.title}: ${s.subtitle}` : s.title;
}

function creditMeta(credit: CreditSnapshot): string {
  return JSON.stringify({
    finisher: credit.finisher,
    co_supporters: credit.co_supporters,
    credit_line: credit.credit_line,
    co_supporter_lines: credit.co_supporter_lines,
    licence: credit.licence,
    licence_name: credit.licence_name,
    licence_url: credit.licence_url,
    models: credit.models,
    model_line: credit.model_line,
    qa_model: credit.qa_model,
    prompt_versions: credit.prompt_versions,
    contributors: credit.contributors,
  });
}

/** Content hash over everything that ends up in the files (no timestamps). */
export function computeBuildHash(book: BookData, credit: CreditSnapshot): string {
  const payload = {
    schema: "gb-build-v2",
    title: displayTitle(book),
    original_title: book.work.title,
    author: book.work.author,
    gutenberg_id: book.work.gutenbergId,
    genre: book.work.primaryGenre ?? book.work.genres[0] ?? null,
    credit: JSON.parse(creditMeta(credit)),
    chapters: book.chunks.map((c) => ({
      index: c.index,
      heading: c.heading,
      paragraphs: c.paragraphs.map((p) => [p.id, p.translated]),
    })),
  };
  return sha256Hex(JSON.stringify(payload));
}

function deterministicUuid(hex: string): string {
  const h = hex.padEnd(32, "0").slice(0, 32);
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ---------------------------------------------------------------------------
// EPUB 3 (with NCX fallback)
// ---------------------------------------------------------------------------
const EPUB_CSS = `@charset "utf-8";
body { font-family: Georgia, "Times New Roman", serif; line-height: 1.55; margin: 0 5%; color: #1a1a1a; }
h1, h2, h3 { font-family: Helvetica, Arial, sans-serif; line-height: 1.25; }
h1.book-title { font-size: 1.9em; margin: 3em 0 0.3em; text-align: center; }
p.book-author { text-align: center; font-size: 1.2em; font-style: italic; margin: 0 0 2.5em; }
p.book-note { text-align: center; font-size: 0.9em; color: #444; }
h2.chapter-title { font-size: 1.45em; margin: 2em 0 1.2em; text-align: center; }
h2.chapter-title .subtitle { display: block; font-size: 0.75em; font-weight: normal; font-style: italic; margin-top: 0.5em; }
p { margin: 0; text-indent: 1.4em; text-align: justify; -epub-hyphens: auto; hyphens: auto; }
p.center { text-align: center; text-indent: 0; margin: 1.5em 0; }
body.cover { margin: 0; padding: 0; text-align: center; }
body.cover img { max-width: 100%; max-height: 100%; height: auto; }
nav ol { list-style: none; padding-left: 0; }
nav ol ol { padding-left: 1.4em; }
nav li { margin: 0.35em 0; }
p.first { text-indent: 0; }
p.heading { font-family: Helvetica, Arial, sans-serif; font-weight: bold; text-align: left; text-indent: 0; margin: 1.2em 0 0.5em; }
hr { border: 0; border-top: 1px solid #999; margin: 1.2em 0; }
.credit-line { font-size: 1.15em; font-weight: bold; text-indent: 0; margin: 0.8em 0; }
.meta { font-size: 0.92em; text-indent: 0; margin: 0.35em 0; }
.small { font-size: 0.85em; color: #333; }
.about h1 { text-align: center; }
.about dl { margin: 1em 0; }
.about dt { font-family: Helvetica, Arial, sans-serif; font-weight: bold; font-size: 0.85em; margin-top: 0.7em; }
.about dd { margin: 0.1em 0 0 0; }
`;

function xhtmlPage(title: string, body: string, bodyClass = ""): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="id" lang="id">
<head>
<meta charset="utf-8"/>
<title>${xmlEscape(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${body}
</body>
</html>
`;
}

function renderFrontMatterXhtml(book: BookData, credit: CreditSnapshot): Array<{ id: string; file: string; title: string; body: string }> {
  const title = displayTitle(book);
  const author = displayAuthor(book.work.author);
  const pages: Array<{ id: string; file: string; title: string; body: string }> = [];

  pages.push({
    id: "titlepage",
    file: "title.xhtml",
    title: "Halaman judul",
    body: `<h1 class="book-title">${xmlEscape(title)}</h1>
<p class="book-author">${xmlEscape(author)}</p>
<p class="book-note">Terjemahan Bahasa Indonesia</p>
<p class="book-note">Terjemahan otomatis (machine translation) · Edisi ${xmlEscape(LICENCE_CODE)}</p>`,
  });

  const co = credit.co_supporters
    .map((c) => `<p class="credit-line">${xmlEscape(`${CREDIT_PREFIX} ${c.display_name}`)}</p>`)
    .join("\n");
  pages.push({
    id: "creditpage",
    file: "credit.xhtml",
    title: "Halaman kredit",
    body: `<h2 class="chapter-title">Kredit</h2>
<p class="credit-line">${xmlEscape(credit.credit_line)}</p>
${co ? `${co}\n` : ""}<p class="meta">${xmlEscape(credit.model_line)}</p>
<p class="meta">Lisensi terjemahan: ${xmlEscape(LICENCE_NAME)} — ${xmlEscape(LICENCE_URL)}</p>
<p class="small">Kredit ini diberikan setelah buku melewati validasi, QA, dan gerbang penerbitan.</p>`,
  });

  const contrib = credit.contributors
    .map((c) => `<li>${xmlEscape(c.display_name)} — ${c.chunks} bagian (${Math.round(c.pct * 100)}%)</li>`)
    .join("\n");
  const modelRows = credit.models
    .map(
      (m) =>
        `<li>${xmlEscape(m.model ?? "model tidak dilaporkan")}${m.provider ? ` (${xmlEscape(m.provider)})` : ""} — ${m.chunks} bagian, rute ${xmlEscape(m.route)}</li>`,
    )
    .join("\n");
  const official = book.officialTitle
    ? `<dt>Judul edisi Indonesia</dt><dd>${xmlEscape(book.officialTitle.title)} (sumber: ${xmlEscape(book.officialTitle.source)})</dd>`
    : `<dt>Judul edisi Indonesia</dt><dd>Belum ada judul resmi yang terverifikasi; judul asli dipakai.</dd>`;

  pages.push({
    id: "aboutpage",
    file: "about.xhtml",
    title: "Tentang edisi ini",
    body: `<div class="about">
<h1>Tentang edisi ini</h1>
<p class="small">Halaman ini menjelaskan asal-usul dan siapa yang bertanggung jawab atas edisi ini.</p>
<dl>
<dt>Judul asli</dt><dd>${xmlEscape(book.work.title)}</dd>
${official}
<dt>Penulis</dt><dd>${xmlEscape(author)}</dd>
${book.work.yearLabel ? `<dt>Terbit pertama</dt><dd>${xmlEscape(book.work.yearLabel)}</dd>\n` : ""}<dt>Sumber teks</dt><dd>Project Gutenberg ebook #${book.work.gutenbergId} (domain publik). Header, footer, lisensi, dan merek Project Gutenberg telah dihapus dari teks ini.</dd>
<dt>Penerjemahan</dt><dd>Terjemahan otomatis oleh model AI yang dilaporkan kontributor, bukan terjemahan manusia. Terjemahan disusun paragraf demi paragraf dari teks sumber dan diperiksa dengan validasi otomatis serta QA.</dd>
<dt>Model penerjemah &amp; QA</dt><dd>${xmlEscape(credit.model_line)}</dd>
<dt>Rincian model</dt><dd><ul>${modelRows || "<li>Tidak ada metadata model.</li>"}</ul></dd>
<dt>Versi prompt</dt><dd>${xmlEscape(credit.prompt_versions.join(", ") || "-")}</dd>
<dt>Kontributor</dt><dd><ul>${contrib || "<li>-</li>"}</ul></dd>
<dt>Lisensi terjemahan</dt><dd>${xmlEscape(LICENCE_NAME)} (${xmlEscape(LICENCE_CODE)}). ${xmlEscape(LICENCE_URL)}</dd>
<dt>Status hak cipta</dt><dd>Teks sumber berstatus domain publik di Indonesia (masa berlaku hak cipta penulis habis; aturan hidup + 70 tahun).</dd>
</dl>
<p class="small">Dibangun otomatis oleh ${xmlEscape(APP_NAME)}. Kualitas terjemahan otomatis dapat berbeda-beda; laporkan kesalahan melalui repositori proyek.</p>
</div>`,
  });

  return pages;
}

function renderChapterXhtml(section: Section, index: number): { id: string; file: string; title: string; body: string } {
  const subtitle = section.subtitle ? `<span class="subtitle">${xmlEscape(section.subtitle)}</span>` : "";
  const parts: string[] = [`<h2 class="chapter-title">${xmlEscape(section.title)}${subtitle}</h2>`];
  let first = true;
  for (const b of section.blocks) {
    const html = xmlEscape(b.text).replace(/\n/g, "<br/>");
    if (b.kind === "text") {
      parts.push(`<p${first ? ' class="first"' : ""}>${html}</p>`);
      first = false;
    } else {
      parts.push(b.kind === "subheading" ? `<h3>${html}</h3>` : `<p class="center">${html}</p>`);
      first = true;
    }
  }
  const id = `chapter-${String(index + 1).padStart(3, "0")}`;
  return { id, file: `${id}.xhtml`, title: fullTitle(section), body: parts.join("\n") };
}

/** Chapters nested under their part. */
function groupSections<T extends { level: 0 | 1 }>(items: T[]): Array<{ item: T; children: T[] }> {
  const out: Array<{ item: T; children: T[] }> = [];
  for (const item of items) {
    if (item.level === 1 && out.length) out[out.length - 1].children.push(item);
    else out.push({ item, children: [] });
  }
  return out;
}

export async function buildEpub(book: BookData, credit: CreditSnapshot, buildHash: string): Promise<Buffer> {
  const title = displayTitle(book);
  const author = displayAuthor(book.work.author);
  const front = renderFrontMatterXhtml(book, credit);
  const sections = layoutBook(book);
  const chapters = sections.map((c, i) => ({ ...renderChapterXhtml(c, i), level: c.level }));
  const pages = [...front, ...chapters];
  const cover = await renderCoverPng(book);

  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE", date: FIXED_DATE });

  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`,
    { date: FIXED_DATE, createFolders: false },
  );

  for (const p of pages) {
    zip.file(`OEBPS/${p.file}`, xhtmlPage(p.title, p.body), { date: FIXED_DATE, createFolders: false });
  }
  zip.file("OEBPS/cover.xhtml", xhtmlPage("Sampul", `<div><img src="cover.png" alt="${xmlEscape(`Sampul ${title} karya ${author}`)}"/></div>`, "cover"), { date: FIXED_DATE, createFolders: false });
  zip.file("OEBPS/cover.png", cover, { date: FIXED_DATE, createFolders: false, compression: "STORE" });
  zip.file("OEBPS/style.css", EPUB_CSS, { date: FIXED_DATE, createFolders: false });

  const manifestItems = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `    <item id="cover-image" href="cover.png" media-type="image/png" properties="cover-image"/>`,
    `    <item id="coverpage" href="cover.xhtml" media-type="application/xhtml+xml"/>`,
    `    <item id="css" href="style.css" media-type="text/css"/>`,
    ...pages.map((p) => `    <item id="${p.id}" href="${p.file}" media-type="application/xhtml+xml"/>`),
  ].join("\n");
  const spineItems = ["coverpage", ...front.map((p) => p.id), "nav", ...chapters.map((p) => p.id)].map((id) => `    <itemref idref="${id}"/>`).join("\n");

  const modelsMeta = credit.models
    .map((m) => `    <meta property="gb:translator-model">${xmlEscape(`${m.model ?? "tidak dilaporkan"}${m.provider ? ` (${m.provider})` : ""} via ${m.route}, ${m.chunks} bagian`)}</meta>`)
    .join("\n");

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="id" prefix="gb: ${GITHUB_REPO_URL}#">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${deterministicUuid(buildHash)}</dc:identifier>
    <dc:title>${xmlEscape(title)}</dc:title>
    <dc:creator>${xmlEscape(author)}</dc:creator>
    <dc:language>id</dc:language>
    <dc:publisher>${xmlEscape(APP_NAME)}</dc:publisher>
    <dc:source>https://www.gutenberg.org/ebooks/${book.work.gutenbergId}</dc:source>
    <dc:rights>${xmlEscape(`${LICENCE_NAME} (${LICENCE_CODE})`)}</dc:rights>
    <dc:description>${xmlEscape(`Terjemahan Bahasa Indonesia (otomatis) dari ${book.work.title} karya ${author}. ${credit.credit_line}. ${credit.model_line}.`)}</dc:description>
    <meta property="dcterms:modified">2020-01-01T00:00:00Z</meta>
    <meta name="cover" content="cover-image"/>
    <meta property="gb:original-title">${xmlEscape(book.work.title)}</meta>
    <meta property="gb:supporter">${xmlEscape(credit.finisher.display_name)}</meta>
    <meta property="gb:qa-model">${xmlEscape(credit.qa_model ?? QA_LOCAL_MODEL)}</meta>
    <meta property="gb:build-hash">${xmlEscape(buildHash)}</meta>
    <meta property="gb:credit-line">${xmlEscape(credit.credit_line)}</meta>
${modelsMeta}
  </metadata>
  <manifest>
${manifestItems}
  </manifest>
  <spine toc="ncx">
${spineItems}
  </spine>
  <guide>
    <reference type="cover" title="Sampul" href="cover.xhtml"/>
    <reference type="toc" title="Daftar isi" href="nav.xhtml"/>
  </guide>
</package>
`;
  zip.file("OEBPS/content.opf", opf, { date: FIXED_DATE, createFolders: false });

  const navItem = (p: { file: string; title: string }, children: string) => `<li><a href="${p.file}">${xmlEscape(p.title)}</a>${children}</li>`;
  const grouped = groupSections(chapters);
  const navList = grouped
    .map(({ item, children }) => `      ${navItem(item, children.length ? `<ol>${children.map((c) => navItem(c, "")).join("")}</ol>` : "")}`)
    .join("\n");
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="id" lang="id">
<head><meta charset="utf-8"/><title>Daftar isi</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Daftar isi</h1>
    <ol>
      <li><a href="cover.xhtml">Sampul</a></li>
      <li><a href="title.xhtml">Halaman judul</a></li>
      <li><a href="credit.xhtml">Kredit</a></li>
      <li><a href="about.xhtml">Tentang edisi ini</a></li>
${navList}
    </ol>
  </nav>
</body>
</html>
`;
  zip.file("OEBPS/nav.xhtml", nav, { date: FIXED_DATE, createFolders: false });

  let order = 0;
  const navPoint = (p: { file: string; title: string }, children: Array<{ file: string; title: string }>): string => {
    const n = ++order;
    return `<navPoint id="np-${n}" playOrder="${n}"><navLabel><text>${xmlEscape(p.title)}</text></navLabel><content src="${p.file}"/>${children.map((c) => navPoint(c, [])).join("")}</navPoint>`;
  };
  const navPoints = [{ item: { file: "cover.xhtml", title: "Sampul" }, children: [] }, ...front.map((item) => ({ item, children: [] })), ...grouped]
    .map(({ item, children }) => `    ${navPoint(item, children)}`)
    .join("\n");
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="id">
  <head>
    <meta name="dtb:uid" content="${deterministicUuid(buildHash)}"/>
    <meta name="dtb:depth" content="${grouped.some((g) => g.children.length) ? 2 : 1}"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${xmlEscape(title)}</text></docTitle>
  <navMap>
${navPoints}
  </navMap>
</ncx>
`;
  zip.file("OEBPS/toc.ncx", ncx, { date: FIXED_DATE, createFolders: false });

  const out = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    mimeType: "application/epub+zip",
  });
  return out;
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
const PAGE = { width: 419.53, height: 595.28 }; // A5
const MARGINS = { top: 56, bottom: 62, left: 52, right: 52 };
const TOC_LINE = 17;

export async function buildPdf(book: BookData, credit: CreditSnapshot): Promise<Buffer> {
  const sections = layoutBook(book);
  const cover = await renderCoverPng(book);
  const [serif, bold, italic] = ["NotoSerif_400Regular.ttf", "NotoSerif_700Bold.ttf", "NotoSerif_400Regular_Italic.ttf"].map(fontFile);
  const title = displayTitle(book);
  const author = displayAuthor(book.work.author);
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: [PAGE.width, PAGE.height],
      margins: MARGINS,
      bufferPages: true,
      autoFirstPage: false,
      lang: "id",
      displayTitle: true,
      info: {
        Title: title,
        Author: author,
        Subject: `Terjemahan Bahasa Indonesia (otomatis) — ${credit.credit_line}`,
        Keywords: `Project Gutenberg #${book.work.gutenbergId}, ${LICENCE_CODE}, terjemahan otomatis`,
        Creator: APP_NAME,
        Producer: `${APP_NAME} (pdfkit)`,
        CreationDate: FIXED_DATE,
        ModDate: FIXED_DATE,
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", (err) => reject(err));

    // Built-in PDF fonts lack many letters; these are embedded and look the same everywhere.
    doc.registerFont("Serif", serif);
    doc.registerFont("Serif-Bold", bold);
    doc.registerFont("Serif-Italic", italic);

    const coverSize: [number, number] = [PAGE.width, (PAGE.width * COVER_HEIGHT) / COVER_WIDTH];
    doc.addPage({ size: coverSize, margin: 0 });
    // The bundled pdfkit only knows its own Buffer class, so the picture goes in as a data URI.
    doc.image(`data:image/png;base64,${cover.toString("base64")}`, 0, 0, { width: coverSize[0], height: coverSize[1] });
    const newPage = () => doc.addPage({ size: [PAGE.width, PAGE.height], margins: MARGINS });

    // Title page
    newPage();
    doc.font("Serif").fontSize(12);
    doc.moveDown(7);
    doc.font("Serif-Bold").fontSize(24).text(title, { align: "center" });
    doc.moveDown(1);
    doc.font("Serif-Italic").fontSize(15).text(author, { align: "center" });
    doc.moveDown(4);
    doc.font("Serif").fontSize(11).fillColor("#444444").text("Terjemahan Bahasa Indonesia", { align: "center" });
    doc.text("Terjemahan otomatis (machine translation)", { align: "center" });
    doc.text(`Lisensi ${LICENCE_CODE}`, { align: "center" });
    doc.fillColor("#000000");

    // Credit page
    newPage();
    doc.font("Serif-Bold").fontSize(16).text("Kredit", { align: "center" });
    doc.moveDown(1.5);
    doc.font("Serif-Bold").fontSize(13).text(credit.credit_line, { align: "center" });
    for (const c of credit.co_supporters) {
      doc.text(`${CREDIT_PREFIX} ${c.display_name}`, { align: "center" });
    }
    doc.moveDown(1.5);
    doc.font("Serif").fontSize(10).text(credit.model_line, { align: "center" });
    doc.moveDown(0.5);
    doc.text(`Lisensi terjemahan: ${LICENCE_NAME}`, { align: "center" });
    doc.fontSize(9).fillColor("#444444").text(LICENCE_URL, { align: "center", link: LICENCE_URL });
    doc.fillColor("#000000");

    // About this edition
    newPage();
    doc.font("Serif-Bold").fontSize(17).text("Tentang edisi ini");
    doc.moveDown(0.8);
    const about: Array<[string, string]> = [
      ["Judul asli", book.work.title],
      ...(book.officialTitle ? ([["Judul edisi Indonesia", `${book.officialTitle.title} (sumber: ${book.officialTitle.source})`]] as Array<[string, string]>) : []),
      ["Penulis", author],
      ...(book.work.yearLabel ? ([["Terbit pertama", book.work.yearLabel]] as Array<[string, string]>) : []),
      ["Sumber teks", `Project Gutenberg ebook #${book.work.gutenbergId} (domain publik). Header, footer, lisensi, dan merek Project Gutenberg telah dihapus.`],
      ["Penerjemahan", "Terjemahan otomatis oleh model AI yang dilaporkan kontributor, bukan terjemahan manusia. Disusun paragraf demi paragraf dari teks sumber, diperiksa validasi otomatis dan QA."],
      ["Model & QA", credit.model_line],
      [
        "Rincian model",
        credit.models.map((m) => `${m.model ?? "model tidak dilaporkan"}${m.provider ? ` (${m.provider})` : ""} — ${m.chunks} bagian, rute ${m.route}`).join("; ") || "-",
      ],
      ["Versi prompt", credit.prompt_versions.join(", ") || "-"],
      [
        "Kontributor",
        credit.contributors.map((c) => `${c.display_name} — ${c.chunks} bagian (${Math.round(c.pct * 100)}%)`).join("; ") || "-",
      ],
      ["Lisensi terjemahan", `${LICENCE_NAME} (${LICENCE_CODE}) — ${LICENCE_URL}`],
      ["Status hak cipta", "Teks sumber berstatus domain publik di Indonesia (hidup penulis + 70 tahun)."],
    ];
    for (const [k, v] of about) {
      doc.font("Serif-Bold").fontSize(9).text(k);
      doc.font("Serif").fontSize(9).text(v, { align: "left" });
      doc.moveDown(0.45);
    }
    doc.font("Serif-Italic").fontSize(9).fillColor("#444444").text(`Dibangun otomatis oleh ${APP_NAME}. Kualitas terjemahan otomatis dapat berbeda-beda.`);
    doc.fillColor("#000000");

    // Table of contents: pages are reserved now and filled in once page numbers are known.
    const usable = PAGE.height - MARGINS.top - MARGINS.bottom;
    const tocHead = 44;
    const tocPages: number[] = [];
    if (sections.length > 1) {
      const count = Math.ceil((sections.length + Math.ceil(tocHead / TOC_LINE)) / Math.floor(usable / TOC_LINE));
      for (let i = 0; i < count; i++) {
        newPage();
        tocPages.push(doc.bufferedPageRange().count - 1);
      }
    }
    const firstTextPage = doc.bufferedPageRange().count;

    // Chapters
    const startPage: number[] = [];
    let parent = doc.outline;
    sections.forEach((section, index) => {
      newPage();
      startPage.push(doc.bufferedPageRange().count);
      doc.addNamedDestination(`bagian-${index}`);
      const item = (section.level === 1 ? parent : doc.outline).addItem(fullTitle(section));
      if (section.level === 0) parent = item;
      doc.y = MARGINS.top + 34;
      doc.font("Serif-Bold").fontSize(17).text(section.title, { align: "center" });
      if (section.subtitle) {
        doc.moveDown(0.3);
        doc.font("Serif-Italic").fontSize(12).text(section.subtitle, { align: "center" });
      }
      doc.y += 24;
      let first = true;
      for (const b of section.blocks) {
        if (b.kind !== "text") {
          // Keep a heading together with the lines under it.
          if (doc.y > PAGE.height - MARGINS.bottom - 70) newPage();
          else if (!first) doc.y += 10;
          if (b.kind === "center") doc.y += 10;
          doc.font("Serif-Bold").fontSize(11).text(b.text, { align: b.kind === "center" ? "center" : "left" });
          doc.y += 6;
          first = true;
          continue;
        }
        doc.font("Serif").fontSize(10).text(b.text, { align: "justify", indent: first ? 0 : 16, lineGap: 2.5, paragraphGap: 3 });
        first = false;
      }
    });

    const fit = (text: string, width: number): string => {
      if (doc.widthOfString(text) <= width) return text;
      let t = text;
      while (t && doc.widthOfString(`${t}…`) > width) t = t.slice(0, -1);
      return `${t.trimEnd()}…`;
    };
    const perPage = Math.floor(usable / TOC_LINE);
    const headLines = Math.ceil(tocHead / TOC_LINE);
    tocPages.forEach((page, n) => {
      doc.switchToPage(page);
      if (n === 0) doc.font("Serif-Bold").fontSize(17).text("Daftar isi", MARGINS.left, MARGINS.top, { align: "center", lineBreak: false, width: PAGE.width - MARGINS.left - MARGINS.right });
      doc.font("Serif").fontSize(9.5);
      for (let line = n === 0 ? headLines : 0; line < perPage; line++) {
        const i = n * perPage + line - headLines;
        if (i >= sections.length) break;
        const y = MARGINS.top + line * TOC_LINE;
        const x = MARGINS.left + (sections[i].level === 1 ? 14 : 0);
        const right = PAGE.width - MARGINS.right;
        const num = String(startPage[i]);
        const numWidth = doc.widthOfString(num);
        doc.text(fit(fullTitle(sections[i]), right - x - numWidth - 14), x, y, { lineBreak: false });
        doc.text(num, right - numWidth, y, { lineBreak: false });
        doc.goTo(x, y, right - x, TOC_LINE, `bagian-${i}`);
      }
    });

    // Page numbers, the same ones a PDF reader shows.
    const total = doc.bufferedPageRange().count;
    for (let i = firstTextPage; i < total; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      const num = String(i + 1);
      doc.font("Serif").fontSize(8.5).fillColor("#555555");
      doc.text(num, (PAGE.width - doc.widthOfString(num)) / 2, PAGE.height - 38, { lineBreak: false });
      doc.fillColor("#000000");
    }
    doc.end();
  });
}

// ---------------------------------------------------------------------------
// Publish gate + publication lifecycle
// ---------------------------------------------------------------------------
export interface PublishGateResult {
  ok: boolean;
  reasons: string[];
  allChunksAccepted: boolean;
  accepted: number;
  total: number;
  qaStatus: string | null;
  qaModel: string | null;
  auditPassed: boolean;
  auditPending: number;
  auditFlagged: number;
  auditPassedCount: number;
}

export async function evaluatePublishGate(workId: number): Promise<PublishGateResult> {
  const totalRow = await one<{ n: number }>(`select count(*)::int as n from chunks where work_id = $1`, [workId]);
  const acceptedRow = await one<{ n: number }>(
    `select count(*)::int as n from chunk_submissions cs join chunks c on c.id = cs.chunk_id where c.work_id = $1 and cs.status = 'accepted'`,
    [workId],
  );
  const total = totalRow?.n ?? 0;
  const accepted = acceptedRow?.n ?? 0;
  const allChunksAccepted = total > 0 && accepted >= total;
  const qa = await one<{ status: string; model: string }>(
    `select status, model from qa_runs where work_id = $1 order by id desc limit 1`,
    [workId],
  );
  const audit = await q<{ status: string; n: number }>(
    `select status, count(*)::int as n from audit_samples where work_id = $1 group by status`,
    [workId],
  );
  const auditPending = audit.find((a) => a.status === "pending")?.n ?? 0;
  const auditFlagged = audit.find((a) => a.status === "flagged")?.n ?? 0;
  const auditPassedCount = audit.find((a) => a.status === "passed")?.n ?? 0;

  const reasons: string[] = [];
  if (total === 0) reasons.push("Belum ada teks sumber yang disiapkan untuk buku ini.");
  if (!allChunksAccepted) reasons.push(`Belum semua chunk diterjemahkan (${accepted}/${total}).`);
  if (!qa) reasons.push("QA pass belum dijalankan.");
  else if (qa.status !== "passed") reasons.push(`QA pass berstatus "${qa.status}", belum lulus.`);
  if (auditPending > 0) reasons.push(`${auditPending} sampel audit acak masih menunggu tinjauan.`);
  if (auditFlagged > 0) reasons.push(`${auditFlagged} sampel audit ditandai bermasalah.`);
  if (allChunksAccepted && qa?.status === "passed" && auditPending === 0 && auditFlagged === 0 && audit.some((a) => a.status === "passed")) {
    // auditPassedCount > 0 satisfies the audit gate
  } else if (allChunksAccepted && auditPassedCount === 0 && auditPending === 0 && auditFlagged === 0) {
    reasons.push("Belum ada sampel audit yang lulus.");
  }

  return {
    ok: reasons.length === 0,
    reasons,
    allChunksAccepted,
    accepted,
    total,
    qaStatus: qa?.status ?? null,
    qaModel: qa?.model ?? null,
    auditPassed: auditPassedCount > 0 && auditPending === 0 && auditFlagged === 0,
    auditPending,
    auditFlagged,
    auditPassedCount,
  };
}

interface BuiltFiles {
  buildHash: string;
  epubFilename: string;
  pdfFilename: string;
  epubBytes: number;
  pdfBytes: number;
  /** In the database when R2 is not set up, otherwise null. */
  epub: Buffer | null;
  pdf: Buffer | null;
  epubKey: string | null;
  pdfKey: string | null;
  credit: Record<string, unknown>;
  promptVersions: string[];
}

/** Build both files and, with R2, upload them under new keys. */
async function buildFiles(book: BookData, credit: CreditSnapshot, label: string): Promise<BuiltFiles> {
  const buildHash = computeBuildHash(book, credit);
  const epub = await buildEpub(book, credit, buildHash);
  const pdf = await buildPdf(book, credit);
  const epubFilename = `${book.work.slug}.epub`;
  const pdfFilename = `${book.work.slug}.pdf`;
  const inR2 = r2Enabled();
  const prefix = `books/${book.work.id}/${label}-${randomUUID().slice(0, 8)}`;
  const epubKey = inR2 ? `${prefix}/${epubFilename}` : null;
  const pdfKey = inR2 ? `${prefix}/${pdfFilename}` : null;
  try {
    if (epubKey) await putFile(epubKey, epub, "application/epub+zip");
    if (pdfKey) await putFile(pdfKey, pdf, "application/pdf");
  } catch (err) {
    await deleteFiles([epubKey, pdfKey]);
    throw err;
  }
  return {
    buildHash,
    epubFilename,
    pdfFilename,
    epubBytes: epub.length,
    pdfBytes: pdf.length,
    epub: inR2 ? null : epub,
    pdf: inR2 ? null : pdf,
    epubKey,
    pdfKey,
    credit: JSON.parse(creditMeta(credit)),
    promptVersions: credit.prompt_versions,
  };
}

/**
 * Make built files the public edition. Readers of the current edition never see
 * a gap: its files go only after the new ones are in place.
 */
async function storeEdition(
  workId: number,
  files: BuiltFiles,
  meta: { version: number; publishedBy: string; notes: string | null; override: boolean },
): Promise<void> {
  const old = await one<{ epub_key: string | null; pdf_key: string | null }>(`select epub_key, pdf_key from publications where work_id = $1`, [workId]);
  const snapshot = { ...files.credit, gate_override: meta.override, notes: meta.notes, built_with: "gb-build-v2" };
  await q(
    `insert into publications(work_id, version, build_hash, epub, pdf, epub_filename, pdf_filename, credit_snapshot, prompt_versions, licence, published_at, published_by, notes, epub_key, pdf_key, epub_bytes, pdf_bytes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now(), $11, $12, $13, $14, $15, $16)
     on conflict (work_id) do update set
       version = excluded.version,
       build_hash = excluded.build_hash,
       epub = excluded.epub,
       pdf = excluded.pdf,
       epub_filename = excluded.epub_filename,
       pdf_filename = excluded.pdf_filename,
       credit_snapshot = excluded.credit_snapshot,
       prompt_versions = excluded.prompt_versions,
       licence = excluded.licence,
       published_at = now(),
       published_by = excluded.published_by,
       notes = excluded.notes,
       epub_key = excluded.epub_key,
       pdf_key = excluded.pdf_key,
       epub_bytes = excluded.epub_bytes,
       pdf_bytes = excluded.pdf_bytes`,
    [
      workId,
      meta.version,
      files.buildHash,
      files.epub,
      files.pdf,
      files.epubFilename,
      files.pdfFilename,
      JSON.stringify(snapshot),
      files.promptVersions,
      LICENCE_CODE,
      meta.publishedBy,
      meta.notes,
      files.epubKey,
      files.pdfKey,
      files.epubBytes,
      files.pdfBytes,
    ],
  );
  if (old) await deleteFiles([old.epub_key, old.pdf_key]);
}

async function buildAndStore(
  book: BookData,
  credit: CreditSnapshot,
  meta: { version: number; publishedBy: string; notes: string | null; override: boolean },
): Promise<BuiltFiles> {
  const files = await buildFiles(book, credit, `v${meta.version}`);
  try {
    await storeEdition(book.work.id, files, meta);
  } catch (err) {
    await deleteFiles([files.epubKey, files.pdfKey]);
    throw err;
  }
  return files;
}

/**
 * Build a finished book ahead of time, so publishing only has to release the
 * files. Needs R2. A later check (qa_run) makes the draft stale.
 */
export async function buildDraft(workId: number): Promise<void> {
  if (!r2Enabled()) throw new Error("Membuat berkas lebih dulu memerlukan R2.");
  const qa = await one<{ id: number }>(`select id from qa_runs where work_id = $1 order by id desc limit 1`, [workId]);
  const book = await getAssembledBook(workId);
  if (!qa || !book || book.missingChunks.length) throw new Error("Buku belum selesai diterjemahkan atau diperiksa.");
  const files = await buildFiles(book, await computeCreditSnapshot(workId), "draf");
  try {
    const old = await one<{ epub_key: string; pdf_key: string }>(`select epub_key, pdf_key from book_drafts where work_id = $1`, [workId]);
    await q(
      `insert into book_drafts(work_id, qa_run_id, build_hash, epub_key, pdf_key, epub_bytes, pdf_bytes, epub_filename, pdf_filename, credit_snapshot, prompt_versions)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       on conflict (work_id) do update set
         qa_run_id = excluded.qa_run_id, build_hash = excluded.build_hash, epub_key = excluded.epub_key, pdf_key = excluded.pdf_key,
         epub_bytes = excluded.epub_bytes, pdf_bytes = excluded.pdf_bytes, epub_filename = excluded.epub_filename, pdf_filename = excluded.pdf_filename,
         credit_snapshot = excluded.credit_snapshot, prompt_versions = excluded.prompt_versions, created_at = now()`,
      [workId, qa.id, files.buildHash, files.epubKey, files.pdfKey, files.epubBytes, files.pdfBytes, files.epubFilename, files.pdfFilename, JSON.stringify(files.credit), files.promptVersions],
    );
    if (old) await deleteFiles([old.epub_key, old.pdf_key]);
  } catch (err) {
    await deleteFiles([files.epubKey, files.pdfKey]);
    throw err;
  }
}

/** Take the prepared files of a book, if they belong to its latest check. */
async function takeDraft(workId: number): Promise<BuiltFiles | null> {
  const d = await one<{
    build_hash: string; epub_key: string; pdf_key: string; epub_bytes: number; pdf_bytes: number;
    epub_filename: string; pdf_filename: string; credit_snapshot: Record<string, unknown>; prompt_versions: string[];
  }>(
    `delete from book_drafts where work_id = $1 and qa_run_id = (select max(id) from qa_runs where work_id = $1) returning *`,
    [workId],
  );
  if (!d) return null;
  return {
    buildHash: d.build_hash, epubFilename: d.epub_filename, pdfFilename: d.pdf_filename, epubBytes: d.epub_bytes, pdfBytes: d.pdf_bytes,
    epub: null, pdf: null, epubKey: d.epub_key, pdfKey: d.pdf_key, credit: d.credit_snapshot, promptVersions: d.prompt_versions,
  };
}

export type PublishResult =
  | { ok: true; buildHash: string; version: number; override: boolean; bytes: { epub: number; pdf: number } }
  | { ok: false; error: string; reasons: string[] };

export async function publishWork(
  workId: number,
  opts: { override?: boolean; by: string; notes?: string | null },
): Promise<PublishResult> {
  const override = Boolean(opts.override);
  const gate = await evaluatePublishGate(workId);
  if (!gate.ok && !override) {
    return { ok: false, error: "publish_gate_failed", reasons: gate.reasons };
  }
  if (override && !(opts.notes || "").trim()) {
    return { ok: false, error: "notes_required", reasons: ["Override manual wajib menyertakan catatan alasan."] };
  }
  if (!gate.allChunksAccepted) {
    return { ok: false, error: "incomplete", reasons: ["Buku belum selesai diterjemahkan; override pun tidak cukup."] };
  }
  const prev = await one<{ version: number }>(`select version from publications where work_id = $1`, [workId]);
  const version = (prev?.version ?? 0) + 1;
  const meta = { version, publishedBy: opts.by, notes: opts.notes ?? null, override: override && !gate.ok };
  let built = await takeDraft(workId);
  if (built) {
    try {
      await storeEdition(workId, built, meta);
    } catch (err) {
      await deleteFiles([built.epubKey, built.pdfKey]);
      throw err;
    }
  } else if (heavyWorkElsewhere()) {
    await queueJob("build", workId);
    return { ok: false, error: "building", reasons: ["Berkas EPUB/PDF sedang dibuat. Coba terbitkan lagi beberapa menit lagi."] };
  } else {
    const book = await getAssembledBook(workId);
    if (!book) return { ok: false, error: "not_found", reasons: ["Buku tidak ditemukan."] };
    built = await buildAndStore(book, await computeCreditSnapshot(workId), meta);
  }
  await q(`update works set status = 'published', updated_at = now() where id = $1`, [workId]);
  await q(`insert into work_events(work_id, type, data) values ($1,'published',$2)`, [
    workId,
    JSON.stringify({
      version,
      build_hash: built.buildHash,
      by: opts.by,
      override: override && !gate.ok,
      notes: opts.notes ?? null,
      gate_reasons: gate.reasons,
      credit_line: built.credit.credit_line ?? null,
    }),
  ]);
  return { ok: true, buildHash: built.buildHash, version, override: override && !gate.ok, bytes: { epub: built.epubBytes, pdf: built.pdfBytes } };
}

export async function rebuildPublication(workId: number, by: string): Promise<PublishResult> {
  const existing = await one<{ version: number; notes: string | null; override: boolean | null }>(`select version, notes, (credit_snapshot->>'gate_override')::boolean as override from publications where work_id = $1`, [workId]);
  if (!existing) return { ok: false, error: "not_published", reasons: ["Buku belum diterbitkan."] };
  const book = await getAssembledBook(workId);
  if (!book) return { ok: false, error: "not_found", reasons: ["Buku tidak ditemukan."] };
  if (book.missingChunks.length) return { ok: false, error: "incomplete", reasons: ["Ada chunk yang belum diterjemahkan."] };
  const credit = await computeCreditSnapshot(workId);
  const version = existing.version + 1;
  const built = await buildAndStore(book, credit, { version, publishedBy: by, notes: existing.notes, override: Boolean(existing.override) });
  await q(`insert into work_events(work_id, type, data) values ($1,'rebuilt',$2)`, [workId, JSON.stringify({ version, build_hash: built.buildHash, by })]);
  return { ok: true, buildHash: built.buildHash, version, override: false, bytes: { epub: built.epubBytes, pdf: built.pdfBytes } };
}

export async function unpublishWork(workId: number, by: string, reason?: string): Promise<{ ok: boolean; filesLeft: string[] }> {
  const existing = await one<{ version: number; epub_key: string | null; pdf_key: string | null }>(
    `delete from publications where work_id = $1 returning version, epub_key, pdf_key`,
    [workId],
  );
  if (!existing) return { ok: false, filesLeft: [] };
  // The row is gone, so downloads have already stopped even if R2 is unreachable.
  const filesLeft = await deleteFiles([existing.epub_key, existing.pdf_key]);
  await q(`update works set status = 'qa', updated_at = now() where id = $1`, [workId]);
  await q(`insert into work_events(work_id, type, data) values ($1,'unpublished',$2)`, [workId, JSON.stringify({ version: existing.version, by, reason: reason ?? null, ...(filesLeft.length ? { r2_files_left: filesLeft } : {}) })]);
  return { ok: true, filesLeft };
}

export async function getPublication(workId: number) {
  return one<{
    id: number;
    work_id: number;
    version: number;
    build_hash: string;
    epub_key: string | null;
    pdf_key: string | null;
    epub_bytes: number;
    pdf_bytes: number;
    epub_filename: string;
    pdf_filename: string;
    credit_snapshot: CreditSnapshot & { gate_override?: boolean; notes?: string | null };
    prompt_versions: string[];
    licence: string;
    published_at: string;
    published_by: string;
    notes: string | null;
  }>(
    `select id, work_id, version, build_hash, epub_key, pdf_key,
            coalesce(epub_bytes, octet_length(epub)) as epub_bytes, coalesce(pdf_bytes, octet_length(pdf)) as pdf_bytes,
            epub_filename, pdf_filename, credit_snapshot, prompt_versions, licence, published_at, published_by, notes
       from publications where work_id = $1`,
    [workId],
  );
}

/** The file itself, streamed from R2 or read from the database. */
export async function openPublicationFile(
  pub: { work_id: number; epub_key: string | null; pdf_key: string | null },
  format: "epub" | "pdf",
): Promise<ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>> {
  const key = format === "epub" ? pub.epub_key : pub.pdf_key;
  if (key) return getFile(key);
  const row = await one<{ data: unknown }>(`select ${format === "epub" ? "epub" : "pdf"} as data from publications where work_id = $1`, [pub.work_id]);
  if (!row?.data) throw new Error("Berkas tidak ada di database.");
  return new Uint8Array(toBuffer(row.data));
}

export function toBuffer(v: unknown): Buffer {
  if (Buffer.isBuffer(v)) return v;
  if (v instanceof Uint8Array) return Buffer.from(v);
  if (typeof v === "string") {
    // Some drivers return bytea as a Postgres hex string ("\\x...").
    if (v.startsWith("\\x")) return Buffer.from(v.slice(2), "hex");
    return Buffer.from(v, "binary");
  }
  return Buffer.from(v as ArrayBuffer);
}
