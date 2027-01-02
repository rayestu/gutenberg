import Link from "@/components/Link";
import { getGenreCounts, getStats, listCuratedQueue, listPopularPublished, searchCatalogue } from "@/lib/catalogue";
import { ProgressBar, StatusBadge } from "@/components/BookBits";
import { BookCover } from "@/components/BookCover";
import { estimateWork, formatNumber } from "@/lib/format";
import { CTA_LABEL } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [stats, popular, queue, genres, nusantara] = await Promise.all([
    getStats(),
    listPopularPublished(6),
    listCuratedQueue(6),
    getGenreCounts(),
    searchCatalogue({ collection: "nusantara", perPage: 6 }),
  ]);

  return (
    <>
      <section className="hero">
        <div className="container">
          <h1>Buku klasik dunia, gratis, dalam Bahasa Indonesia.</h1>
          <p className="lead">
            Novel, dongeng, filsafat, sejarah, dan sains dari Project Gutenberg yang sudah bebas hak cipta di Indonesia.
            Kontributor menerjemahkannya bersama asisten AI mereka; siapa pun boleh mengunduh dan membacanya gratis.
            {stats.published === 0 ? " Buku pertama sedang dikerjakan." : ""}
          </p>
          <form className="searchbar" action="/katalog" method="get" role="search">
            <label htmlFor="hero-q" className="skip">
              Cari judul atau penulis
            </label>
            <input id="hero-q" name="q" type="search" placeholder="Cari judul atau penulis — mis. Sherlock atau Austen" autoComplete="off" />
            <button className="btn" type="submit">
              Cari buku
            </button>
          </form>
          <p className="search-hint">Bisa dengan judul asli atau judul Indonesia.</p>
          <div className="hero-actions">
            <Link className="btn btn-big" href="/patungan">
              {CTA_LABEL}
            </Link>
            <Link className="btn btn-secondary btn-big" href="/katalog">
              Jelajahi katalog
            </Link>
          </div>
        </div>
      </section>

      <div className="container">
        <div className="section">
          <ProgressBar
            value={stats.curatedPublished}
            max={stats.curated || 100}
            label={`Gelombang pertama: ${stats.curatedPublished} dari ${stats.curated || 100} buku pilihan terbit`}
          />
          <ul className="stat-line">
            <li><strong>{formatNumber(stats.published)}</strong> sudah terbit</li>
            <li><strong>{formatNumber(stats.inProgress)}</strong> sedang diterjemahkan</li>
            <li><strong>{formatNumber(stats.eligible)}</strong> boleh diterjemahkan</li>
          </ul>
          <p className="small muted mb0">
            Terjemahan dibuat oleh AI dan diperiksa otomatis sebelum terbit.{" "}
            <Link href="/faq#jumlah">Kenapa bukan 80 ribu buku?</Link>
          </p>
        </div>

        <div className="section">
          <h2 className="section-title">
            Paling populer
            <Link className="more" href="/katalog?status=terbit&sort=populer">
              Semua buku terbit →
            </Link>
          </h2>
          {popular.length ? (
            <ul className="cover-shelf">
              {popular.map((w) => {
                const t = w.officialTitle || w.title;
                return (
                  <li key={w.id}>
                    <Link href={`/buku/${w.slug}`} className="shelf-card">
                      <BookCover id={w.id} title={t} author={w.author} primaryGenre={w.primaryGenre} size="md" />
                      <span className="shelf-title">{t}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="panel soft">
              <p className="mb0">
                Belum ada buku yang terbit. Pilih satu buku dan jadilah kontributor pertama yang menyelesaikannya.
              </p>
            </div>
          )}
        </div>

        <div className="section">
          <h2 className="section-title">
            Bantu terjemahkan berikutnya
            <Link className="more" href="/patungan">
              Lihat semua →
            </Link>
          </h2>
          {queue.length ? (
            <ul className="queue-list">
              {queue.map((w) => {
                const t = w.officialTitle || w.title;
                return (
                  <li key={w.id}>
                    <Link href={`/buku/${w.slug}`} className="queue-row">
                      <BookCover id={w.id} title={t} author={w.author} primaryGenre={w.primaryGenre} size="sm" />
                      <span className="queue-main">
                        <span className="shelf-title">{t}</span>
                        <span className="queue-meta">
                          {w.author}
                          {w.chunkCount ? ` · ${estimateWork(w.chunkCount).timeLabel}` : ""}
                        </span>
                        {w.selectable ? null : <StatusBadge status={w.status} label={w.statusLabel} />}
                      </span>
                      <span className="queue-go" aria-hidden="true">→</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="panel soft">
              <p className="mb0">Antrean sedang kosong. Lihat katalog lengkap untuk memilih buku lain.</p>
            </div>
          )}
        </div>

        {nusantara.items.length ? (
          <div className="section">
            <h2 className="section-title">
              Nusantara
              <Link className="more" href="/katalog?koleksi=nusantara">
                Semua {nusantara.total} buku →
              </Link>
            </h2>
            <p className="small muted">Buku tentang Indonesia, dari surat-surat Kartini sampai Max Havelaar.</p>
            <ul className="cover-shelf">
              {nusantara.items.map((w) => {
                const t = w.officialTitle || w.title;
                return (
                  <li key={w.id}>
                    <Link href={`/buku/${w.slug}`} className="shelf-card">
                      <BookCover id={w.id} title={t} author={w.author} primaryGenre={w.primaryGenre} size="md" />
                      <span className="shelf-title">{t}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="section">
          <h2 className="section-title">
            Jelajahi menurut genre
            <Link className="more" href="/katalog">
              Semua genre →
            </Link>
          </h2>
          <div className="genre-grid">
            {genres.map((g) => (
              <Link key={g.slug} href={`/katalog?genre=${g.slug}`} className="genre-tile" title={g.description}>
                <span className="gname">{g.name}</span>
                <span className="gcount">
                  {formatNumber(g.count)} buku{g.curated ? ` · ${g.curated} pilihan` : ""}
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="section">
          <h2 className="section-title">Bagaimana cara kerjanya</h2>
          <div className="steps">
            <div className="step-card">
              <div className="stepnum">1</div>
              <h3>Pilih buku &amp; klaim</h3>
              <p>
                Pilih satu buku, atau sampai lima sekaligus. Kamu tidak perlu akun; cukup tulis nama yang ingin
                ditampilkan di kredit.
              </p>
            </div>
            <div className="step-card">
              <div className="stepnum">2</div>
              <h3>Asisten AI-mu menerjemahkan</h3>
              <p>
                Salin instruksi yang kami siapkan ke Claude, atau ke Claude Code, Codex, dan Gemini CLI. Tiap buku dibagi
                menjadi bagian-bagian kecil yang dikerjakan satu per satu dari akunmu sendiri. Situs ini tidak pernah
                meminta kata sandi atau API key.
              </p>
            </div>
            <div className="step-card">
              <div className="stepnum">3</div>
              <h3>Diperiksa &amp; terbit dengan namamu</h3>
              <p>
                Server memeriksa setiap bagian, lalu pengelola menerbitkannya sebagai EPUB dan PDF. Di halaman buku dan di
                dalam buku tertulis: &ldquo;Terjemahan disupport oleh [namamu]&rdquo;.
              </p>
            </div>
          </div>
          <div className="callout">
            <h3>Batas waktu klaim</h3>
            Bagian pertama harus masuk dalam <strong>2 jam</strong> setelah klaim. Setiap bagian yang diterima memberi waktu{" "}
            <strong>12 jam</strong> lagi, paling lama <strong>7 hari</strong> sejak klaim. Kalau waktunya habis, bagian yang
            sudah diterima tetap tersimpan dan kontributor berikutnya melanjutkan dari sana.
          </div>
          <div className="hero-actions" style={{ marginTop: 4 }}>
            <Link className="btn" href="/patungan">
              {CTA_LABEL}
            </Link>
            <Link className="btn btn-secondary" href="/faq">
              Baca aturan lengkap
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
