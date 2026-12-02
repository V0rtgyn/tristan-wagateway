# Tristan Whatsapp Gateway

Platform WhatsApp gateway modern untuk bisnis: kelola beberapa perangkat WhatsApp, kirim pesan lewat dashboard atau API, jalankan siaran massal, dan balas pelanggan secara otomatis.

Dibangun dengan **Node.js + Express 5**, **Baileys 7**, **SQLite (better-sqlite3)**, dan **React 19 + Vite + Tailwind CSS 4**.

**Produksi:** <https://wagateway.tristan.center>

---

## Fitur

- **Multi perangkat** — hubungkan beberapa nomor WhatsApp dalam satu akun. Setiap perangkat memiliki token API, webhook, dan status koneksi sendiri.
- **QR & pairing code** — hubungkan WhatsApp lewat scan QR atau kode pairing. Sesi disimpan di folder `sessions/` dan dipulihkan otomatis saat server restart.
- **Kirim pesan & media** — teks, gambar, video, audio, dan dokumen. Nomor lokal (`08xx`) dinormalisasi ke format internasional (`628xx`).
- **Siaran massal** — kirim ke ratusan kontak dengan jeda otomatis, penjadwalan, personalisasi `{{nama}}`, dan laporan status per penerima.
- **Kotak pesan** — riwayat pesan keluar dan masuk, filter status/perangkat, pencarian, kirim ulang pesan gagal, dan pembatalan pesan terjadwal.
- **Template** — simpan pesan yang sering dipakai, lengkap dengan kategori dan variabel personalisasi.
- **Kontak & impor** — buku alamat dengan tag, impor CSV/daftar nomor, dan pengiriman langsung dari kontak.
- **Auto reply** — balas pesan masuk berdasarkan kata kunci (`contains`, `exact`, `starts_with`) per perangkat.
- **Webhook realtime** — notifikasi `message.sent`, `message.failed`, `message.incoming`, dan event perangkat, ditandatangani HMAC-SHA256.
- **API kompatibel Fonnte** — `POST /send` dengan header `Authorization: <token-perangkat>`.
- **Panel Owner** — dashboard khusus pemilik platform untuk memantau seluruh pengguna, perangkat, lalu lintas pesan, kesehatan runtime, dan mengubah paket pengguna.
- **Proteksi login** — Cloudflare Turnstile pada halaman masuk dan pendaftaran, dengan verifikasi token di server.
- **Landing page & dashboard** — UI Bahasa Indonesia yang responsif, termasuk halaman dokumentasi API interaktif.
- **Tema terang & gelap** — pilihan tampilan di landing page, halaman masuk, dashboard, dan Pengaturan. Preferensi disimpan di perangkat dan mengikuti tema sistem saat pertama kali dibuka.

---

## Menjalankan

Prasyarat: **Node.js 20+** dan npm.

```bash
npm install
cp .env.example .env   # sesuaikan JWT_SECRET
npm run dev
```

- Dashboard & API: `http://localhost:3210`
- Vite dev server (jika memakai `npm run dev`): `http://localhost:5173` dengan proxy API ke port 3210.

### Mode produksi

```bash
npm run build
npm start
```

Server menyajikan hasil build frontend dari folder `dist/`.

### Deploy dengan systemd, nginx, dan Cloudflare Tunnel

Template konfigurasi tersedia di folder `deploy/`:

```bash
# Aplikasi (Node.js di port 3210)
cp deploy/wagateway.service /etc/systemd/system/wagateway.service
systemctl daemon-reload
systemctl enable --now wagateway

# Reverse proxy HTTP -> 127.0.0.1:3210
cp deploy/nginx.conf /etc/nginx/sites-available/wagateway
ln -sf /etc/nginx/sites-available/wagateway /etc/nginx/sites-enabled/wagateway
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

# Cloudflare Tunnel (setelah tunnel dibuat dan DNS diarahkan)
cp deploy/cloudflared.yml.example /etc/cloudflared/config.yml
# sesuaikan TUNNEL_UUID dan salin credentials JSON ke /etc/cloudflared/
systemctl enable --now cloudflared
```

Update produksi:

```bash
cd /root/wagateway
./deploy/update.sh
```

### Akun demo

| Email | Kata sandi |
| --- | --- |
| `demo@tristan.id` | `demo123` |

