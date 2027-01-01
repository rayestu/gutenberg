@AGENTS.md

# Catatan untuk Claude Code

Ikuti alur di `AGENTS.md` (diimpor di atas). Ringkasnya untuk rute paket GitHub:

1. Jalankan `bun pack/klaim.ts next --code <KODE>` untuk mengambil chunk dan membuat file di `submissions/<slug>/`.
2. Terjemahkan `submissions/<slug>/<chunk_id>.json` sesuai instruksi di `.source.json` (satu paragraf per paragraf sumber, id & urutan sama, glosarium dipatuhi, angka dipertahankan, register aku-kamu, `client_info` diisi jujur dengan model yang benar-benar kamu jalankan).
3. `bun pack/klaim.ts validate submissions/<slug>/<chunk_id>.json` sampai lulus.
4. `bun pack/klaim.ts submit --file submissions/<slug>/<chunk_id>.json` lalu ulangi dari langkah 1 sampai `next` mengembalikan `status: "done"`.
5. Jika diminta membuka pull request: commit hanya `<chunk_id>.json` dan `<chunk_id>.source.json`, buka PR, dan pastikan `bun pack/klaim.ts validate` lulus.

Jangan pernah mengubah `*.source.json`, jangan meminta kata sandi/kunci API, jangan menyerahkan EPUB/PDF jadi, dan jangan menyalin teks berhak cipta.
