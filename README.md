<img src="public/logo.png" alt="Logo Buku Klasik Gratis" width="120">

# Buku Klasik Gratis

Buku klasik domain publik dari Project Gutenberg, diterjemahkan ke Bahasa Indonesia secara gotong royong oleh kontributor dan asisten AI mereka. Gratis, tanpa iklan, tanpa akun.

*Open-source site and toolkit for translating public-domain Project Gutenberg books into Indonesian. Code: MIT. Translations: CC BY 4.0.*

## Sumber terbuka

| Bagian | Lisensi |
|---|---|
| Kode di repositori ini | [MIT](LICENSE) |
| Terjemahan yang diterbitkan | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.id) |
| Teks sumber Project Gutenberg | Domain publik di Amerika Serikat; kami hanya memakai yang juga domain publik di Indonesia |

Mau ikut? Baca [CONTRIBUTING.md](CONTRIBUTING.md). Masalah keamanan: [SECURITY.md](SECURITY.md). "Project Gutenberg" adalah merek dagang Project Gutenberg Literary Archive Foundation; proyek ini tidak berafiliasi dengannya.

## Buku mana yang dihitung

Kami hanya menghitung buku yang aman diterbitkan di Indonesia: semua pencipta yang tercatat (penulis, penerjemah, penyunting, ilustrator) sudah wafat lebih dari 70 tahun. Dari katalog Project Gutenberg (Januari 2027, aturan untuk tahun 2026):

| | Jumlah |
|---|---|
| Entri di katalog Project Gutenberg | 79.823 |
| Buku teks (tanpa audio dan lainnya) | 78.572 |
| Berbahasa utama Inggris (Indonesia: 0) | 62.160 |
| Karya setelah edisi ganda digabung | 60.517 |
| **Boleh diterbitkan di Indonesia** | **36.283** |
| Masih dilindungi | 8.454 |
| Belum jelas, menunggu tinjauan | 15.780 |

Di luar tabel itu ada 25 buku berbahasa Belanda tentang sejarah dan kehidupan di Indonesia, misalnya surat-surat Kartini dan *Max Havelaar*. Ini satu-satunya pengecualian bahasa; daftarnya ada di `src/lib/nusantara.ts` dan dimuat dengan `bun run ingest --only-dutch`.

Penyaringan ini otomatis berdasarkan metadata katalog, bukan nasihat hukum.

## Menjalankan secara lokal

