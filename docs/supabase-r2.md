# Pindah ke Supabase, Cloudflare R2, dan Workers

Database pindah ke Supabase, berkas EPUB/PDF ke bucket R2 privat, dan situs berjalan di Cloudflare Workers. Alamat unduhan tidak berubah. Tanpa pengaturan di bawah, semuanya tetap berjalan lokal seperti biasa.

Kata sandi dan kunci hanya ditulis di `.env.local` atau di pengaturan rahasia hosting. Jangan menulisnya di chat, issue, atau commit.

## 1. Supabase

1. Buat proyek. Pilih region yang dekat dengan pembaca, misalnya Singapura, lalu simpan kata sandi databasenya.
2. Matikan **Data API** di pengaturan proyek. Aplikasi ini tidak memakainya. Sebagai lapisan kedua, `db:migrate` menyalakan Row Level Security di semua tabel.
3. Unduh sertifikat CA di **Database Settings → SSL Configuration**.
4. Salin connection string dari tombol **Connect**, sesuai tempat aplikasi berjalan:

| Aplikasi berjalan di | Sambungan | Port |
|---|---|---|
| Server yang selalu hidup (VPS) | Shared pooler, session mode | 5432 |
| Serverless (misalnya Vercel) | Shared pooler, transaction mode | 6543 |
| Cloudflare Workers | Sambungan langsung, lewat Hyperdrive (langkah 4) | 5432 |

Untuk Workers, skrip di komputer sendiri (`db:migrate`, `qa`, dan lainnya) tetap memakai session mode.

Sambungan langsung (`db.<ref>.supabase.co`) hanya lewat IPv6, kecuali memakai add-on IPv4.

```
DATABASE_URL=postgresql://postgres.<ref>:<kata-sandi>@<host-pooler>:5432/postgres
DATABASE_SSL_CA=/alamat/lengkap/prod-ca.crt
```

Karakter khusus di kata sandi harus ditulis dalam bentuk URL, misalnya `@` menjadi `%40`. Di hosting tanpa berkas, isi `DATABASE_SSL_CA` dengan teks sertifikatnya. Untuk serverless, mulai dengan `PG_POOL_MAX=1`.

## 2. Cloudflare R2

1. Buat bucket `buku-klasik-gratis`. Biarkan privat: jangan nyalakan akses publik.
2. Buat API token dengan izin **Object Read & Write**, khusus untuk bucket itu. Workers tidak memerlukannya karena memakai binding `BOOKS`.

```
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=buku-klasik-gratis
```

Isi keempatnya atau kosongkan semuanya. Kalau hanya sebagian, penerbitan ditolak.

Untuk uji coba, pakai bucket lain. Salinan database yang memakai bucket produksi bisa menghapus berkas asli saat sebuah buku diturunkan.

## 3. Pindahkan data

Lakukan saat tidak ada buku yang sedang diterjemahkan. Perintah dengan `DATABASE_URL=...` di depannya memakai alamat itu, bukan isi `.env.local`.

1. Hentikan situs supaya tidak ada data baru, tetapi biarkan database lama menyala.
2. Terapkan skema terbaru, buat cadangan, dan catat isinya:

   ```bash
   bun run db:migrate
   bun run db:backup
   bun run db:compare
   ```

3. Siapkan Supabase dan pulihkan cadangan ke sana:

   ```bash
   export DATABASE_URL='postgresql://…'
   export DATABASE_SSL_CA=/alamat/lengkap/prod-ca.crt
   bun run db:migrate
   bun scripts/db-backup.ts --restore data/backups/<berkas>.json.gz
   bun run db:compare
   ```

4. Bandingkan kedua hasil `db:compare`. Semua baris harus sama, terutama `bagian diterima`. Kalau ada yang berbeda, berhenti dan tetap pakai database lama.
5. Baru setelah itu ganti `DATABASE_URL` dan isi `R2_*`, lalu nyalakan situs. Untuk Workers, lanjut ke langkah 4.
6. Buku yang sudah terbit masih tersimpan di database. Klik **Bangun ulang** di `/admin` untuk memindahkan berkasnya ke R2.
7. Coba satu unduhan EPUB dan PDF. Simpan database lama sampai yakin semuanya beres.

Untuk kembali, pasang lagi `DATABASE_URL` lama. Data yang masuk setelah perpindahan tidak ikut kembali.

## 4. Cloudflare Workers

Perlu paket **Workers Paid**. Paket gratis membatasi CPU 10 ms per permintaan, sedangkan membangun EPUB dan PDF novel panjang memakai beberapa detik.

1. Masuk: `bunx wrangler login`.
2. Unggah sertifikat CA Supabase, lalu aktifkan untuk Hyperdrive. Perintah kedua memakai ID dari perintah pertama:

   ```bash
   bunx wrangler cert upload certificate-authority --ca-cert /alamat/lengkap/prod-ca.crt --name supabase-ca
   ```

   ```bash
   bunx cf hyperdrive mtls bind --mtls-certificate-id <ID> --enabled
   ```

3. Buat Hyperdrive dengan sambungan langsung Supabase. Cache **harus** dimatikan, karena klaim perlu membaca data terbaru:

   ```bash
   bunx wrangler hyperdrive create buku-klasik-gratis --connection-string="postgres://postgres:<kata-sandi>@db.<ref>.supabase.co:5432/postgres" --caching-disabled --ca-certificate-id <ID> --sslmode verify-full
   ```

4. Di `wrangler.jsonc`, isi ID Hyperdrive dan `APP_URL`.
5. Simpan rahasia di Cloudflare. Untuk QA AI, lakukan hal yang sama dengan `QA_API_KEY`; nilai lain seperti `QA_MODEL` masuk ke `vars`.

   ```bash
   bunx wrangler secret put ADMIN_PASSWORD
   ```

6. Terbitkan dari folder **tanpa** `.env.local`, misalnya clone baru. Isi berkas `.env*` ikut masuk ke dalam Worker:

   ```bash
   bun run cf:deploy
   ```

Setiap 20 menit, Worker menjalankan QA AI untuk satu buku yang menunggu. Satu kali jalan dibatasi 15 menit. Buku yang tiga kali terputus dilewati; jalankan dari komputer sendiri dengan `bun run qa --work <id>`.

Uji di komputer sendiri dengan runtime Workers: salin nilai yang diperlukan ke `.dev.vars`, lalu:

```bash
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE='postgres://…' bun run cf:preview
```

Pakai Postgres sungguhan. PGlite berbagi satu sesi untuk semua sambungan, sehingga permintaan bersamaan bisa gagal.

## Cadangan

`bun run db:backup` mencadangkan database, bukan berkas di R2. Berkas itu bisa dibuat lagi dari database lewat **Bangun ulang**.
