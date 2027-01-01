# Keamanan

Menemukan celah keamanan, atau kode klaim yang bocor? Jangan buka issue publik. Laporkan secara privat lewat [GitHub Security Advisories](https://github.com/rayestu/gutenberg/security/advisories/new).

Sebelum menjalankan situs ini di internet:

- atur `ADMIN_PASSWORD` minimal 12 karakter (login admin terkunci tanpa itu);
- pakai HTTPS dan isi `APP_URL` dengan alamat publiknya;
- pakai PostgreSQL biasa yang tidak terbuka ke internet;
- jangan pernah meng-commit `.env.local`.
