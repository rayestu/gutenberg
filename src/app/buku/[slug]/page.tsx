import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getWorkCardBySlug, getWorkRightsAudit } from "@/lib/catalogue";
import { one } from "@/lib/db";
import { ProgressBar, StatusBadge, ProgressMini } from "@/components/BookBits";
import { BookCover } from "@/components/BookCover";
import { estimateWork, formatDateId, formatNumber, relativeDuration } from "@/lib/format";
import { CTA_LABEL, LICENCE_CODE, LICENCE_NAME, LICENCE_SUMMARY, LICENCE_URL, RIGHTS_RULE_LABEL } from "@/lib/config";
import { genreName } from "@/lib/genres";

export const dynamic = "force-dynamic";

type Params = { slug: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const card = await getWorkCardBySlug(slug);
  if (!card) return { title: "Buku tidak ditemukan" };
  const title = card.officialTitle || card.title;
  return {
    title,
    description: card.description?.slice(0, 160) || `${title} karya ${card.author} dalam terjemahan Bahasa Indonesia.`,
  };
}

export default async function BookDetailPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const card = await getWorkCardBySlug(slug);
  if (!card) notFound();

  const [audit, pubMeta] = await Promise.all([
    getWorkRightsAudit(card.id),
    one<{
      version: number;
      build_hash: string;
      published_at: string;
      epub_filename: string;
      pdf_filename: string;
      epub_bytes: number;
      pdf_bytes: number;
      credit_snapshot: any;
      prompt_versions: string[];
      licence: string;
      notes: string | null;
    }>(
      `select version, build_hash, published_at, epub_filename, pdf_filename,
              octet_length(epub)::int as epub_bytes, octet_length(pdf)::int as pdf_bytes,
              credit_snapshot, prompt_versions, licence, notes
         from publications where work_id = $1`,
      [card.id],
    ),
  ]);

  const check = audit.checks[0];
  const displayTitle = card.officialTitle || card.title;
  const eligible = card.rightsStatus === "eligible";
  const est = estimateWork(card.chunkCount);
  const inProgress = card.status === "claimed" || card.status === "in_progress" || card.status === "qa";
  const leaseMs = card.leaseExpiresAt ? new Date(card.leaseExpiresAt).getTime() - Date.now() : 0;
  const snap = pubMeta?.credit_snapshot as any;

  return (
    <div className="container">
      <div className="book-detail">
        <div className="detail-grid">
          <div>
            <div className="detail-hero">
              <BookCover
                id={card.id}
                title={displayTitle}
                author={card.author}
                primaryGenre={card.primaryGenre}
                size="lg"
                decorative={false}
              />
              <div className="detail-hero-body">
                <h1>{displayTitle}</h1>
                {card.officialTitle ? <p className="orig-title">Judul asli: {card.title}</p> : null}
                <p className="byline">{card.author}</p>
                <p className="small muted" style={{ marginBottom: 12 }}>
                  {card.issuedYear ? `${card.issuedYear} · ` : ""}
                  {card.primaryGenre ? (
                    <>
                      <Link href={`/katalog?genre=${card.primaryGenre}`}>{genreName(card.primaryGenre)}</Link> ·{" "}
                    </>
                  ) : null}
                  {card.wordCount ? `${formatNumber(card.wordCount)} kata sumber · ` : ""}
                  {card.chunkCount ? `${card.chunkCount} bagian (chunk)` : "teks sumber sedang disiapkan"}
                </p>
                <p className="description" style={{ marginBottom: 0 }}>
                  {card.description ||
                    "Belum ada deskripsi editorial untuk buku ini. Lihat metadata di samping untuk sumber dan status hak ciptanya."}
                </p>
              </div>
            </div>

            {/* Action area */}
            {card.status === "published" && pubMeta ? (
              <div className="action-box">
                <h2>Unduh gratis</h2>
                <p className="small muted" style={{ marginBottom: 8 }}>
                  Untuk e-reader atau aplikasi baca (Kindle, Kobo, Apple Books, Calibre, dll.). Label jujur: terjemahan
                  otomatis oleh AI + pemeriksaan kualitas otomatis, belum disunting manusia.
                </p>
                <div className="dl-primary-card">
                  <div>
                    <strong>EPUB</strong>{" "}
                    <span className="dl-rec">★ Direkomendasikan untuk kebanyakan perangkat</span>
                    <div className="small muted">{formatNumber(Math.round(pubMeta.epub_bytes / 1024))} KB · HP, tablet, e-reader</div>
                  </div>
                  <a className="btn" href={`/api/download/${card.slug}/epub`}>
                    Unduh EPUB
                  </a>
                </div>
                <div className="dl-secondary-row">
                  <div>
                    <strong>PDF</strong>{" "}
                    <span className="small muted">· {formatNumber(Math.round(pubMeta.pdf_bytes / 1024))} KB · komputer atau cetak</span>
                  </div>
                  <a className="btn btn-secondary btn-small" href={`/api/download/${card.slug}/pdf`}>
                    Unduh PDF
                  </a>
                </div>
                <div className="credit-preview">
                  <div className="cp-kicker">Halaman depan buku ini</div>
                  <div className="cp-line">
                    &ldquo;Terjemahan disupport oleh {snap?.finisher?.display_name ?? card.creditName ?? "-"}.&rdquo;
                  </div>
                  {Array.isArray(snap?.co_supporters) && snap.co_supporters.length > 0 ? (
                    <p className="cp-sub" style={{ marginBottom: 3 }}>
                      Pendukung bersama:{" "}
                      {snap.co_supporters.map((c: any) => `${c.display_name} (${Math.round(c.pct * 100)}%)`).join(", ")}
                    </p>
                  ) : null}
                  <p className="cp-sub">
                    {snap?.model_line ?? card.modelLine ?? `Diterjemahkan tanpa informasi model · QA: ${snap?.qa_model ?? "-"}`}
                  </p>
                </div>
                <p className="small muted mb0">
                  Edisi ke-{pubMeta.version} · diperbarui {formatDateId(pubMeta.published_at)} · kode verifikasi berkas{" "}
                  <code>{pubMeta.build_hash.slice(0, 12)}</code> · lisensi {LICENCE_CODE}.
                </p>
              </div>
            ) : null}

            {card.status === "available" && eligible ? (
              <div className="action-box">
                <h2>Buku ini belum diterjemahkan</h2>
                <p style={{ marginBottom: 8 }}>
                  Panjang ± {formatNumber(card.wordCount ?? 0)} kata sumber (dibagi menjadi {est.chunks} bagian kecil/chunk,
                  estimasi {est.tokensLabel}). Perkiraan waktu di Claude: {est.timeLabel}. Siapa pun boleh mengambil — tidak
                  perlu akun.
                </p>
                <div className="credit-preview">
                  <div className="cp-kicker">Begini namamu tampil di halaman depan</div>
                  <div className="cp-line">&ldquo;Terjemahan disupport oleh namamu.&rdquo;</div>
                  <p className="cp-sub">Model penerjemah tercatat otomatis saat bagian buku dikirim · tanpa biaya · tanpa unggah EPUB</p>
                </div>
                <div className="download-row">
                  <Link className="btn btn-big" href={`/patungan?buku=${card.id}`}>
                    {CTA_LABEL} buku ini
                  </Link>
                  <Link className="btn btn-secondary btn-big" href="/katalog?status=tersedia">
                    Pilih beberapa di katalog
                  </Link>
                </div>
                <p className="small muted" style={{ marginTop: 8, marginBottom: 0 }}>
                  Setelah diambil (diklaim), bagian pertama harus masuk dalam 2 jam. Tiap bagian yang diterima memperpanjang
                  batas waktu 12 jam, dengan batas maksimal 7 hari per buku.
                </p>
              </div>
            ) : null}

            {inProgress ? (
              <div className="action-box amber">
                <h2>
                  {card.status === "qa"
                    ? "Menunggu pemeriksaan kualitas & terbit"
                    : `Sedang diterjemahkan oleh ${card.worker ?? "kontributor lain"}`}
                </h2>
                <ProgressBar
                  value={card.acceptedChunks}
                  max={card.chunkCount ?? Math.max(1, card.acceptedChunks)}
                  label={`${card.acceptedChunks} dari ${card.chunkCount ?? "?"} bagian selesai`}
                />
                {card.status !== "qa" && leaseMs > 0 ? (
                  <p className="small muted">
                    Batas waktu klaim tersisa sekitar {relativeDuration(leaseMs)}. Jika habis, buku kembali tersedia dan
                    penyokong berikutnya melanjutkan dari bagian terakhir — progres yang sudah tersimpan tidak hilang.
                  </p>
                ) : null}
                {card.status === "qa" ? (
                  <p className="small muted mb0">
                    Semua bagian buku sudah diterjemahkan. Buku sedang melewati pemeriksaan kualitas otomatis (QA) sebelum
                    terbit; nama penyokong ditampilkan setelah terbit.
                  </p>
                ) : (
                  <p className="small muted mb0">
                    Buku yang sedang dikerjakan tidak bisa dipilih. Lihat{" "}
                    <Link href="/katalog?status=tersedia">buku lain yang tersedia</Link>.
                  </p>
                )}
              </div>
            ) : null}

            {!eligible ? (
              <div className="callout">
                <h3>{card.statusLabel}</h3>
                <p style={{ marginBottom: 4 }}>
                  Buku ini belum bisa diklaim karena status hak ciptanya belum lolos filter otomatis.
                </p>
                {card.rightsReason ? <p className="small mb0">Alasan: {card.rightsReason}</p> : null}
              </div>
            ) : null}

            {/* Tentang edisi ini */}
            {card.status === "published" && pubMeta ? (
              <div className="section">
                <h2 className="section-title">Tentang edisi ini</h2>
                <p className="small">
                  Halaman ini menjelaskan asal-usul dan siapa yang bertanggung jawab atas edisi. Informasi yang sama tercantum
                  di dalam EPUB dan PDF.
                </p>
                <table className="meta-table">
                  <tbody>
                    <tr>
                      <th>Judul asli</th>
                      <td>{card.title}</td>
                    </tr>
                    <tr>
                      <th>Judul edisi Indonesia</th>
                      <td>
                        {card.officialTitle ? (
                          <>
                            {card.officialTitle}
                            {snap?.official_title?.source ? ` (sumber: ${snap.official_title.source})` : ""}
                          </>
                        ) : (
                          "Belum ada judul resmi yang terverifikasi; judul asli dipakai."
                        )}
                      </td>
                    </tr>
                    <tr>
                      <th>Penulis</th>
                      <td>{card.author}</td>
                    </tr>
                    <tr>
                      <th>Sumber teks</th>
                      <td>
                        <a href={`https://www.gutenberg.org/ebooks/${card.gutenbergId}`} rel="noopener noreferrer" target="_blank">
                          Project Gutenberg ebook #{card.gutenbergId}
                        </a>{" "}
                        (domain publik). Header, footer, lisensi, dan merek Project Gutenberg dihapus.
                      </td>
                    </tr>
                    <tr>
                      <th>Penerjemahan</th>
                      <td>Terjemahan otomatis oleh model AI yang dilaporkan kontributor, bukan terjemahan manusia.</td>
                    </tr>
                    <tr>
                      <th>Model penerjemah &amp; pemeriksaan</th>
                      <td>{snap?.model_line ?? "-"}</td>
                    </tr>
                    <tr>
                      <th>Rincian model</th>
                      <td>
                        <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
                          {(snap?.models ?? []).map((m: any, i: number) => (
                            <li key={i}>
                              {m.model ?? "model tidak dilaporkan"}
                              {m.provider ? ` (${m.provider})` : ""} — {m.chunks} bagian, lewat {m.route === "github" ? "GitHub" : "MCP"}
                            </li>
                          ))}
                          {!snap?.models?.length ? <li>Tidak ada informasi model.</li> : null}
                        </ul>
                      </td>
                    </tr>
                    <tr>
                      <th>Pemeriksa kualitas (QA)</th>
                      <td>{snap?.qa_model ?? "-"}</td>
                    </tr>
                    <tr>
                      <th>Versi instruksi (prompt)</th>
                      <td>{(pubMeta.prompt_versions || []).join(", ") || "-"}</td>
                    </tr>
                    <tr>
                      <th>Kontributor</th>
                      <td>
                        <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
                          {(snap?.contributors ?? []).map((c: any) => (
                            <li key={c.user_id}>
                              {c.display_name} — {c.chunks} bagian ({Math.round(c.pct * 100)}%)
                            </li>
                          ))}
                        </ul>
                        <span className="small muted">
                          Penyokong sebelumnya dicantumkan sebagai pendukung bersama bila menyelesaikan minimal{" "}
                          {Math.round((snap?.threshold ?? 0.2) * 100)}% bagian buku.
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <th>Lisensi terjemahan</th>
                      <td>
                        <a href={LICENCE_URL} rel="noopener noreferrer" target="_blank">
                          {LICENCE_NAME}
                        </a>
                      </td>
                    </tr>
                    <tr>
                      <th>Status hak cipta</th>
                      <td>
                        Teks sumber berstatus domain publik di Indonesia: {RIGHTS_RULE_LABEL}
                        {check ? ` (tahun terbit ${check.publication_year}, penulis wafat paling lambat ${check.max_death_year ?? card.issuedYear ?? "?"})` : ""}.
                      </td>
                    </tr>
                    <tr>
                      <th>Belum disunting manusia</th>
                      <td>
                        QA dijalankan otomatis. Laporkan kesalahan terjemahan agar bisa ditinjau admin
                        {pubMeta.notes ? ` · catatan penerbitan: ${pubMeta.notes}` : ""}.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>

          {/* Sidebar */}
          <aside>
            <div className="side-box">
              <h2>Status</h2>
              <p style={{ marginBottom: 6 }}>
                <StatusBadge status={card.status} label={card.statusLabel} />
              </p>
              {card.status === "published" && card.creditLine ? (
                <p className="small" style={{ marginBottom: 6 }}>
                  {card.creditLine}
                </p>
              ) : null}
              {inProgress && card.worker ? (
                <div className="small" style={{ marginBottom: 6 }}>
                  oleh <strong>{card.worker}</strong>
                  <ProgressMini card={card} />
                </div>
              ) : null}
              {card.status === "available" && eligible ? (
                <p className="small muted" style={{ marginBottom: 6 }}>
                  Terjemahan disupport oleh: belum ada — support penerjemahan buku ini
                </p>
              ) : null}
              {card.status === "available" && eligible ? (
                <Link className="btn btn-small" href={`/patungan?buku=${card.id}`}>
                  {CTA_LABEL}
                </Link>
              ) : null}
            </div>

            <div className="side-box">
              <h2>Rincian buku</h2>
              <table className="meta-table">
                <tbody>
                  <tr>
                    <th>Judul asli</th>
                    <td>{card.title}</td>
                  </tr>
                  {card.officialTitle ? (
                    <tr>
                      <th>Judul Indonesia</th>
                      <td>{card.officialTitle}</td>
                    </tr>
                  ) : null}
                  <tr>
                    <th>Penulis</th>
                    <td>{card.author}</td>
                  </tr>
                  <tr>
                    <th>Genre</th>
                    <td>
                      {card.genres.length
                        ? card.genres.map((g, i) => (
                            <span key={g}>
                              {i > 0 ? ", " : ""}
                              <Link href={`/katalog?genre=${g}`}>{genreName(g)}</Link>
                            </span>
                          ))
                        : "-"}
                    </td>
                  </tr>
                  <tr>
                    <th>Tahun</th>
                    <td>{card.issuedYear ?? "-"}</td>
                  </tr>
                  <tr>
                    <th>Sumber</th>
                    <td>
                      {card.gutenbergId ? (
                        <a href={`https://www.gutenberg.org/ebooks/${card.gutenbergId}`} rel="noopener noreferrer" target="_blank">
                          Project Gutenberg #{card.gutenbergId}
                        </a>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th>Panjang</th>
                    <td>
                      {card.wordCount ? `${formatNumber(card.wordCount)} kata` : "belum dihitung"}
                      {card.chunkCount ? ` · ${card.chunkCount} bagian` : ""}
                      {card.tokenEstimate ? ` · ± ${formatNumber(card.tokenEstimate)} token` : ""}
                    </td>
                  </tr>
                  <tr>
                    <th>Status hak cipta</th>
                    <td>
                      {card.rightsStatus === "eligible"
                        ? "Lolos filter (domain publik di Indonesia)"
                        : card.rightsStatus === "ineligible"
                          ? "Tidak lolos filter"
                          : "Menunggu tinjauan"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="side-box">
              <h2>Hak cipta &amp; lisensi</h2>
              <p className="small">
                <strong>Aturan:</strong> {RIGHTS_RULE_LABEL}. Tahun ini {new Date().getFullYear()}: penulis harus wafat paling
                lambat {new Date().getFullYear() - 71}.
              </p>
              {check ? (
                <p className="small">
                  <strong>Teks sumber:</strong> terbit {check.publication_year}.{" "}
                  {check.creators?.slice(0, 4).map((c: any, i: number) => (
                    <span key={i}>
                      {i > 0 ? "; " : ""}
                      {c.name}
                      {c.role && c.role !== "author" ? ` [${c.role}]` : ""}
                      {c.deathYear != null ? ` (wafat ${c.deathYear})` : c.deathKnown === false ? " (tahun wafat tidak diketahui)" : ""}
                    </span>
                  ))}
                </p>
              ) : null}
              <p className="small mb0">
                <strong>Lisensi terjemahan:</strong>{" "}
                <a href={LICENCE_URL} rel="noopener noreferrer" target="_blank">
                  {LICENCE_CODE}
                </a>{" "}
                — {LICENCE_SUMMARY}
              </p>
            </div>

            {card.status === "published" && card.creditName ? (
              <div className="side-box">
                <h2>Kredit</h2>
                <p style={{ marginBottom: 4 }}>
                  <strong>Terjemahan disupport oleh {snap?.finisher?.display_name ?? card.creditName}</strong>
                </p>
                {Array.isArray(snap?.co_supporters) && snap.co_supporters.length ? (
                  <p className="small" style={{ marginBottom: 4 }}>
                    Pendukung bersama (co-supporter):{" "}
                    {snap.co_supporters.map((c: any) => `${c.display_name} (${Math.round(c.pct * 100)}%)`).join(", ")}
                  </p>
                ) : null}
                <p className="small muted mb0">Diberikan setelah buku selesai diperiksa dan resmi terbit.</p>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
