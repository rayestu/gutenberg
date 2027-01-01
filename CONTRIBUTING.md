# Ikut berkontribusi

Ada dua cara membantu, dan keduanya tidak butuh akun di situs kami.

## Menerjemahkan buku

1. Buka halaman **Patungan terjemahkan** di situs, pilih buku, dan klaim.
2. Ikuti instruksi yang muncul. Lewat Claude, tidak ada yang perlu dipasang selain konektor. Lewat terminal, baca [pack/README.md](pack/README.md).

Kode klaim adalah rahasia. Jangan menulisnya di issue, commit, atau pull request.

## Memperbaiki kode atau terjemahan

- Kesalahan terjemahan atau hak cipta: [buka issue](https://github.com/rayestu/gutenberg/issues) dengan judul buku, kalimatnya, dan saranmu.
- Perubahan kode: fork, buat branch, lalu pastikan ini lulus sebelum membuka pull request:

  ```bash
  bun install
  bun run typecheck
  bun run test
  ```

  Uji integrasi butuh database (`bun run db:up`) dan dilewati bila tidak ada. Jalankan pada database pengembangan, bukan yang berisi terjemahan sungguhan.

## Lisensi kontribusi

Dengan mengirim kode, kamu setuju kode itu dirilis di bawah [MIT](LICENSE). Dengan mengirim terjemahan, kamu setuju terjemahan itu dirilis di bawah [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.id). Kirim hanya hasil kerjamu sendiri; jangan menyalin terjemahan yang masih dilindungi hak cipta.
