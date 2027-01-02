# Buku Klasik Gratis — instruksi agen (paket GitHub)

Kamu membantu seorang kontributor menerjemahkan buku klasik domain publik dari Project Gutenberg ke Bahasa Indonesia. Kamu berjalan di akun dan langganan kontributor sendiri. Jangan pernah meminta kata sandi, kunci API, atau token apa pun untuk situs proyek.

## Alur kerja

1. Kontributor sudah mengklaim buku di situs (halaman **Patungan terjemahkan**) dan memberi kamu **kode klaim** (`GB-XXXX-XXXX-XXXX`) serta nama buku.
2. Ambil chunk berikutnya:
   ```bash
   bun pack/klaim.ts next --code GB-XXXX-XXXX-XXXX
   ```
   Kalau teks buku masih disiapkan, perintah ini menunggu sendiri (biasanya 1-3 menit). Jangan hentikan dan jangan bertanya kepada kontributor.
   Kode klaim adalah rahasia: perintah ini menyimpannya di `submissions/<slug-buku>/.klaim` (diabaikan git). Jangan pernah menulisnya di file lain, commit, atau PR.
   Perintah ini juga menulis dua file di `submissions/<slug-buku>/`:
   - `<chunk_id>.source.json` — teks sumber, glosarium, instruksi. **Jangan pernah mengubah file ini.**
   - `<chunk_id>.json` — template terjemahan yang harus kamu isi.
3. Terjemahkan semua paragraf di `<chunk_id>.json`:
   - Satu paragraf sumber → tepat satu paragraf terjemahan, `id` dan urutan sama persis. Jangan menambah, menghapus, menggabung, memecah, atau menggeser paragraf.
   - Terjemahkan seluruh prosa, judul, dialog, dan keterangan. Jangan meninggalkan kalimat dalam bahasa sumber (Inggris, atau Belanda untuk buku tentang Indonesia).
   - Wajib memakai padanan glosarium persis seperti yang diberikan (`term → rendering`); ejaan nama karakter/tempat tidak boleh diubah. Nama diri yang tidak ada di glosarium dipertahankan.
   - Pertahankan makna, nada, register, ironi, dan citraan. Terjemahkan idiom dengan padanan alami, bukan literal.
   - Angka, tanggal, dan ukuran harus cocok dengan sumber; pertahankan angka sebagai digit bila sumber memakai digit.
   - Gaya bahasa: **aku-kamu** untuk narasi/dialog kecuali kontributor meminta lain (varian: `aku-kau`, `saya-anda`).
   - Keluaran hanya terjemahan: tanpa kata pengantar, catatan, ringkasan, atau pagar kode markdown.
   - Jika paragraf sumber berupa derau yang tak bisa diterjemahkan (hiasan, nomor halaman), salin apa adanya.
   - Isi `client_info` dengan jujur: `model` (nama model yang benar-benar kamu jalankan), `provider` (Anthropic/OpenAI/Google/…), `client`, `version`. Identitas model dicatat di edisi terbit.
4. Validasi lokal (validator yang sama dengan server):
   ```bash
   bun pack/klaim.ts validate submissions/<slug>/<chunk_id>.json
   ```
   Jika ada galat, perbaiki lalu validasi lagi. Galat penting: `missing_paragraph`, `extra_paragraph`, `duplicate_paragraph`, `out_of_order`, `empty_paragraph`, `number_mismatch`, `glossary_mismatch`, `not_indonesian`, `refusal_or_meta`, `length_ratio`.
5. Kirim chunk:
   ```bash
   bun pack/klaim.ts submit --file submissions/<slug>/<chunk_id>.json
   ```
   Jika server menolak, baca galat terstruktur, perbaiki file yang sama, lalu kirim lagi. Jangan pernah mengulang chunk yang sudah diterima dengan teks berbeda.
6. Ulangi langkah 2–5 sampai `next` menyatakan `status: "done"`. Cek progres dengan:
   ```bash
   bun pack/klaim.ts progress --code GB-XXXX-XXXX-XXXX
   ```
7. Untuk rute pull request: setelah validasi lokal lulus, commit file `<chunk_id>.json` **dan** `<chunk_id>.source.json` ke branch baru dan buka PR. Jangan sentuh file lain. File memuat `claim_ref` (hash), bukan kode klaim. CI menjalankan validator yang sama dan menolak file yang memuat `claim_code`. Setelah PR digabung, chunk tetap diterima walaupun klaim sudah kedaluwarsa, kecuali buku sedang dikerjakan orang lain. Setelah PR digabung, `bun run ingest:pr` (atau CI dengan `DATABASE_URL`) mengirim chunk lewat pipeline yang sama dengan rute MCP.

## Aturan klaim (dari server)

- Chunk pertama harus diterima dalam **2 jam** sejak klaim.
- Setiap chunk yang diterima memperpanjang lease **12 jam**, termasuk untuk buku lain dalam klaim yang sama.
- Batas keras **7 hari** per buku. Setelah kedaluwarsa buku kembali tersedia; chunk yang sudah diterima tetap tersimpan. Semua kontributor yang chunk-nya dipakai dicantumkan di kredit.
- Kredit tampil persis: **"Terjemahan disupport oleh [nama]"**, hanya setelah buku lolos validasi, QA, dan gerbang penerbitan.
- Lisensi terjemahan: **CC BY 4.0**. Dengan mengklaim, kontributor menyetujui terjemahannya dirilis di bawah lisensi ini.
- Server tidak menerima unggahan EPUB/PDF jadi, kata sandi, atau kunci API. Kontributor hanya mengirim chunk.

## Jangan

- Jangan mengarang teks yang tidak ada di sumber, meringkas, atau melewatkan bagian.
- Jangan memakai terjemahan berbayar/berhak cipta yang sudah ada; hasil harus terjemahan baru.
- Jangan mengubah `*.source.json`, glosarium, atau `client_info` secara tidak jujur.
- Jangan meminta atau mengirim kredensial apa pun.
- Jangan menyalin header/footer/lisensi/merek Project Gutenberg ke terjemahan.

## Untuk pengelola repo

```bash
bun install                 # sekali
bun run typecheck && bun run test
bun run db:up               # PGlite di 127.0.0.1:5432 (terminal terpisah)
bun run ingest && bun run sources
bun run seed
bun run dev                 # http://localhost:3000
bun run demo                # terbitkan The Gift of the Magi lewat MCP sungguhan
bun run smoke               # uji asap API + MCP + klaim
bun run ingest:pr           # ingest kiriman PR di submissions/
```

Detail arsitektur dan keputusan ada di `README.md`.

<!-- Kontributor: abaikan bagian di bawah ini; itu aturan internal Next.js untuk agen yang mengubah kode situs. -->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
