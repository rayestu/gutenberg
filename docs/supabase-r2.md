# Pindah ke Supabase dan Cloudflare R2

Database pindah ke Supabase, berkas EPUB/PDF ke bucket R2 privat. Alamat unduhan tidak berubah. Tanpa pengaturan di bawah, semuanya tetap berjalan lokal seperti biasa.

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

Sambungan langsung (`db.<ref>.supabase.co`) hanya lewat IPv6, kecuali memakai add-on IPv4.

```
DATABASE_URL=postgresql://postgres.<ref>:<kata-sandi>@<host-pooler>:5432/postgres
DATABASE_SSL_CA=/alamat/lengkap/prod-ca.crt
```

Karakter khusus di kata sandi harus ditulis dalam bentuk URL, misalnya `@` menjadi `%40`. Di hosting tanpa berkas, isi `DATABASE_SSL_CA` dengan teks sertifikatnya. Untuk serverless, mulai dengan `PG_POOL_MAX=1`.

## 2. Cloudflare R2

1. Buat bucket `buku-klasik-gratis`. Biarkan privat: jangan nyalakan akses publik.
2. Buat API token dengan izin **Object Read & Write**, khusus untuk bucket itu.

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
5. Baru setelah itu ganti `DATABASE_URL` dan isi `R2_*`, lalu nyalakan situs.
6. Buku yang sudah terbit masih tersimpan di database. Klik **Bangun ulang** di `/admin` untuk memindahkan berkasnya ke R2.
7. Coba satu unduhan EPUB dan PDF. Simpan database lama sampai yakin semuanya beres.

Untuk kembali, pasang lagi `DATABASE_URL` lama. Data yang masuk setelah perpindahan tidak ikut kembali.

## Cadangan

`bun run db:backup` mencadangkan database, bukan berkas di R2. Berkas itu bisa dibuat lagi dari database lewat **Bangun ulang**.
