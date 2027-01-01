import Link from "@/components/Link";
import { GITHUB_REPO_URL, LICENCE_URL } from "@/lib/config";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <h3>Buku Klasik Gratis</h3>
            <p>
              Buku klasik domain publik dari Project Gutenberg dalam Bahasa Indonesia, diterjemahkan kontributor bersama
              asisten AI mereka. Gratis, tanpa iklan.
            </p>
            <p className="small">
              Proyek sumber terbuka: <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">kode di GitHub</a> berlisensi
              MIT, terjemahan berlisensi{" "}
              <a href={LICENCE_URL} target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Proyek ini tidak berafiliasi dengan
              Project Gutenberg.
            </p>
          </div>
          <div>
            <h3>Jelajahi</h3>
            <ul>
              <li><Link href="/katalog">Katalog lengkap</Link></li>
              <li><Link href="/katalog?status=terbit&sort=terbaru">Baru terbit</Link></li>
              <li><Link href="/patungan">Patungan terjemahkan</Link></li>
              <li><Link href="/faq">Tanya jawab</Link></li>
            </ul>
          </div>
          <div>
            <h3>Untuk kontributor</h3>
            <ul>
              <li><Link href="/faq#klaim">Aturan klaim buku</Link></li>
              <li><Link href="/faq#lisensi">Lisensi terjemahan</Link></li>
              <li><a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">Kode sumber (GitHub)</a></li>
              <li><a href={`${GITHUB_REPO_URL}/issues`} target="_blank" rel="noopener noreferrer">Laporkan kesalahan</a></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
