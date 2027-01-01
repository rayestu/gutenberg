import Link from "@/components/Link";
import { getGenreCounts, getStats, listCuratedQueue, listPublished } from "@/lib/catalogue";
import { BookRow, ProgressBar, StatusBadge } from "@/components/BookBits";
import { BookCover } from "@/components/BookCover";
import { formatNumber } from "@/lib/format";
import { CTA_LABEL } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [stats, published, queue, genres] = await Promise.all([
    getStats(),
    listPublished(6),
    listCuratedQueue(8),
    getGenreCounts(),
  ]);

  const shelfSeen = new Set<number>();
  const shelf = [...published, ...queue].filter((w) => {
    if (shelfSeen.has(w.id)) return false;
    shelfSeen.add(w.id);
    return true;
  }).slice(0, 6);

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
          <div className="stat-row">
            <div className="stat">
              <span className="num">{formatNumber(stats.eligible)}</span>
              <span className="lbl">Buku yang boleh diterjemahkan</span>
            </div>
            <div className="stat">
              <span className="num">{formatNumber(stats.inProgress)}</span>
              <span className="lbl">Sedang diterjemahkan</span>
            </div>
            <div className="stat">
              <span className="num">{formatNumber(stats.published)}</span>
              <span className="lbl">Sudah terbit</span>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: -8 }}>
            Kami hanya menghitung buku yang aman diterbitkan di Indonesia: semua penulis, penerjemah, dan ilustratornya sudah
            wafat paling lambat {stats.threshold}. Semua terjemahan dibuat oleh AI dan diperiksa otomatis sebelum terbit.{" "}
            <Link href="/faq#jumlah">Kenapa bukan 80 ribu?</Link>
          </p>
        </div>

        {shelf.length ? (
          <div className="section">
            <h2 className="section-title">
              Baru terbit &amp; antrean berikutnya
              <Link className="more" href="/katalog">
                Lihat katalog →
              </Link>
            </h2>
            <div className="cover-shelf">
              {shelf.map((w) => {
                const t = w.officialTitle || w.title;
                return (
                  <Link key={w.id} href={`/buku/${w.slug}`} className="shelf-card">
                    <BookCover id={w.id} title={t} author={w.author} primaryGenre={w.primaryGenre} size="md" />
                    <span className="shelf-title">{t}</span>
                    <StatusBadge status={w.status} label={w.statusLabel} />
                    {w.status === "published" && w.creditLine ? (
                      <span className="shelf-credit">{w.creditLine}</span>
                    ) : w.worker ? (
                      <span className="shelf-meta">oleh {w.worker}</span>
                    ) : (
                      <span className="shelf-credit pending">Belum diterjemahkan</span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="section two-col">
          <div>
            <h2 className="section-title">
              Baru terbit
              <Link className="more" href="/katalog?status=terbit&sort=terbaru">
                Lihat semua buku terbit →
              </Link>
            </h2>
            {published.length ? (
              <ul className="book-list">
                {published.map((w) => (
                  <BookRow key={w.id} card={w} showDetailButton={false} />
                ))}
              </ul>
            ) : (
              <div className="panel soft">
                <p className="mb0">
                  Belum ada buku yang terbit. Pilih satu buku dan jadilah kontributor pertama yang menyelesaikannya.
                </p>
              </div>
            )}
          </div>
          <div>
            <h2 className="section-title">
              Antrean berikutnya
              <Link className="more" href="/katalog?sort=populer">
                Lihat semua pilihan →
              </Link>
            </h2>
            {queue.length ? (
              <ul className="book-list">
                {queue.map((w) => (
                  <BookRow key={w.id} card={w} showDetailButton />
                ))}
              </ul>
            ) : (
              <div className="panel soft">
                <p className="mb0">Antrean sedang kosong. Lihat katalog lengkap untuk memilih buku lain.</p>
              </div>
            )}
          </div>
        </div>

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
