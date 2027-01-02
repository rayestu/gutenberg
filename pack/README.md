# Paket GitHub — rute kontribusi teknis

Paket ini untuk kontributor yang memakai Claude Code, Codex, atau Gemini CLI. Alurnya sama dengan rute MCP: klaim buku di situs, biarkan agen menerjemahkan chunk demi chunk, server memvalidasi dan menerbitkan.

## Persiapan

1. Klaim buku di halaman **Patungan terjemahkan** di situs. Salin kode klaim (`GB-XXXX-XXXX-XXXX`) — hanya tampil sekali.
2. Klon repo ini dan pasang dependensi:
   ```bash
   git clone https://github.com/rayestu/gutenberg.git
   cd gutenberg
   bun install
   ```
3. Atur alamat situs (belum ada alamat publik; untuk pengembangan lokal pakai `http://localhost:3000`):
   ```bash
   export PACK_SERVER_URL="https://situs-kamu"
   ```
4. Buka agen CLI pilihanmu (`claude`, `codex`, atau `gemini`) di folder repo. Agen membaca `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`.

## Perintah

```bash
# 1. Ambil chunk berikutnya; menulis submissions/<slug>/<chunk_id>.json + .source.json
bun pack/klaim.ts next --code GB-XXXX-XXXX-XXXX

# 2. Minta agen mengisi file .json (atau isi sendiri). Jangan ubah .source.json.

# 3. Validasi lokal — validator yang sama dengan server
bun pack/klaim.ts validate submissions/<slug>/<chunk_id>.json

# 4. Kirim ke pipeline (via MCP)
bun pack/klaim.ts submit --file submissions/<slug>/<chunk_id>.json

# 5. Cek progres & sisa lease
bun pack/klaim.ts progress --code GB-XXXX-XXXX-XXXX
```

Agen yang merespons `status: "done"` berarti semua chunk dalam klaim sudah diterima.

## Rute pull request

Setelah `validate` lulus, kamu boleh mengirim lewat PR alih-alih `submit` langsung:

1. Commit hanya `submissions/<slug>/<chunk_id>.json` dan `submissions/<slug>/<chunk_id>.source.json` (jangan commit `node_modules`, `.env*`, atau file lain).
2. Buka PR. CI (`.github/workflows/pack-validate.yml`) menjalankan validator yang sama untuk setiap file di `submissions/`.
3. Setelah PR digabung, `bun run ingest:pr` mengirim semua chunk lewat pipeline yang sama dengan rute MCP (`submitChunk`), lengkap dengan validasi, idempotensi, perpanjangan lease, QA, dan pencatatan model. Di CI, langkah ini berjalan bila rahasia `DATABASE_URL` diatur; jika tidak, pengelola menjalankannya manual.

Kode klaim adalah rahasia dan tidak pernah masuk ke PR. `next` menyimpannya di `submissions/<slug>/.klaim` (diabaikan git), sedangkan file `.json` hanya memuat `claim_ref`, yaitu hash kode itu. CI menolak file yang memuat `claim_code` (format lama). PR yang digabung setelah klaim kedaluwarsa tetap diterima dan dikreditkan, kecuali buku itu sedang dikerjakan orang lain.

## Format file

`<chunk_id>.source.json` (dibuat server, jangan diubah):

```json
{
  "chunk_id": "w6417-c000",
  "work": { "id": 6417, "slug": "the-gift-of-the-magi-7256", "title": "The Gift of the Magi", "author": "O. Henry" },
  "heading": null,
  "prompt_version": "id-en-v1.aku-kamu",
  "glossary": [{ "term": "Della", "rendering": "Della", "kind": "character" }],
  "source_paragraphs": [{ "id": "p0001", "text": "..." }]
}
```

`<chunk_id>.json` (diisi kontributor/agen):

```json
{
  "claim_ref": "sha256 dari kode klaim, diisi otomatis",
  "chunk_id": "w6417-c000",
  "work": { "id": 6417, "slug": "the-gift-of-the-magi-7256", "title": "The Gift of the Magi", "author": "O. Henry" },
  "client_info": { "model": "nama-model", "provider": "penyedia", "client": "claude-code", "version": "1.0" },
  "paragraphs": [{ "id": "p0001", "text": "..." }]
}
```

`client_info` dicatat apa adanya di halaman buku dan di dalam EPUB/PDF. Laporkan model yang benar-benar kamu pakai.

## Aturan klaim

- **2 jam** untuk chunk pertama sejak klaim; klaim gugur bila lewat.
- Setiap chunk yang diterima memperpanjang lease **12 jam**, termasuk untuk buku lain dalam klaim yang sama.
- Batas keras **7 hari** per buku.
- Chunk yang sudah diterima tetap tersimpan bila klaim kedaluwarsa; kontributor berikutnya melanjutkan chunk yang belum ada.
- Semua kontributor yang chunk-nya dipakai dicantumkan di kredit.
- Kredit persis: **"Terjemahan disupport oleh [nama]"** — hanya setelah lolos validasi, QA, dan gerbang penerbitan.
- Lisensi: **CC BY 4.0**.

## Masalah umum

| Pesan | Arti & tindakan |
|---|---|
| `claim_expired` | Lease habis. Klaim ulang buku di situs; chunk yang sudah diterima tidak hilang. |
| `invalid_code` | Periksa format `GB-XXXX-XXXX-XXXX` (huruf besar, tanpa spasi). |
| `chunk_already_completed` | Chunk sudah diterima dengan teks lain. Jangan kirim ulang; panggil `next` untuk chunk berikutnya. |
| `missing_paragraph` / `out_of_order` | Jumlah/id/urutan paragraf tidak sama dengan sumber. Mulai lagi dari template. |
| `glossary_mismatch` | Padanan glosarium tidak dipakai persis. Perbaiki nama/istilah. |
| `number_mismatch` | Angka dari sumber hilang di terjemahan. |
| `not_indonesian` | Teks masih terdeteksi berbahasa sumber (Inggris atau Belanda). Terjemahkan seluruhnya. |
| `refusal_or_meta` | Ada kalimat penolakan, catatan model, atau pagar kode markdown. Keluarkan hanya terjemahan. |