Prasyarat: [Bun](https://bun.sh) dan Node.js 20+.

```bash
bun install                 # sekali saja
bun run db:up               # terminal 1 — PGlite (Postgres) di 127.0.0.1:5432
bun run db:migrate          # terminal 2 — buat skema
bun run ingest              # unduh katalog PG + filter hak cipta (bisa beberapa menit)
bun run sources             # siapkan teks sumber + chunk + glosarium untuk buku kurasi
bun run seed                # pastikan user admin ada
bun run dev                 # http://localhost:3000
```

`bun run ingest` memakai cache di `data/cache/`; jalankan dengan `--refresh` untuk memperbarui data. Aman dijalankan ulang: ID karya, chunk, klaim, dan terjemahan tidak berubah. Dengan PGlite, situs menunggu selama ingest berjalan, jadi jangan jalankan saat ada penerjemahan aktif.

Perintah data lain:

- `bun run db:backup`: cadangan semua tabel ke `data/backups/` (hanya membaca, aman kapan saja)
- `bun scripts/db-backup.ts --restore <file>`: pulihkan ke database kosong
- `bun run jobs`: kerjakan antrean pekerjaan berat (siapkan teks, periksa, buat EPUB/PDF) kalau `HEAVY_WORK=github`
- `bun run db:compare`: jumlah baris dan hash tiap tabel, untuk membandingkan dua database
- Pindah ke Supabase, Cloudflare R2, dan Workers: [docs/supabase-r2.md](docs/supabase-r2.md)
- `bun run curation`: terapkan daftar buku pilihan, ringkasan, dan tahun terbit dari `src/lib/curation.ts`
- `bun run db:reset`: hapus semua data; menolak bila sudah ada terjemahan

Salin `.env.example` menjadi `.env.local` bila perlu mengubah konfigurasi. Nilai default sudah cocok untuk pengembangan lokal.

### Login admin

Buka `http://localhost:3000/admin/login` dan masuk dengan:

```
username: admin
password: admin
```

`admin/admin` hanya berlaku di localhost saat pengembangan. Di tempat lain, login terkunci sampai `ADMIN_PASSWORD` diisi minimal 12 karakter. Percobaan masuk dibatasi. Kontributor tidak punya akun; mereka hanya menulis nama saat mengklaim buku.

## Cara menguji di localhost

Pastikan `bun run db:up` dan `bun run dev` sedang berjalan.

**Di browser:**

1. `http://localhost:3000` — beranda, progres buku kurasi, buku terbaru.
2. `http://localhost:3000/katalog` — coba ketik pencarian, filter genre, filter status, dan urutan.
3. `http://localhost:3000/buku/the-gift-of-the-magi-7256` — halaman buku. Jalankan `bun run demo` dulu bila ingin melihatnya terbit.
4. `http://localhost:3000/patungan` — pilih buku tersedia (misalnya The Yellow Wallpaper), isi namamu, setujui lisensi, lalu salin kode klaim + prompt yang muncul. Kode hanya tampil sekali.
5. `http://localhost:3000/faq`
6. `http://localhost:3000/admin/login` → `admin` / `admin` — dashboard admin: antrean QA/terbit, klaim aktif, kurasi, tinjauan hak cipta, glosarium, pengguna.

**Lewat terminal:**

```bash
# Halaman & API
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
curl -s "http://localhost:3000/api/search?q=magi&limit=3"
curl -s -o /tmp/buku.epub -w "%{http_code} %{content_type}\n" \
  http://localhost:3000/api/download/<slug-buku-terbit>/epub
curl -s -o /tmp/buku.pdf -w "%{http_code} %{content_type}\n" \
  http://localhost:3000/api/download/<slug-buku-terbit>/pdf

# Uji asap lengkap (DB + server harus jalan; membersihkan datanya sendiri)
bun run smoke

# Unit + integrasi (uji integrasi butuh DB; otomatis dilewati bila DB mati)
bun run test
bun run typecheck

# Demo rute MCP + penerbitan buku (bila buku sudah terbit, hanya verifikasi)
bun run demo
```

**Mencoba rute MCP secara manual** — kirim JSON-RPC ke `http://localhost:3000/api/mcp`:

```bash
curl -s http://localhost:3000/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | head -c 600
```

Alat yang tersedia: `get_claim`, `get_next_chunk`, `submit_chunk`, `get_progress`. Alur lengkap dijelaskan di `pack/README.md`; prompt untuk kontributor dibuat otomatis di halaman Patungan.

**Mencoba halaman admin:** setelah login, buka antrean QA/terbit. Buku demo mungkin tidak muncul di antrean karena sudah terbit; untuk menguji penerbitan dari nol, klaim buku lain lewat `/patungan`, terjemahkan chunk-nya (atau pakai `pack/klaim.ts`), lalu jalankan QA, tinjau sampel audit, dan terbitkan dari `/admin`.

## Arsitektur singkat

| Bagian | Lokasi |
|---|---|
| Halaman publik (App Router) | `src/app/` — `/`, `/katalog`, `/buku/[slug]`, `/patungan`, `/faq` |
| Admin | `src/app/admin/` — login, dashboard, server actions |
| API | `src/app/api/` — `/api/mcp`, `/api/claims`, `/api/search`, `/api/download/[slug]/[format]` |
| Filter hak cipta | `src/lib/rights.ts` — UU Hak Cipta Indonesia life + 70 tahun; untuk terbit 2026 batas wafat 1955; memeriksa penulis, penerjemah, editor, ilustrator |
| Teks & chunk | `src/lib/text.ts`, `src/lib/source.ts`, `src/lib/hash.ts` |
| Validator & QA | `src/lib/validate.ts`, `src/lib/qa.ts` |
| Klaim & pipeline MCP | `src/lib/claims.ts`, `src/lib/pipeline.ts` |
| Bangun EPUB/PDF & gerbang terbit | `src/lib/build.ts` |
| Kredit & co-supporter | `src/lib/credit.ts` |
| Prompt & konfigurasi | `src/lib/prompt.ts`, `src/lib/config.ts` |
| Skema database | `src/lib/schema.sql` |

### Keputusan penting

- **Tanpa akun kontributor.** Klaim cukup dengan nama; satu baris `users` anonim dibuat per nama. Tidak ada profil, magic link, atau sesi kontributor. Admin memakai satu akun lewat variabel lingkungan.
- **Klaim atomik.** Indeks unik parsial `claim_books_one_active_per_work` menjamin satu klaim aktif per buku, bahkan saat tombol diklik bersamaan.
- **Lease.** Chunk pertama harus diterima dalam 2 jam; setiap chunk diterima memperpanjang lease 12 jam untuk semua buku dalam klaim itu; batas keras 7 hari. Setelah kedaluwarsa buku kembali tersedia dan chunk yang sudah diterima tetap tersimpan (resume).
- **Idempotensi.** Pengiriman ulang chunk dengan teks sama adalah no-op (`duplicate: true`); teks berbeda untuk chunk yang sudah selesai ditolak (`chunk_already_completed`).
- **Kredit.** Finisher mendapat baris "Terjemahan disupport oleh [nama]". Semua kontributor lain yang chunk-nya dipakai dicantumkan di bawahnya, berapa pun porsinya. Model penerjemah dan QA dicatat dari `client_info` dan ditampilkan di halaman buku serta di EPUB/PDF.
- **Tanpa unggahan buku jadi.** Kontributor hanya mengirim chunk teks; server yang memvalidasi, menjalankan QA, menyusun EPUB/PDF, dan menerbitkan.
- **Gerbang terbit.** Semua chunk diterima, QA terakhir `passed`, tidak ada sampel audit `pending`/`flagged`, minimal satu sampel audit `passed`. Override admin harus disertai catatan.
- **Build deterministik.** Build hash dihitung dari konten + snapshot kredit (tanpa waktu). EPUB memakai timestamp tetap dan UUID turunan hash; PDF memakai tanggal tetap. Build ulang dengan masukan sama menghasilkan byte identik.
- **QA jujur.** Tanpa `QA_API_*`, QA memakai heuristik lokal dan mencatatnya sebagai `qa-heuristik-lokal-v1`. Bila `QA_API_*` diatur (OpenAI-compatible), model itu membaca setiap paragraf buku dan namanya dicatat. Bila `AUDIT_MODEL` diatur, sampel acak diterjemahkan ulang dan selisihnya ditampilkan kepada admin. Keduanya berjalan setelah chunk terakhir diterima; `bun run qa` mengulang yang terlewat.
- **Lisensi.** CC BY 4.0 untuk terjemahan (dapat diubah lewat konstanta di `src/lib/config.ts`). Teks sumber tetap domain publik.

## Rute kontribusi

1. **MCP connector (utama).** Klaim buku di `/patungan`, salin prompt + kode klaim, pasang `http://localhost:3000/api/mcp` (atau URL publik) sebagai custom connector di klien AI, tempel prompt. Agen memanggil `get_next_chunk` → menerjemahkan → `submit_chunk` berulang sampai selesai.
2. **Paket GitHub (teknis).** Lihat `pack/README.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`. Klaim buku, lalu jalankan `bun pack/klaim.ts next --code <KODE>`; agen mengisi file di `submissions/`, validasi lokal, lalu `submit` atau buka PR. CI (`.github/workflows/pack-validate.yml`) memvalidasi; setelah PR digabung, `bun run ingest:pr` mengirim chunk lewat pipeline yang sama.

## Batasan saat ini

- Hanya ada satu akun admin, diatur lewat env.
- Antrean terbit dan tinjauan hak cipta masih manual untuk kasus `needs_review`.
- Tanpa kunci API, QA hanya memeriksa aturan (kelengkapan, angka, istilah, bahasa), bukan mutu terjemahan.
- Ambang selisih audit belum dikalibrasi, jadi admin memutuskan setiap sampel.
- Tahun terbit pertama baru tersedia untuk buku kurasi; katalog Project Gutenberg tidak mencatatnya.
- Batas klaim per jaringan dan percobaan masuk admin dihitung di database. Batas pencarian dan MCP disimpan di memori, jadi dihitung per proses server.
- Penerbitan massal seluruh katalog belum dioptimalkan; fokus saat ini gelombang pertama buku kurasi.
- PGlite cocok untuk pengembangan; produksi sebaiknya memakai Postgres biasa dan penyimpanan objek untuk berkas terbit.

## Lisensi

Kode: [MIT](LICENSE). Terjemahan yang diterbitkan: CC BY 4.0. Teks sumber: domain publik.
