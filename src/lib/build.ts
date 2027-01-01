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
import { APP_NAME, CREDIT_PREFIX, LICENCE_CODE, LICENCE_NAME, LICENCE_URL, QA_LOCAL_MODEL } from "./config";
import { heavyWorkElsewhere, queueJob } from "./jobs";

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

function chapterTitle(chunk: { heading: string | null; index: number }): string {
  return chunk.heading || `Bagian ${chunk.index + 1}`;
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
    schema: "gb-build-v1",
    title: displayTitle(book),
    original_title: book.work.title,
    author: book.work.author,
    gutenberg_id: book.work.gutenbergId,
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
h2.chapter-title { font-size: 1.35em; margin: 1.4em 0 0.9em; text-align: center; }
p { margin: 0; text-indent: 1.4em; text-align: justify; }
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

function xhtmlPage(title: string, body: string, extraNs = ""): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml"${extraNs} xml:lang="id" lang="id">
<head>
<meta charset="utf-8"/>
<title>${xmlEscape(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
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
<p class="book-note">Terjemahan otomatis (machine translation) &middot; Edisi ${xmlEscape(LICENCE_CODE)}</p>`,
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
<p class="meta">Lisensi terjemahan: ${xmlEscape(LICENCE_NAME)} &mdash; ${xmlEscape(LICENCE_URL)}</p>
<p class="small">Kredit ini diberikan setelah buku melewati validasi, QA, dan gerbang penerbitan.</p>`,
  });

  const contrib = credit.contributors
    .map((c) => `<li>${xmlEscape(c.display_name)} &mdash; ${c.chunks} bagian (${Math.round(c.pct * 100)}%)</li>`)
    .join("\n");
  const modelRows = credit.models
    .map(
      (m) =>
        `<li>${xmlEscape(m.model ?? "model tidak dilaporkan")}${m.provider ? ` (${xmlEscape(m.provider)})` : ""} &mdash; ${m.chunks} bagian, rute ${xmlEscape(m.route)}</li>`,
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

function renderChapterXhtml(book: BookData, chunk: BookData["chunks"][number]): { id: string; file: string; title: string; body: string } {
  const parts: string[] = [`<h2 class="chapter-title">${xmlEscape(chapterTitle(chunk))}</h2>`];
  let prevWasParagraph = false;
  for (const p of chunk.paragraphs) {
    if (p.heading) {
      parts.push(`<p class="heading">${xmlEscape(p.translated).replace(/\n/g, "<br/>")}</p>`);
      prevWasParagraph = false;
      continue;
    }
    const cls = prevWasParagraph ? "" : ' class="first"';
    parts.push(`<p${cls}>${xmlEscape(p.translated).replace(/\n/g, "<br/>")}</p>`);
    prevWasParagraph = true;
  }
  return {
    id: `chapter-${String(chunk.index + 1).padStart(3, "0")}`,
    file: `chapter-${String(chunk.index + 1).padStart(3, "0")}.xhtml`,
    title: chapterTitle(chunk),
    body: parts.join("\n"),
  };
}

export async function buildEpub(book: BookData, credit: CreditSnapshot, buildHash: string): Promise<Buffer> {
  const title = displayTitle(book);
  const author = displayAuthor(book.work.author);
  const front = renderFrontMatterXhtml(book, credit);
  const chapters = book.chunks.map((c) => renderChapterXhtml(book, c));
  const pages = [...front, ...chapters];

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
  zip.file("OEBPS/style.css", EPUB_CSS, { date: FIXED_DATE, createFolders: false });

  const manifestItems = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `    <item id="css" href="style.css" media-type="text/css"/>`,
    ...pages.map((p) => `    <item id="${p.id}" href="${p.file}" media-type="application/xhtml+xml"/>`),
  ].join("\n");
  const spineItems = pages.map((p) => `    <itemref idref="${p.id}"/>`).join("\n");

  const modelsMeta = credit.models
    .map((m) => `    <meta property="gb:translator-model">${xmlEscape(`${m.model ?? "tidak dilaporkan"}${m.provider ? ` (${m.provider})` : ""} via ${m.route}, ${m.chunks} bagian`)}</meta>`)
    .join("\n");

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="id">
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
</package>
`;
  zip.file("OEBPS/content.opf", opf, { date: FIXED_DATE, createFolders: false });

  const navList = pages
    .filter((p) => !["titlepage", "creditpage", "aboutpage"].includes(p.id))
    .map((p) => `      <li><a href="${p.file}">${xmlEscape(p.title)}</a></li>`)
    .join("\n");
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="id" lang="id">
<head><meta charset="utf-8"/><title>Daftar isi</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Daftar isi</h1>
    <ol>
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

  const navPoints = pages
    .map(
      (p, i) => `    <navPoint id="np-${i + 1}" playOrder="${i + 1}">
      <navLabel><text>${xmlEscape(p.title)}</text></navLabel>
      <content src="${p.file}"/>
    </navPoint>`,
    )
    .join("\n");
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="id">
  <head>
    <meta name="dtb:uid" content="${deterministicUuid(buildHash)}"/>
    <meta name="dtb:depth" content="1"/>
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
export function buildPdf(book: BookData, credit: CreditSnapshot): Promise<Buffer> {
  const title = displayTitle(book);
  const author = displayAuthor(book.work.author);
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 72, bottom: 72, left: 76, right: 76 },
      bufferPages: false,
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

    // Title page
    doc.moveDown(8);
    doc.font("Helvetica-Bold").fontSize(26).text(title, { align: "center" });
    doc.moveDown(1);
    doc.font("Helvetica-Oblique").fontSize(15).text(author, { align: "center" });
    doc.moveDown(4);
    doc.font("Helvetica").fontSize(11).fillColor("#444444").text("Terjemahan Bahasa Indonesia", { align: "center" });
    doc.text("Terjemahan otomatis (machine translation)", { align: "center" });
    doc.text(`Lisensi ${LICENCE_CODE}`, { align: "center" });
    doc.fillColor("#000000");

    // Credit page
    doc.addPage();
    doc.font("Helvetica-Bold").fontSize(16).text("Kredit", { align: "center" });
    doc.moveDown(1.5);
    doc.font("Helvetica-Bold").fontSize(13).text(credit.credit_line, { align: "center" });
    for (const c of credit.co_supporters) {
      doc.text(`${CREDIT_PREFIX} ${c.display_name}`, { align: "center" });
    }
    doc.moveDown(1.5);
    doc.font("Helvetica").fontSize(10).text(credit.model_line, { align: "center" });
    doc.moveDown(0.5);
    doc.text(`Lisensi terjemahan: ${LICENCE_NAME}`, { align: "center" });
    doc.fontSize(9).fillColor("#444444").text(LICENCE_URL, { align: "center", link: LICENCE_URL });
    doc.fillColor("#000000");

    // About this edition
    doc.addPage();
    doc.font("Helvetica-Bold").fontSize(17).text("Tentang edisi ini");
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
      doc.font("Helvetica-Bold").fontSize(10).text(k);
      doc.font("Helvetica").fontSize(10.5).text(v, { align: "left" });
      doc.moveDown(0.55);
    }
    doc.font("Helvetica-Oblique").fontSize(9).fillColor("#444444").text(`Dibangun otomatis oleh ${APP_NAME}. Kualitas terjemahan otomatis dapat berbeda-beda.`);
    doc.fillColor("#000000");

    // Chapters
    for (const chunk of book.chunks) {
      doc.addPage();
      doc.font("Helvetica-Bold").fontSize(17).text(chapterTitle(chunk), { align: "center" });
      doc.moveDown(1.1);
      let first = true;
      for (const p of chunk.paragraphs) {
        if (p.heading) {
          doc.font("Helvetica-Bold").fontSize(12).text(p.translated, { align: "left" });
          doc.moveDown(0.5);
          first = true;
          continue;
        }
        doc.font("Helvetica").fontSize(11);
        doc.text(p.translated, {
          align: "justify",
          indent: first ? 0 : 18,
          lineGap: 2.2,
          paragraphGap: 5,
        });
        first = false;
      }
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
  const snapshot = { ...files.credit, gate_override: meta.override, notes: meta.notes, built_with: "gb-build-v1" };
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
  const existing = await one<{ version: number; notes: string | null }>(`select version, notes from publications where work_id = $1`, [workId]);
  if (!existing) return { ok: false, error: "not_published", reasons: ["Buku belum diterbitkan."] };
  const book = await getAssembledBook(workId);
  if (!book) return { ok: false, error: "not_found", reasons: ["Buku tidak ditemukan."] };
  if (book.missingChunks.length) return { ok: false, error: "incomplete", reasons: ["Ada chunk yang belum diterjemahkan."] };
  const credit = await computeCreditSnapshot(workId);
  const version = existing.version + 1;
  const built = await buildAndStore(book, credit, { version, publishedBy: by, notes: existing.notes, override: false });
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
