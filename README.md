# PosSiaga
Dari peringatan resmi MAGMA ke aksi dini di desa.

## Jalankan (satu perintah, tanpa kredensial)
docker compose up --build
Buka http://localhost:3000. Tanpa Docker: Node.js >= 20, lalu `node src/server.mjs`.
Kata sandi koordinator: lihat log (tercetak sekali) atau set ADMIN_PASSWORD.
Tanpa token, aplikasi memakai snapshot di seed/ dan menandainya "DATA ARSIP".

## Data langsung (opsional)
Isi APP_ID dan APP_SECRET di .env, jalankan `node cli.mjs login` (maks 1x/jam),
lalu server memperbarui data otomatis. Server-side only; rahasia tidak pernah ke klien.

## HTTPS
docker compose --profile https up -d   (set DOMAIN, TRUST_PROXY=1, COOKIE_SECURE=1)