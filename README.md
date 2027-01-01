# 80 Ribu Buku Klasik Gratis

Buku klasik domain publik dari Project Gutenberg, diterjemahkan ke Bahasa Indonesia secara gotong royong oleh para pengguna asisten AI. Situs ini tidak menjual buku, tidak memungut biaya, dan tidak mengumpulkan akun kontributor.

- Situs: `http://localhost:3000` (dev)
- Kredit: **"Terjemahan disupport oleh [nama]"**
- Lisensi terjemahan: **CC BY 4.0**
- Sumber teks: Project Gutenberg (header, footer, lisensi, dan merek PG dihapus dari hasil terbit)

## Menjalankan secara lokal

Prasyarat: [Bun](https://bun.sh) dan Node.js 20+.

```bash
bun install                 # sekali saja
bun run db:up               # terminal 1 — PGlite (Postgres) di 127.0.0.1:5432
bun run db:migrate          # terminal 2 — buat skema
bun run ingest              # unduh katalog PG + filter hak cipta (bisa beberapa menit)
bun run sources             # siapkan teks sumber + chunk + glosarium untuk 100 buku kurasi
bun run seed                # pastikan user admin ada
bun run dev                 # http://localhost:3000
```

`bun run ingest` memakai cache di `data/cache/`; jalankan dengan `--refresh` untuk memperbarui data. `bun run db:reset` menghapus seluruh data lokal lalu membuat ulang skema kosong.

Salin `.env.example` menjadi `.env.local` bila perlu mengubah konfigurasi. Nilai default sudah cocok untuk pengembangan lokal.

### Login admin

Buka `http://localhost:3000/admin/login` dan masuk dengan:

```
username: admin
password: admin
```

> **Penting:** kredensial ini hanya untuk pengembangan. Di produksi wajib atur `ADMIN_USERNAME` dan `ADMIN_PASSWORD` ke nilai rahasia yang kuat. Kontributor tidak punya akun; mereka hanya mengetik nama pendukung saat mengklaim buku.

## Cara menguji di localhost

Pastikan `bun run db:up` dan `bun run dev` sedang berjalan.

**Di browser:**

1. `http://localhost:3000` — beranda, progres 100 buku kurasi, buku terbaru.
2. `http://localhost:3000/katalog` — coba ketik pencarian, filter genre, filter status, dan urutan.
3. `http://localhost:3000/buku/the-gift-of-the-magi-7256` — buku demo yang sudah terbit; cek kredit dan unduh EPUB/PDF.
4. `http://localhost:3000/patungan` — pilih buku tersedia (misalnya The Yellow Wallpaper), isi nama pendukung, setujui lisensi, lalu salin kode klaim + prompt yang muncul. Kode hanya tampil sekali.
5. `http://localhost:3000/faq`
6. `http://localhost:3000/admin/login` → `admin` / `admin` — dashboard admin: antrean QA/terbit, klaim aktif, kurasi, tinjauan hak cipta, glosarium, pengguna.

**Lewat terminal:**

```bash
# Halaman & API
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
curl -s "http://localhost:3000/api/search?q=magi&limit=3"
curl -s -o /tmp/buku.epub -w "%{http_code} %{content_type}\n" \
  http://localhost:3000/api/download/the-gift-of-the-magi-7256/epub
curl -s -o /tmp/buku.pdf -w "%{http_code} %{content_type}\n" \
  http://localhost:3000/api/download/the-gift-of-the-magi-7256/pdf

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

- **Tanpa akun kontributor.** Klaim cukup dengan nama pendukung; satu baris `users` anonim dibuat per nama. Tidak ada profil, magic link, atau sesi kontributor. Admin memakai satu login bersama untuk sementara.
- **Klaim atomik.** Indeks unik parsial `claim_books_one_active_per_work` menjamin satu klaim aktif per buku, bahkan saat tombol diklik bersamaan.
- **Lease.** Chunk pertama harus diterima dalam 2 jam; setiap chunk diterima memperpanjang lease 12 jam; batas keras 7 hari. Setelah kedaluwarsa buku kembali tersedia dan chunk yang sudah diterima tetap tersimpan (resume).
- **Idempotensi.** Pengiriman ulang chunk dengan teks sama adalah no-op (`duplicate: true`); teks berbeda untuk chunk yang sudah selesai ditolak (`chunk_already_completed`).
- **Kredit.** Finisher mendapat baris "Terjemahan disupport oleh [nama]". Kontributor lain yang menyelesaikan ≥ 20% chunk (default `CO_SUPPORTER_THRESHOLD=0.2`) dicantumkan sebagai co-supporter. Model penerjemah dan QA dicatat dari `client_info` dan ditampilkan di halaman buku serta di EPUB/PDF.
- **Tanpa unggahan buku jadi.** Kontributor hanya mengirim chunk teks; server yang memvalidasi, menjalankan QA, menyusun EPUB/PDF, dan menerbitkan.
- **Gerbang terbit.** Semua chunk diterima, QA terakhir `passed`, tidak ada sampel audit `pending`/`flagged`, minimal satu sampel audit `passed`. Override admin harus disertai catatan.
- **Build deterministik.** Build hash dihitung dari konten + snapshot kredit (tanpa waktu). EPUB memakai timestamp tetap dan UUID turunan hash; PDF memakai tanggal tetap. Build ulang dengan masukan sama menghasilkan byte identik.
- **QA jujur.** Tanpa `QA_API_*`, QA memakai heuristik lokal dan mencatatnya sebagai `qa-heuristik-lokal-v1`. Bila API OpenAI-compatible diatur, model eksternal dipakai dan dicatat.
- **Lisensi.** CC BY 4.0 untuk terjemahan (dapat diubah lewat konstanta di `src/lib/config.ts`). Teks sumber tetap domain publik.

## Rute kontribusi

1. **MCP connector (utama).** Klaim buku di `/patungan`, salin prompt + kode klaim, pasang `http://localhost:3000/api/mcp` (atau URL publik) sebagai custom connector di klien AI, tempel prompt. Agen memanggil `get_next_chunk` → menerjemahkan → `submit_chunk` berulang sampai selesai.
2. **Paket GitHub (teknis).** Lihat `pack/README.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`. Klaim buku, lalu jalankan `bun pack/klaim.ts next --code <KODE>`; agen mengisi file di `submissions/`, validasi lokal, lalu `submit` atau buka PR. CI (`.github/workflows/pack-validate.yml`) memvalidasi; setelah PR digabung, `bun run ingest:pr` mengirim chunk lewat pipeline yang sama.

## Data & demo

- Katalog saat ini: 76.147 karya PG, 47.888 eligibel, 9.612 tidak eligibel, 18.647 perlu tinjauan; 100 buku kurasi siap dengan sumber, chunk, dan glosarium.
- Buku demo terbit: **The Gift of the Magi** (O. Henry, PG #7256) — `/buku/the-gift-of-the-magi-7256`, diterjemahkan via MCP oleh `deepseek-v4.1-flash-free` (opencode), kredit "Terjemahan disupport oleh rayestu", lisensi CC BY 4.0.
- Data lokal berada di `data/` (tidak di-commit).

## Batasan saat ini

- Login admin masih kredensial tunggal dari env; belum ada peran/audit admin terpisah.
- Antrean terbit dan tinjauan hak cipta masih manual untuk kasus `needs_review`.
- QA eksternal dan audit retranslasi eksternal opsional; default-nya heuristik lokal + tinjauan sampel oleh admin.
- Penerbitan massal 80 ribu buku belum dioptimalkan; fokus saat ini gelombang pertama 100 buku kurasi.
- PGlite cocok untuk pengembangan; produksi sebaiknya memakai Postgres biasa dan penyimpanan objek untuk berkas terbit.

## Lisensi

Kode proyek ini dilisensikan untuk penggunaan pengembangan dan produksi layanan ini. Terjemahan yang diterbitkan berlisensi CC BY 4.0. Teks sumber Project Gutenberg berstatus domain publik; merek Project Gutenberg bukan milik proyek ini.
