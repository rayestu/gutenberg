import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <h3>Buku Klasik Gratis</h3>
            <p>
              Buku klasik domain publik dari Project Gutenberg, diterjemahkan ke Bahasa Indonesia oleh kontributor dan
              asisten AI mereka. Tanpa bayaran, tanpa iklan, tanpa jual beli data.
            </p>
            <p className="small">
              Semua terjemahan bersifat otomatis oleh AI (bukan terjemahan manusia) dan dilabeli jujur. Teks sumber bebas
              hak cipta (domain publik) di Indonesia — berlaku setelah penulis wafat + 70 tahun. Header, footer, dan merek
              Project Gutenberg dihapus dari setiap edisi.
            </p>
          </div>
          <div>
            <h3>Jelajahi</h3>
            <ul>
              <li><Link href="/katalog">Katalog lengkap</Link></li>
              <li><Link href="/katalog?sort=terbaru">Baru terbit</Link></li>
              <li><Link href="/patungan">Patungan terjemahkan</Link></li>
              <li><Link href="/faq">Tanya jawab</Link></li>
            </ul>
          </div>
          <div>
            <h3>Untuk kontributor</h3>
            <ul>
              <li><Link href="/patungan">Cara kerja &amp; aturan klaim</Link></li>
              <li><Link href="/faq#klaim">Aturan klaim buku</Link></li>
              <li><Link href="/faq#lisensi">Lisensi terjemahan</Link></li>
              <li><Link href="/admin">Masuk admin</Link></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
