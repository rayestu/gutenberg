import Link from "@/components/Link";
import type { Metadata } from "next";
import { CTA_LABEL, GITHUB_REPO_URL, LICENCE_CODE, LICENCE_NAME, LICENCE_URL, RIGHTS_RULE_LABEL } from "@/lib/config";
import { getStats } from "@/lib/catalogue";
import { formatNumber } from "@/lib/format";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Tanya jawab tentang legalitas, kualitas terjemahan, kredit, aturan klaim, dan lisensi Buku Klasik Gratis.",
};

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const stats = await getStats();
  return (
    <div className="container narrow">
      <div className="page-head">
        <h1>Tanya jawab</h1>
        <p className="lead">
          Hal-hal yang paling sering ditanyakan tentang legalitas, kualitas, kredit, aturan klaim, dan lisensi.
        </p>
      </div>

      <section className="section">
        <h2 className="section-title">Legalitas &amp; hak cipta</h2>

        <div className="faq-item" id="legal">
          <h2>Apakah menerjemahkan buku Project Gutenberg itu legal?</h2>
          <p>
            Ya, untuk karya yang sudah domain publik di Indonesia. Project Gutenberg menerbitkan karya yang hak ciptanya sudah
            habis di Amerika Serikat; kami menyaring ulang setiap karya dengan aturan Indonesia: <strong>{RIGHTS_RULE_LABEL}</strong>.
            Untuk tahun {stats.year}, penulis (serta penerjemah, penyunting, dan ilustrator yang tercatat) harus sudah wafat
            paling lambat {stats.threshold}. Karya yang tahun wafat penulisnya tidak diketahui, atau masih dilindungi,
            tidak bisa diklaim dan tidak ditampilkan sebagai tersedia.
          </p>
          <p>
            Terjemahan baru atas karya domain publik adalah ciptaan baru; kontributor dan proyek ini merilisnya di bawah lisensi
            terbuka. Kami tidak menyalin terjemahan berbayar atau terjemahan yang masih dilindungi.
          </p>
        </div>

        <div className="faq-item" id="jumlah">
          <h2>Project Gutenberg punya hampir 80 ribu buku. Kenapa di sini hanya {formatNumber(stats.eligible)}?</h2>
          <p>
            Angka kami hanya menghitung buku berbahasa Inggris atau Indonesia yang aman diterbitkan di Indonesia, ditambah beberapa buku
            berbahasa Belanda tentang <Link href="/katalog?koleksi=nusantara">sejarah Indonesia</Link>. Dari katalog
            Project Gutenberg, kami tidak memasukkan rekaman audio, buku berbahasa lain, dan edisi ganda dari buku yang sama.
            Sisanya {formatNumber(stats.eligible + stats.ineligible + stats.needsReview)} buku, dan di antaranya:
          </p>
          <ul className="rule-list">
            <li>{formatNumber(stats.eligible)} sudah bebas hak cipta di Indonesia. Hanya ini yang kami hitung dan tampilkan.</li>
            <li>{formatNumber(stats.ineligible)} masih dilindungi karena salah satu penciptanya wafat setelah {stats.threshold}.</li>
            <li>
              {formatNumber(stats.needsReview)} belum jelas, misalnya karena penulisnya anonim atau tahun wafatnya tidak tercatat.
              Buku ini baru masuk katalog setelah ditinjau pengelola.
            </li>
          </ul>
        </div>

        <div className="faq-item" id="lisensi">
          <h2>Apa lisensi terjemahannya?</h2>
          <p>
            Setiap kontributor menyetujui bahwa terjemahannya dirilis di bawah <a href={LICENCE_URL} target="_blank" rel="noopener noreferrer">{LICENCE_NAME}</a>{" "}
            ({LICENCE_CODE}). Artinya siapa pun boleh membaca, menyalin, menyebarkan, dan mengadaptasi terjemahan ini, termasuk
            untuk tujuan komersial, asalkan mencantumkan kreditnya.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apakah teks Project Gutenberg aslinya ikut disebarkan?</h2>
          <p>
            Tidak. Server menghapus header, footer, teks lisensi, dan merek Project Gutenberg dari teks sumber sebelum dipecah
            menjadi bagian-bagian. Yang diterbitkan hanyalah terjemahan Bahasa Indonesia beserta halaman judul, kredit, dan
            &ldquo;Tentang edisi ini&rdquo; yang menyebut ID ebook sumber sebagai atribusi.
          </p>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Kualitas &amp; kejujuran</h2>

        <div className="faq-item" id="istilah">
          <h2>Apa itu &ldquo;bagian&rdquo;, &ldquo;token&rdquo;, dan &ldquo;batas waktu klaim&rdquo;?</h2>
          <ul className="rule-list">
            <li>
              <strong>Bagian (<em>chunk</em>):</strong> Buku terlalu panjang untuk diterjemahkan AI sekaligus. Karena itu setiap
              buku dibagi menjadi bagian-bagian kecil, kira-kira 3.000–6.000 token
              per bagian. Asisten AI menerjemahkan satu bagian, mengirimkannya ke server, lalu lanjut ke bagian berikutnya.
            </li>
            <li>
              <strong>Token:</strong> Satuan ukuran teks yang dipakai model AI (kira-kira 3–4 huruf per token, jadi 1.000
              kata ≈ 1.300 token). Perkiraan token membantu kamu memperkirakan seberapa panjang sebuah buku di Claude.
            </li>
            <li>
              <strong>Batas waktu klaim (<em>lease</em>):</strong> Waktu yang kamu punya untuk mengerjakan buku yang sudah diambil
              (diklaim) sebelum buku otomatis dibuka kembali untuk orang lain.
            </li>
          </ul>
        </div>

        <div className="faq-item" id="kualitas">
          <h2>Apakah terjemahan ini disunting manusia?</h2>
          <p>
            Tidak. Terjemahan dibuat oleh model AI di akun kontributor, lalu diperiksa otomatis: kelengkapan dan urutan paragraf,
            konsistensi nama dan istilah, kecocokan angka, panjang teks, dan bahasanya. Beberapa bagian yang dipilih acak juga
            ditinjau sebelum buku terbit. Setiap buku diberi label <strong>terjemahan otomatis</strong> dan menyebutkan pemeriksa
            kualitas yang dipakai. Kualitasnya bisa berbeda antarbuku.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bagaimana model AI dicatat?</h2>
          <p>
            Tidak ada menu pilihan model di situs ini. Setiap kali satu bagian dikirim, asisten AI melaporkan
            nama model, penyedia, dan aplikasi yang dipakai; server mencatatnya dan merangkumnya per buku, misalnya
            &ldquo;Diterjemahkan dengan Claude Sonnet via MCP; QA: [model]&rdquo;. Karena nama model sebagian dilaporkan sendiri
            oleh asisten, kami tidak bisa menjaminnya sepenuhnya.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apa yang terjadi kalau ada kesalahan terjemahan?</h2>
          <p>
            Laporkan lewat{" "}
            <a href={`${GITHUB_REPO_URL}/issues`} target="_blank" rel="noopener noreferrer">halaman Issues di GitHub</a>. Admin dapat menandai buku, menjalankan ulang pemeriksaan kualitas, atau menarik edisi
            dari publikasi sampai diperbaiki. Buku baru tidak akan terbit sebelum pemeriksaan akhir selesai (kecuali admin
            menyetujuinya manual dengan catatan alasan).
          </p>
        </div>
      </section>

      <section className="section" id="kredit">
        <h2 className="section-title">Kredit</h2>

        <div className="faq-item">
          <h2>Bagaimana kredit ditulis?</h2>
          <p>
            Persis seperti ini: <strong>&ldquo;Terjemahan disupport oleh [nama]&rdquo;</strong>. Namanya
            sesuai yang kamu tulis saat klaim, dan tampil di halaman buku serta di dalam EPUB dan PDF setelah buku terbit.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bagaimana kalau satu buku dikerjakan beberapa orang?</h2>
          <p>
            Semua orang yang bagiannya dipakai dicantumkan, sekecil apa pun porsinya. Yang menyelesaikan buku ditulis di baris
            pertama, lalu kontributor lain menurut jumlah bagian yang dikerjakan.
          </p>
        </div>

        <div className="faq-item">
          <h2>Kenapa tidak perlu akun?</h2>
          <p>
            Klaim cukup memakai nama yang ingin kamu tampilkan. Kami tidak meminta email atau kata sandi. Karena tanpa akun, dua
            orang yang menulis nama yang sama akan tercatat sebagai satu nama, jadi pilih nama yang khas.
          </p>
        </div>
      </section>

      <section className="section" id="klaim">
        <h2 className="section-title">Aturan klaim buku</h2>

        <div className="faq-item">
          <h2>Berapa lama saya punya waktu?</h2>
          <ul className="rule-list">
            <li>
              <strong>2 jam</strong> sejak klaim untuk mengirim bagian pertama; kalau lewat, klaim dibatalkan.
            </li>
            <li>
              Setelah itu, <strong>12 jam</strong> sejak bagian terakhir diterima. Cukup untuk menunggu kuota Claude pulih atau
              tidur semalam.
            </li>
            <li>
              Paling lama <strong>7 hari</strong> sejak klaim, seberapa pun aktifnya.
            </li>
            <li>
              Kalau kamu mengklaim beberapa buku, mengirim bagian dari satu buku ikut memperpanjang buku lain dalam klaim yang
              sama.
            </li>
          </ul>
          <p>
            Alasannya: buku tidak boleh tertahan selamanya oleh klaim yang ditinggalkan, tetapi kontributor serius perlu ruang
            untuk menyelesaikan novel dalam beberapa sesi.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apa yang terjadi kalau waktu klaim saya habis?</h2>
          <p>
            Buku kembali tersedia dan bisa diambil orang lain. Bagian yang sudah diterima tetap tersimpan; kontributor berikutnya
            melanjutkan dari bagian pertama yang belum diterjemahkan. Kamu bisa mengklaim ulang atau memilih buku lain.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bisakah dua orang mengklaim buku yang sama?</h2>
          <p>
            Tidak. Sistem menjamin hanya ada satu klaim aktif per buku. Kalau dua orang menekan tombol bersamaan, satu berhasil
            dan yang lain melihat siapa yang sedang mengerjakan, progresnya, dan sisa waktunya.
          </p>
        </div>

        <div className="faq-item">
          <h2>Berapa buku yang bisa diklaim sekaligus?</h2>
          <p>
            Sampai 5 buku dalam satu klaim. Batas ini menjaga agar buku tidak tertahan tanpa sempat dikerjakan.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bagaimana saya melanjutkan klaim kalau halaman tertutup?</h2>
          <p>
            Simpan kode klaim dan instruksi yang muncul saat klaim. Demi keamanan, kode hanya ditampilkan sekali dan
            server tidak menyimpan kode aslinya. Kalau kode hilang, tunggu batas waktunya habis lalu klaim ulang; bagian yang
            sudah diterima tetap tersimpan.
          </p>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Cara kontribusi &amp; teknis</h2>

        <div className="faq-item">
          <h2>Kenapa hanya Claude (MCP) dan asisten terminal (paket GitHub)?</h2>
          <p>
            Keduanya berjalan sepenuhnya di akun dan langgananmu sendiri. Situs ini tidak meminta kata sandi Claude maupun kunci
            akses (API key). Kontributor hanya mengirim teks terjemahan per bagian; server yang memeriksa dan menyusun EPUB/PDF.
          </p>
        </div>

        <div className="faq-item" id="mcp">
          <h2>Apa itu konektor MCP?</h2>
          <p>
            MCP (Model Context Protocol) adalah sambungan resmi yang memungkinkan Claude mengambil tugas langsung dari server
            kami: mengecek status klaim, mengambil bagian buku berikutnya, mengirim terjemahan, dan melihat
            progres. Instruksi penerjemahan, daftar padanan nama/istilah (glosarium), dan aturan pemeriksaan dikirim otomatis
            bersama setiap bagian, jadi pesan yang kamu tempel di Claude cukup singkat. Alamat sambungannya tampil di langkah 3
            halaman <Link href="/patungan">{CTA_LABEL}</Link>.
          </p>
        </div>

        <div className="faq-item" id="github">
          <h2>Apa isi paket GitHub?</h2>
          <p>
            Repositori untuk kontributor teknis berisi panduan agen (<code>AGENTS.md</code>, <code>CLAUDE.md</code>,{" "}
            <code>GEMINI.md</code>), dan perintah terminal untuk mengambil, memeriksa, dan mengirim bagian buku. Kalau lebih suka
            lewat <em>pull request</em>, bisa juga: kode klaimmu tidak ikut terpublikasi.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apakah proyek ini sumber terbuka?</h2>
          <p>
            Ya. <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">Kode situs ini ada di GitHub</a> dengan lisensi
            MIT: siapa pun boleh memakai, mengubah, dan menjalankannya sendiri. Terjemahannya berlisensi {LICENCE_CODE}, dan teks
            aslinya domain publik.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apakah ada biaya atau iklan?</h2>
          <p>
            Tidak. Semua buku gratis dibaca dan diunduh, tanpa iklan dan tanpa penjualan data. Saat ini biaya operasional (hosting
            dan pemeriksaan kualitas) ditanggung pengelola proyek.
          </p>
          <p>
            Ke depannya kami mungkin membuka donasi sukarela untuk membantu biaya menjalankan dan merawat situs, serta untuk
            membiayai penerjemahan lebih banyak buku. Kalau donasi dibuka, semua buku tetap gratis untuk semua orang, baik yang
            berdonasi maupun tidak.
          </p>
        </div>
      </section>

      <div className="callout">
        <h3>Siap mencoba?</h3>
        <p style={{ marginBottom: 8 }}>
          Mulai dari satu cerita pendek.
        </p>
        <Link className="btn" href="/patungan">
          {CTA_LABEL}
        </Link>
      </div>
    </div>
  );
}
