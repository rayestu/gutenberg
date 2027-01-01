import Link from "next/link";
import type { Metadata } from "next";
import { CTA_LABEL, LICENCE_CODE, LICENCE_NAME, LICENCE_URL, RIGHTS_RULE_LABEL } from "@/lib/config";
import { CO_SUPPORTER_LABEL } from "@/lib/config-labels";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Tanya jawab tentang legalitas, kualitas terjemahan, kredit, aturan klaim, dan lisensi Buku Klasik Gratis.",
};

export default function FaqPage() {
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
            Untuk tahun {new Date().getFullYear()}, penulis (serta penerjemah, penyunting, dan ilustrator yang relevan) harus wafat
            paling lambat {new Date().getFullYear() - 71}. Karya yang tahun wafat penulisnya tidak diketahui, atau masih dilindungi,
            tidak bisa diklaim dan tidak ditampilkan sebagai tersedia.
          </p>
          <p>
            Terjemahan baru atas karya domain publik adalah ciptaan baru; kontributor dan proyek ini merilisnya di bawah lisensi
            terbuka. Kami tidak menyalin terjemahan berbayar atau terjemahan yang masih dilindungi.
          </p>
        </div>

        <div className="faq-item">
          <h2>Kenapa ada buku yang belum muncul di katalog?</h2>
          <p>
            Katalog publik hanya menampilkan karya yang sudah lolos filter hak cipta otomatis. Karya yang tahun wafat penulisnya
            belum diketahui atau masih dilindungi tetap tercatat secara internal dengan status &ldquo;menunggu tinjauan&rdquo; atau
            &ldquo;tidak lolos&rdquo;, tetapi tidak bisa diklaim.
          </p>
        </div>

        <div className="faq-item" id="lisensi">
          <h2>Apa lisensi terjemahannya?</h2>
          <p>
            Setiap kontributor menyetujui bahwa terjemahannya dirilis di bawah <a href={LICENCE_URL} target="_blank" rel="noopener noreferrer">{LICENCE_NAME}</a>{" "}
            ({LICENCE_CODE}). Artinya siapa pun boleh membaca, menyalin, menyebarkan, dan mengadaptasi terjemahan ini — termasuk
            untuk kepentingan komersial — asalkan mencantumkan kredit penerjemah/penyokong. Persetujuan lisensi dicatat per klaim.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apakah teks Project Gutenberg aslinya ikut disebarkan?</h2>
          <p>
            Tidak. Server menghapus header, footer, teks lisensi, dan merek Project Gutenberg dari teks sumber sebelum dipecah
            menjadi chunk. Yang diterbitkan hanyalah terjemahan Bahasa Indonesia beserta halaman judul, kredit, dan
            &ldquo;Tentang edisi ini&rdquo; yang menyebut ID ebook sumber sebagai atribusi.
          </p>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Kualitas &amp; kejujuran</h2>

        <div className="faq-item" id="istilah">
          <h2>Apa itu &ldquo;chunk&rdquo;, &ldquo;token&rdquo;, dan &ldquo;lease&rdquo;?</h2>
          <ul className="rule-list">
            <li>
              <strong>Chunk (bagian buku):</strong> Buku terlalu panjang untuk diterjemahkan AI sekaligus. Karena itu setiap
              buku dipecah per paragraf menjadi bagian-bagian kecil yang disebut <em>chunk</em> (kira-kira 3.000–6.000 token
              per bagian). Asisten AI menerjemahkan satu bagian, mengirimkannya ke server, lalu lanjut ke bagian berikutnya.
            </li>
            <li>
              <strong>Token:</strong> Satuan ukuran teks yang dipakai model AI (kira-kira 3–4 huruf per token, jadi 1.000
              kata ≈ 1.300 token). Perkiraan token membantu kamu memperkirakan seberapa panjang sebuah buku di Claude.
            </li>
            <li>
              <strong>Lease (batas waktu klaim):</strong> Waktu yang kamu punya untuk mengerjakan buku yang sudah diambil
              (diklaim) sebelum buku otomatis dibuka kembali untuk orang lain.
            </li>
          </ul>
        </div>

        <div className="faq-item" id="kualitas">
          <h2>Apakah terjemahan ini disunting manusia?</h2>
          <p>
            Tidak, kecuali dinyatakan lain. Terjemahan dibuat oleh model AI yang dijalankan di akun kontributor, lalu diperiksa
            otomatis: kelengkapan dan urutan paragraf, konsistensi daftar padanan nama/istilah (glosarium), kecocokan angka,
            panjang teks, deteksi bahasa Indonesia, pemeriksaan kualitas seluruh buku (QA), dan sampel pemeriksaan acak. Setiap
            edisi memberi label jujur <strong>terjemahan otomatis oleh AI</strong> di halaman buku, di EPUB/PDF, dan di rincian
            buku. Kualitas bisa berbeda antar buku.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bagaimana model AI dicatat?</h2>
          <p>
            Tidak ada menu pilihan model di situs ini. Setiap kali satu bagian (<em>chunk</em>) dikirim, asisten AI melaporkan
            nama model, penyedia, dan aplikasi yang dipakai; server mencatatnya dan merangkumnya per buku, misalnya
            &ldquo;Diterjemahkan dengan Claude Sonnet via MCP; QA: [model]&rdquo;. Karena nama model sebagian dilaporkan sendiri
            oleh asisten, sampel pemeriksaan acak dan tinjauan admin ikut menjadi pengawasnya.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apa yang terjadi kalau ada kesalahan terjemahan?</h2>
          <p>
            Laporkan ke pengelola proyek. Admin dapat menandai buku, menjalankan ulang pemeriksaan kualitas, atau menarik edisi
            dari publikasi sampai diperbaiki. Buku baru tidak akan terbit sebelum pemeriksaan akhir selesai (kecuali admin
            menyetujuinya manual dengan catatan alasan).
          </p>
        </div>
      </section>

      <section className="section" id="kredit">
        <h2 className="section-title">Kredit &amp; penyokong</h2>

        <div className="faq-item">
          <h2>Bagaimana kredit ditulis?</h2>
          <p>
            Persis seperti ini: <strong>&ldquo;Terjemahan disupport oleh [nama]&rdquo;</strong>. Nama diambil dari nama penyokong
            yang ditulis saat klaim — tidak perlu akun. Kredit baru muncul setelah buku lolos pemeriksaan kualitas dan resmi
            terbit, lalu tercantum di halaman buku, halaman kredit EPUB/PDF, dan rincian buku.
          </p>
        </div>

        <div className="faq-item">
          <h2>Apa itu pendukung bersama (co-supporter)?</h2>
          <p>
            Kalau batas waktu klaim sebuah buku habis atau dicabut setelah kontributor sebelumnya menyelesaikan minimal{" "}
            {CO_SUPPORTER_LABEL.replace("≥ ", "")} buku, namanya tetap dicantumkan sebagai pendukung bersama (
            <em>co-supporter</em>). Penyokong yang menyelesaikan buku mendapat baris kredit utama.
          </p>
        </div>

        <div className="faq-item">
          <h2>Kenapa tidak perlu akun?</h2>
          <p>
            Untuk tahap awal, klaim cukup memakai nama penyokong. Tidak ada kata sandi, email, atau data pribadi yang diminta dari
            kontributor. Admin memakai login terpisah khusus pengelola.
          </p>
        </div>
      </section>

      <section className="section" id="klaim">
        <h2 className="section-title">Aturan klaim buku</h2>

        <div className="faq-item">
          <h2>Berapa lama saya punya waktu?</h2>
          <ul className="rule-list">
            <li>
              <strong>2 jam</strong> sejak klaim untuk mengirim bagian (<em>chunk</em>) pertama; kalau lewat, klaim dibatalkan.
            </li>
            <li>
              Setiap bagian yang diterima memperpanjang batas waktu (<em>lease</em>) <strong>12 jam</strong> — cukup untuk
              menunggu batas pemakaian 5 jam Claude dan tidur semalam.
            </li>
            <li>
              Batas maksimal <strong>7 hari</strong> per buku sejak klaim, seberapa pun aktifnya.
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
            Buku kembali tersedia dan bisa diambil orang lain. Bagian yang sudah diterima tetap tersimpan; penyokong berikutnya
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
          <h2>Bagaimana dengan paket 100 buku?</h2>
          <p>
            Mode paket 100 otomatis memilihkan hingga 100 buku terpopuler yang bebas hak cipta di Indonesia dan belum diambil
            orang lain — sekaligus dalam satu langkah, jadi tidak ada buku yang terbagi ke dua orang. Namamu dicantumkan di
            kredit semua buku yang selesai. Kuota satu paket per 24 jam.
          </p>
        </div>

        <div className="faq-item">
          <h2>Bagaimana saya melanjutkan klaim kalau halaman tertutup?</h2>
          <p>
            Simpan kode klaim dan instruksi (prompt) yang muncul saat klaim. Demi keamanan, kode hanya ditampilkan sekali dan
            server tidak menyimpan kode aslinya (hanya versi tersandi/<em>hash</em>). Kalau kode hilang, hubungi admin untuk
            membatalkan klaim agar buku bisa diambil ulang.
          </p>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Cara kontribusi &amp; teknis</h2>

        <div className="faq-item">
          <h2>Kenapa hanya Claude (MCP) dan asisten terminal (paket GitHub)?</h2>
          <p>
            Keduanya berjalan sepenuhnya di akun dan langgananmu sendiri. Situs ini tidak meminta kata sandi Claude maupun kunci
            akses (API key), dan tidak menerima unggahan berkas EPUB/PDF jadi. Kontributor hanya mengirim teks terjemahan per
            bagian; server yang memeriksa, menjalankan pemeriksaan kualitas, menyusun EPUB/PDF, dan menerbitkan.
          </p>
        </div>

        <div className="faq-item" id="mcp">
          <h2>Apa itu konektor MCP?</h2>
          <p>
            MCP (Model Context Protocol) adalah sambungan resmi yang memungkinkan Claude mengambil tugas langsung dari server
            kami: mengecek status klaim, mengambil bagian buku berikutnya (<em>chunk</em>), mengirim terjemahan, dan melihat
            progres. Instruksi penerjemahan, daftar padanan nama/istilah (glosarium), dan aturan pemeriksaan dikirim otomatis
            bersama setiap bagian, jadi pesan yang kamu tempel di Claude cukup singkat. Alamat sambungannya tampil di langkah 3
            halaman <Link href="/patungan">{CTA_LABEL}</Link>.
          </p>
        </div>

        <div className="faq-item" id="github">
          <h2>Apa isi paket GitHub?</h2>
          <p>
            Repositori untuk kontributor teknis berisi panduan agen (<code>AGENTS.md</code>, <code>CLAUDE.md</code>,{" "}
            <code>GEMINI.md</code>), perintah terminal untuk mengambil bagian buku dan memeriksanya secara lokal, lalu mengirim
            perubahan lewat <em>pull request</em>. Setelah disetujui, hasilnya masuk ke antrean terbit yang sama dengan rute
            Claude (MCP).
          </p>
        </div>

        <div className="faq-item">
          <h2>Apakah ada biaya atau iklan?</h2>
          <p>
            Tidak. Tidak ada pembayaran, donasi, iklan, atau penjualan data. Biaya operasional kecil (hosting dan QA) ditanggung
            pengelola proyek.
          </p>
        </div>
      </section>

      <div className="callout">
        <h3>Siap mencoba?</h3>
        <p style={{ marginBottom: 8 }}>
          Ada ribuan karya klasik yang menunggu diterjemahkan. Mulai dari satu cerita pendek.
        </p>
        <Link className="btn" href="/patungan">
          {CTA_LABEL}
        </Link>
      </div>
    </div>
  );
}