Akun demo berisi contoh perangkat, pesan, kampanye, kontak, template, dan aturan auto-reply. Hapus folder `data/` lalu restart server untuk membuat ulang data demo dari nol. Set `SEED_DEMO=false` untuk menonaktifkannya.

### Panel Owner

Set `OWNER_EMAIL` ke email pemilik platform di `.env`, lalu restart layanan. Akun dengan email tersebut otomatis mendapat akses **Panel Owner** di `/app/owner`, dan akun baru yang mendaftar dengan email itu langsung menjadi owner.

Panel Owner menampilkan ringkasan lintas pengguna: total pengguna dan perangkat, lalu lintas pesan 14 hari, tingkat keberhasilan pengiriman, kesehatan runtime (uptime, memori, ukuran database, sesi WhatsApp), distribusi paket, pengguna teraktif, daftar pengguna, seluruh perangkat, serta log pesan platform. Pemilik juga dapat mengubah paket pengguna langsung dari tabel.

Akses ini dilindungi di server: seluruh endpoint `/api/admin/*` menolak akun non-owner dengan **403**.

```bash
# Promosikan akun yang sudah terdaftar tanpa mengubah data lain
# (cukup set OWNER_EMAIL lalu restart)
OWNER_EMAIL=owner@tristan.center
```

### Cloudflare Turnstile

Isi `TURNSTILE_SITE_KEY` dan `TURNSTILE_SECRET_KEY` di `.env` untuk mengaktifkan proteksi bot pada halaman masuk dan pendaftaran. Buat widget **Managed** di dashboard Cloudflare Turnstile, lalu tambahkan domain aplikasi (misalnya `wagateway.tristan.center`, `localhost`, dan `127.0.0.1`).

- Server memverifikasi token ke `siteverify` Cloudflare sebelum memproses login/register.
- Bila kedua variabel kosong, Turnstile otomatis nonaktif dan form tetap berjalan seperti biasa.
- Bila layanan verifikasi Cloudflare tidak dapat dihubungi, server menolak permintaan dengan **503** agar tidak terjadi bypass.
- Site key dikirim ke browser lewat `GET /api/config`; secret key hanya tersimpan di server.

### Tema terang & gelap

Tombol tema tersedia di navbar landing page, halaman masuk/daftar, header dashboard, dan kartu **Tampilan** di menu **Pengaturan**. Pilihan disimpan di `localStorage` (`tristan-theme`), sedangkan kunjungan pertama mengikuti preferensi sistem operasi. Widget Turnstile ikut menyesuaikan tema, dan grafik dashboard memakai variabel warna khusus tema.

---

## Konfigurasi `.env`

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PORT` | `3210` | Port server HTTP. |
| `NODE_ENV` | `development` | Set `production` untuk cache aset statis. |
| `JWT_SECRET` | — | Secret penandatangan JWT. **Wajib diganti** di produksi. |
| `DATA_DIR` | `./data` | Lokasi database SQLite. |
| `SESSION_DIR` | `./sessions` | Lokasi sesi Baileys per perangkat. |
| `SEED_DEMO` | `true` | Seed akun dan data demo saat database kosong. |
| `OWNER_EMAIL` | — | Email pemilik platform yang otomatis mendapat akses Panel Owner. |
| `COOKIE_SECURE` | `false` | Set `true` bila diakses lewat HTTPS. |
| `CORS_ORIGIN` | semua | Daftar origin dipisah koma, opsional. |
| `TRUST_PROXY` | `false` | Set `true` jika berada di belakang reverse proxy. |
| `TURNSTILE_SITE_KEY` | — | Site key Cloudflare Turnstile (publik). |
| `TURNSTILE_SECRET_KEY` | — | Secret key Cloudflare Turnstile (server saja). |
| `BAILEYS_LOG` | `silent` | Level log Baileys: `silent`, `error`, `warn`, `info`, `debug`. |

---

## API Publik

Autentikasi menggunakan token perangkat yang bisa disalin dari halaman **Perangkat**.

### Kirim pesan

```bash
curl -X POST "http://localhost:3210/send" \
  -H "Authorization: TOKEN_PERANGKAT" \
  -H "Content-Type: application/json" \
  -d '{
    "target": "628123456789",
    "message": "Halo Kak! Pesanan #TRX-88213 sudah dikirim."
  }'
