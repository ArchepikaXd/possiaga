# PosSiaga: Dokumentasi
Tim: tempest. Repositori: [https://github.com/ArchepikaXd/possiaga].
Tautan Aplikasi Daring : [https://possiaga-production.up.railway.app](https://possiaga-production.up.railway.app)

## Nama dan deskripsi
PosSiaga mengubah informasi resmi MAGMA Indonesia menjadi aksi dini di desa: Kartu Resmi,
Paket Siaga (teks WhatsApp, naskah pengeras suara, SMS, poster) dan Rantai Konfirmasi relawan.

## Permasalahan
Informasi resmi sudah ada, tetapi sampai ke warga lewat relawan yang terbatas jumlah dan pelatihannya.
Contoh: Marapi 2023 (Ombudsman menilai rekomendasi radius belum masuk SOP pendakian). Hanya 2.144 Destana
untuk >53.000 desa/kelurahan rawan bencana. Prakiraan longsor Desember 2026 menandai 1.280 kecamatan.

## Fitur utama dan cara kerja
1. Kartu Resmi: status, rekomendasi, waktu persis dari API, dengan sumber, waktu, disclaimer, dan penanda kedaluwarsa.
2. Peta resmi: WMS PVMBG (KRB, zona rekomendasi, ZKGT, prakiraan bulanan, tsunami) + legenda resmi.
3. Draf siaran otomatis saat level berubah/ada letusan baru (jeda 3 jam anti kelelahan peringatan).
4. Paket Siaga: rekomendasi dikutip apa adanya; tambahan hanya konteks (nama desa, jarak berlabel "perhitungan aplikasi").
5. Rantai Konfirmasi: tautan unik per relawan, saluran penyampaian, progres per siaran.
6. Mode Arsip: data lama diberi label ARSIP/SIMULASI, tidak pernah ditampilkan sebagai kondisi terkini.

## Pemanfaatan API MAGMA
status-date, var/:code, ven/latest, ven?page, vona/latest, press-release, list (semua dengan Bearer, server-side,
cache, interval >= 10 menit, jeda 1,5 detik antar permintaan), CAP feed (publik, 3 menit), WMS publik.
Aplikasi tidak memprediksi, menafsirkan ulang, atau mengubah status/level.

## Teknologi
Node.js 22 (tanpa framework), Leaflet 1.9.4, penyimpanan JSON, Docker. Lihat docs/KOMPONEN.md.

## Keamanan
Rahasia hanya di environment/server; .env.example; login koordinator (scrypt, batas percobaan, sesi HttpOnly SameSite=Strict),
perlindungan CSRF (header khusus + JSON), validasi input, tanpa unggah berkas, CSP ketat, HTTPS saat deploy,
tanpa data pribadi selain nama relawan. Hasil `npm audit`: found 0 vulnerabilities.

## Asisten AI yang digunakan
Claude (Anthropic): analisis aturan, perancangan, penulisan kode awal. Gemini: ekstraksi ringkasan dokumentasi API.
Seluruh kode ditinjau dan dipahami oleh tim.

## Batasan dan pengembangan
Belum ada: SMS/telepon (alternatif open source akan didokumentasikan), QR poster, modul longsor/gempa lanjutan,
dasbor multi-kabupaten untuk BPBD.