```

Respons sukses:

```json
{
  "status": true,
  "message": "Pesan berhasil masuk antrean pengiriman.",
  "count": 1,
  "schedule": "2026-12-02T13:30:00.000Z",
  "data": [
    { "id": "msg_8f3a...", "target": "628123456789@s.whatsapp.net" }
  ]
}
```

Respons gagal:

```json
{ "status": false, "reason": "Perangkat belum terhubung ke WhatsApp." }
```

### Parameter utama

| Parameter | Wajib | Keterangan |
| --- | --- | --- |
| `target` | Ya | Nomor tujuan atau ID grup (`...@g.us`). Bisa dipisah koma. |
| `message` | Ya (teks) | Isi pesan. |
| `type` | Tidak | `text` (default), `image`, `video`, `audio`, `document`. |
| `url` / `file` | Ya (media) | URL http(s) media. |
| `schedule` | Tidak | Jadwal ISO 8601, mis. `2026-12-31T10:00:00+07:00`. |
| `delay` | Tidak | Jeda antar penerima dalam detik (0–3600). |
| `countryCode` | Tidak | Default `62` untuk normalisasi nomor lokal. |
| `recipients` | Tidak | Array `{ "phone": "628...", "name": "Budi" }`. |

Endpoint lain:

- `POST /api/v1/send` — alias endpoint kirim pesan.
- `GET /api/v1/device` — status perangkat dan koneksi.
- `GET /api/health` — health check server.

Batas API publik: **120 permintaan/menit** per alamat IP dan maksimal **500 tujuan** per permintaan.

---

## Webhook

Atur URL webhook pada pengaturan perangkat. Gateway mengirim `POST` JSON dengan header:

- `X-Tristan-Event` — nama event.
- `X-Tristan-Signature` — HMAC-SHA256 dari body mentah menggunakan webhook secret perangkat.

Event yang tersedia: `message.sent`, `message.failed`, `message.incoming`, `device.connected`, `device.disconnected`, `device.logged_out`, `device.error`.

Contoh payload:

```json
{
  "event": "message.sent",
  "device": { "id": "dev_...", "name": "CS Utama", "phone": "6281234567890", "status": "connected" },
  "data": { "id": "msg_...", "direction": "out", "type": "text", "target": "628123456789@s.whatsapp.net", "status": "sent" },
  "timestamp": "2026-12-02T06:30:01.000Z"
}
```

---

## Struktur Proyek

```
.
├── client/                 # Frontend React + Vite
│   ├── public/             # Aset publik (favicon)
│   └── src/
│       ├── components/     # Layout, UI primitives, picker, preview
│       ├── lib/            # API client & helper format
│       └── pages/          # Landing, auth, dan seluruh halaman dashboard
├── server/                 # Backend Express
│   ├── routes/             # Auth, devices, messages, campaigns, dll.
│   ├── db.js               # Skema SQLite + seed demo
│   ├── devices.js          # Manajemen koneksi Baileys
│   ├── messaging.js        # Pipeline kirim, scheduler, auto-reply
│   └── index.js            # Entrypoint server
├── data/                   # Database SQLite (dibuat otomatis)
├── sessions/               # Sesi Baileys per perangkat (dibuat otomatis)
└── dist/                   # Hasil build frontend
```

---

## Catatan Keamanan & Operasional

- Tristan menggunakan koneksi **WhatsApp Web melalui Baileys**, bukan API resmi Meta. Gunakan nomor khusus bisnis dan patuhi kebijakan WhatsApp.
- Hindari mengirim pesan massal tanpa jeda. Mulai dari volume kecil, hangatkan nomor secara bertahap, dan tanggapi pesan masuk.
- Jangan bagikan token perangkat atau `JWT_SECRET`. Putar token dari halaman Perangkat jika token bocor.
- Untuk produksi, jalankan di balik HTTPS/reverse proxy, set `COOKIE_SECURE=true`, `TRUST_PROXY=true`, dan ganti `JWT_SECRET` dengan string acak yang panjang.
- Folder `data/` dan `sessions/` berisi data sensitif. Cadangkan secara aman dan jangan commit ke repositori.

---

## Lisensi

MIT.