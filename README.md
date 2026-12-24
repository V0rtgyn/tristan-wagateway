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
- **Kontak & impor** — buku alamat dengan tag, impor CSV (termasuk ekspor Google Contacts)/daftar nomor, dan pengiriman langsung dari kontak.
- **Auto reply** — balas pesan masuk berdasarkan kata kunci (`contains`, `exact`, `starts_with`) per perangkat.
- **Webhook realtime** — notifikasi `message.sent`, `message.failed`, `message.incoming`, dan event perangkat, ditandatangani HMAC-SHA256.
- **API kompatibel Fonnte** — `POST /send` dengan header `Authorization: <token-perangkat>`.
- **Panel Owner** — dashboard khusus pemilik platform untuk memantau seluruh pengguna, perangkat, lalu lintas pesan, laporan keuangan, kesehatan runtime, dan mengubah paket pengguna.
- **Paket & pembayaran** — checkout langganan Starter, Pro, Bisnis, dan Enterprise lewat SUIPAY (QRIS, Virtual Account, GoPay, OVO, DANA, ShopeePay, LinkAja), dengan masa aktif otomatis, perpanjangan, dan riwayat transaksi.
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

Untuk pengembangan lokal, set `SEED_DEMO=true` (dan `NODE_ENV` bukan `production`) sebelum menjalankan server dengan database kosong. Server membuat akun `demo@tristan.id` berisi contoh perangkat, pesan, kampanye, kontak, template, dan aturan auto-reply, lalu mencetak kata sandi acaknya di log. Akun demo tidak pernah dibuat di produksi.

### Panel Owner

Set `OWNER_EMAIL` ke email pemilik platform di `.env`, lalu restart layanan. Selama belum ada admin, akun dengan email tersebut dipromosikan saat server start dan mendapat akses **Panel Owner** di `/app/owner`. Daftarkan akun owner dulu, lalu restart layanan. Setelah ada admin, `OWNER_EMAIL` tidak lagi mempromosikan siapa pun; mendaftar dengan email itu juga tidak memberi akses owner.

Panel Owner menampilkan ringkasan lintas pengguna: total pengguna dan perangkat, lalu lintas pesan 14 hari, tingkat keberhasilan pengiriman, kesehatan runtime (uptime, memori, ukuran database, sesi WhatsApp), distribusi paket, pengguna teraktif, daftar pengguna, seluruh perangkat, serta log pesan platform. Pemilik juga dapat mengubah paket pengguna langsung dari tabel.

Akses ini dilindungi di server: seluruh endpoint `/api/admin/*` menolak akun non-owner dengan **403**.

```bash
# Promosikan akun yang sudah terdaftar tanpa mengubah data lain
# (set OWNER_EMAIL lalu restart; hanya berlaku selama belum ada admin)
OWNER_EMAIL=owner@tristan.center
```

### Pembayaran SUIPAY

Halaman **Paket & Pembayaran** (`/app/billing`) memakai [SUIPAY](https://suipay.space) untuk membeli atau memperpanjang paket berbayar. Katalognya mencakup seluruh segmen konsumen:

| Paket | Harga/bulan | Pesan/bulan | Perangkat | Segmen |
| --- | ---: | ---: | ---: | --- |
| Gratis | Rp0 | 500 | 1 | Mencoba / personal |
| Starter | Rp39.000 | 3.000 | 2 | Freelancer & UMKM baru |
| Pro | Rp99.000 | 10.000 | 3 | Bisnis yang tumbuh |
| Bisnis | Rp299.000 | 1.000.000 | 10 | Operasional volume tinggi |
| Enterprise | Rp999.000 | 5.000.000 | 25 | Korporat & agency multi-cabang |

Durasi yang tersedia: 1, 3, 6, atau 12 bulan. Paket aktif otomatis setelah pembayaran dikonfirmasi. Checkout menolak paket yang lebih rendah dari paket aktif; paket yang sama diperpanjang, paket lebih tinggi melakukan upgrade.

Aktifkan di `.env`:

```bash
SUIPAY_API_KEY=sui-api-key_...
SUIPAY_WEBHOOK_SECRET=sui-webhook-key_...
PUBLIC_URL=https://wagateway.tristan.center   # opsional jika reverse proxy sudah meneruskan host
```

- API key dan Webhook Signing Secret dibuat di **Dashboard SUIPAY → API Keys**. Jangan menaruh API key di frontend; seluruh request ke SUIPAY dilakukan server.
- Server membuat Virtual Account/QRIS/e-wallet lewat `POST /payin`, lalu memverifikasi notifikasi di `POST /api/billing/webhook` dengan **SHA-256** dari seluruh field kecuali `sign`, diurutkan ascending, ditambah `&key=<SUIPAY_WEBHOOK_SECRET>`. Secret hanya tersimpan di server.
- Webhook membalas `ok` agar SUIPAY tidak mengulang notifikasi. Status juga bisa dicek ulang dari tombol **Cek status** (`POST /api/billing/payments/:id/sync`), yang memakai endpoint `query-order`.
- `PUBLIC_URL` dipakai untuk `callback_url` dan `return_url`. Bila kosong, server memakai header `X-Forwarded-Proto` dan `Host` dari reverse proxy.
- Bila `SUIPAY_API_KEY` kosong, halaman tetap dapat dibuka tetapi checkout ditolak **503** dan UI menampilkan bahwa pembayaran online belum aktif.
- Paket berbayar yang melewati `plan_expires_at` diturunkan otomatis ke **Gratis**. Penyapuan berjalan saat server start dan setiap jam; tanggal berakhir juga diperpanjang otomatis jika pengguna membayar paket yang sama sebelum masa aktif habis.

Tabel `payments` menyimpan order, nominal, metode, status, dan respons SUIPAY. Perubahan paket tercatat di `plan_history` dengan sumber `payment` atau `expired`, sehingga laporan keuangan Panel Owner ikut menghitung pendapatan.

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
| `HOST` | `127.0.0.1` | Alamat bind server. Set `0.0.0.0` hanya jika memang perlu diakses langsung dari jaringan. |
| `NODE_ENV` | `development` | Set `production` untuk cache aset statis. |
| `JWT_SECRET` | — | Secret penandatangan JWT. **Wajib diganti** di produksi. |
| `DATA_DIR` | `./data` | Lokasi database SQLite. |
| `SESSION_DIR` | `./sessions` | Lokasi sesi Baileys per perangkat. |
| `SEED_DEMO` | `false` | Set `true` untuk seed akun dan data demo saat database kosong (diabaikan bila `NODE_ENV=production`). |
| `OWNER_EMAIL` | — | Email pemilik platform; dipromosikan saat start hanya jika belum ada admin. |
| `COOKIE_SECURE` | `false` | Set `true` bila diakses lewat HTTPS. |
| `CORS_ORIGIN` | semua | Daftar origin dipisah koma, opsional. |
| `RLRADIUS_CORS_ORIGIN` | kosong | Allowlist origin panel RLRADIUS `/send-message` (dipisah koma). Kosong/`*` = tidak ada header CORS (fail-closed). |
| `TRISTAN_SEND_SIGNATURE_MODE` | `off` | Saklar bertahap signature `/send`: `off` (legacy diterima), `warn` (diterima + dicatat), `enforce` (tanpa HMAC v1 → `401`). Kosong = `off`. |
| `TRISTAN_REQUIRE_SEND_SIGNATURE` | `false` | Alias boolean lama; `1` = `enforce`, `0` = `off`, hanya dipakai bila `TRISTAN_SEND_SIGNATURE_MODE` kosong/tidak diset. Bila keduanya bertentangan, MODE eksplisit menang + peringatan log. |
| `TRISTAN_SEND_SIGNATURE_BUSINESS_MODES` | — | Override per `business_code` (JSON `{"PPOB":"warn"}`). |
| `TRISTAN_SEND_SIGNATURE_DEVICE_MODES` | — | Override per device id (JSON `{"dev_xxx":"enforce"}`); kolom `devices.signature_mode` juga didukung. |
| `TRUST_PROXY` | `false` | Set `true` jika berada di belakang reverse proxy di host yang sama (hanya proxy loopback yang dipercaya). |
| `TURNSTILE_SITE_KEY` | — | Site key Cloudflare Turnstile (publik). |
| `TURNSTILE_SECRET_KEY` | — | Secret key Cloudflare Turnstile (server saja). |
| `SUIPAY_API_KEY` | — | API key SUIPAY untuk membuat pembayaran (server saja). |
| `SUIPAY_WEBHOOK_SECRET` | — | Webhook Signing Secret SUIPAY untuk verifikasi notifikasi. |
| `SUIPAY_BASE_URL` | `https://api.suipay.space/api/merchant` | Base URL API SUIPAY. |
| `PUBLIC_URL` | dari request | URL publik untuk `callback_url` dan `return_url` pembayaran. |
| `BAILEYS_LOG` | `silent` | Level log Baileys: `silent`, `error`, `warn`, `info`, `debug`. |
| `WA_PACE_*` | lihat `.env.example` | Ambang ritme pengiriman anti-peninjauan (jeda, kuota, mundur, dedup). |
| `WA_TIMEZONE` | `Asia/Jakarta` | Zona waktu untuk placeholder `{{tanggal}}`/`{{waktu}}`. |

---

## API Publik

Autentikasi menggunakan token perangkat yang bisa disalin dari halaman **Perangkat**.

### Verifikasi tanda tangan bertahap

Jalur token perangkat (`/send`, `/api/v1/send`) mendukung HMAC v1 opsional dengan
`X-Tristan-Signature: t=<unix>,v1=<hex>` dan `X-Tristan-Key-Id`. Default tetap
kompatibel: tanpa header, request legacy diterima. Saklar
`TRISTAN_SEND_SIGNATURE_MODE` dapat dinaikkan bertahap `off → warn → enforce`;
`enforce` menolak request tanpa HMAC v1 valid dengan `401` (termasuk cabang token
perangkat di `/api/internal/send-message`). Bila MODE kosong, alias lama
`TRISTAN_REQUIRE_SEND_SIGNATURE=1` dipakai; bila MODE diisi eksplisit, MODE
menang dan konflik dengan alias dicatat sebagai peringatan. Rollout dapat
dipersempit per perangkat (kolom `devices.signature_mode` atau
`TRISTAN_SEND_SIGNATURE_DEVICE_MODES`) dan per `business_code`
(`TRISTAN_SEND_SIGNATURE_BUSINESS_MODES`; pemetaan pemilik mengikuti
`TRISTAN_INTERNAL_BUSINESS_USERS`), sehingga konsumen yang belum siap tidak
terputus. Jalur `X-Tristan-Internal-Key` tidak terpengaruh dan tetap wajib
HMAC v1. `Idempotency-Key` tetap didukung pada semua mode.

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
| `rotate` | Tidak | `true` untuk menyebar pesan ke **seluruh perangkat terhubung** milik akun, bukan hanya perangkat yang dipakai memanggil. |
| `countryCode` | Tidak | Default `62` untuk normalisasi nomor lokal. |
| `recipients` | Tidak | Array `{ "phone": "628...", "name": "Budi" }`. |

Endpoint lain:

- `POST /api/v1/send` — alias endpoint kirim pesan.
- `GET /api/v1/device` — status perangkat, koneksi, dan **ritme kirim** (`pacing`).
- `GET /api/health` — health check server.

Batas API publik: **120 permintaan/menit** per alamat IP dan maksimal **500 tujuan** per permintaan.

### Placeholder pesan

Isi pesan mendukung placeholder yang diganti otomatis per penerima saat
pengiriman (tanggal/waktu mengikuti jadwal kirim, zona `WA_TIMEZONE`, default
`Asia/Jakarta`).

Tiga gaya penulisan dikenali: `{{token}}`, `{token}`, dan `%token%`. Gaya
kurung tunggal dan persen hanya mengganti token yang dikenal, sehingga teks
biasa seperti `100%` tidak ikut berubah. Placeholder tak dikenal dibiarkan apa
adanya; token dikenal yang datanya kosong menjadi string kosong (kecuali nama →
`Kak`).

**Data pelanggan**

| Placeholder | Arti | Sumber |
| --- | --- | --- |
| `{{nama}}`, `{{name}}`, `{{first_name}}` | Nama depan penerima | nama target / buku kontak |
| `{{nama_lengkap}}`, `{{full_name}}` | Nama lengkap penerima | nama target / buku kontak |
| `{{email}}` | Email penerima | kolom email buku kontak |
| `{{kota}}`, `{{city}}` | Kota penerima | kolom kota buku kontak |
| `{{tag}}`, `{{tags}}` | Tag penerima | kolom tag buku kontak |

**Nomor**

| Placeholder | Arti |
| --- | --- |
| `{{phone}}`, `{{nomor}}`, `{{number}}`, `{sender}` | Nomor WhatsApp penerima |

**Waktu & salam**

| Placeholder | Arti | Contoh |
| --- | --- | --- |
| `{{tanggal}}`, `{{date}}` | Tanggal kirim | 7 Desember 2026 |
| `{{hari}}`, `{day}` | Nama hari kirim | Senin |
| `{{bulan}}` | Nama bulan kirim | Desember |
| `{{tahun}}` | Tahun kirim | 2026 |
| `{{waktu}}`, `{{time}}` | Jam kirim | 14.35 WIB |
| `{{salam}}`, `{greeting}` | Salam otomatis dari jam kirim | Pagi/Siang/Sore/Malam |

**Data transaksi** — diisi lewat field `vars` pada `POST /send` atau `vars` per
penerima.

| Placeholder | Arti | Field `vars` |
| --- | --- | --- |
| `{{order_id}}`, `{{nomor_pesanan}}` | Nomor pesanan | `order_id` |
| `{{total_amount}}`, `{{total}}` | Total tagihan | `total_amount` |
| `{{tracking_number}}`, `{{resi}}` | Nomor resi | `tracking_number` |
| `{{invoice}}` | Nomor invoice | `invoice` |
| `{{produk}}`, `{{product}}` | Nama produk | `produk` |
| `{{paket}}`, `{{plan}}` | Nama paket | `paket` |
| `{{harga}}`, `{{price}}` | Harga | `harga` |
| `{{jatuh_tempo}}`, `{{due_date}}` | Jatuh tempo | `jatuh_tempo` |

**Perangkat pengirim**

| Placeholder | Arti |
| --- | --- |
| `{{pengirim}}`, `{{sender_name}}` | Nama perangkat pengirim |
| `{{nomor_pengirim}}`, `{{sender}}`, `{{sender_phone}}` | Nomor perangkat pengirim |
| `{{email_pengirim}}`, `{{sender_email}}` | Email akun pemilik perangkat |

Contoh variabel transaksi:

```bash
curl -X POST https://wagateway.tristan.center/send \
  -H "Authorization: <token-perangkat>" \
  --data-urlencode "target=6281234567890" \
  --data-urlencode "message=Halo {{nama}}, pesanan {{order_id}} sebesar {{total_amount}} sedang dikirim. Resi {{tracking_number}}." \
  --data-urlencode 'vars={"order_id":"TRX-88213","total_amount":"Rp150.000","tracking_number":"JX12345678"}'
```

### Ritme pengiriman (anti-peninjauan WhatsApp)

Gateway memperlakukan pesan sebagai lalu-lintas percakapan, bukan siaran mesin,
agar nomor yang ditautkan tidak mudah kena tinjauan WhatsApp. Semua ini berlaku
otomatis tanpa konfigurasi:

- **Jeda acak** antar pesan per perangkat (bukan jeda tetap yang mudah dikenali).
- **Pemanasan** setelah perangkat lama menganggur: jeda ganda pada puluhan pesan pertama.
- **Cooldown** singkat setelah sekumpulan pesan beruntun.
- **Kuota bergulir** per jam dan per hari; kelebihan **ditunda** (bukan gagal) lalu
  dikirim saat kuota terbuka.
- **Jeda per penerima**: pesan ke nomor yang sama tidak dikirim beruntun.
- **Mundur eksponensial** saat WhatsApp membalas batas laju (429/flood); pesan
  dijadwalkan ulang otomatis hingga batas `WA_PACE_MAX_RETRY`.
- **Jam tenang** untuk kampanye siaran (default 22:00–06:00) diperlambat.
- **Pencegah duplikat**: isi identik ke penerima yang sama dalam jendela waktu dilewati.
- **Rotasi perangkat** lewat parameter `rotate` untuk menyebar volume ke beberapa nomor.

Semua ambang dapat diatur lewat variabel `WA_PACE_*` (lihat `.env.example`).

---

## Webhook

Atur URL webhook pada pengaturan perangkat. Gateway mengirim `POST` JSON dengan header:

- `X-Tristan-Event` — nama event.
- `X-Tristan-Signature` — HMAC-SHA256 dari body mentah menggunakan webhook secret perangkat.

Event yang tersedia: `message.sent`, `message.failed`, `message.incoming`, `message.deferred`, `device.connected`, `device.disconnected`, `device.logged_out`, `device.error`.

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

## Integrasi RLRADIUS (Vendor ON-PREMISE)

Gateway dapat dipakai sebagai pengganti `waonpremise` untuk panel RLRADIUS.
Protokolnya mengikuti dokumentasi [rapani/waonpremise](https://github.com/rapani/waonpremise):

| Item | Nilai |
| --- | --- |
| Kirim pesan | `POST /send-message` |
| Parameter body | `sender`, `number`, `message` |
| Header keamanan | `X-Rl-Trace` (detik epoch) + `X-Rl-Token` (tanda tangan Ed25519 hex) |
| Toleransi waktu | ±5 menit |
| Pairing/status | `wss://<domain>/ws` (`cekstatus`, `reconnect`, `logout`) |

Body permintaan ditandatangani panel dengan payload `${X-Rl-Trace}\n${body mentah}`.
Gateway memverifikasi memakai kunci publik panel dan menolak tanda tangan tidak valid
dengan `401 {"status":false,"message":"Forbidden"}`. Setelah **20** kegagalan dari
alamat IP yang sama, IP diblokir **1 jam**.

### Provisioning akun "Alinea Network"

```bash
npm run provision:rlradius
```

Skrip `scripts/provision-rlradius.mjs` membuat (atau memakai ulang) akun
**Alinea Network** + perangkat **WhatsApp Alinea Network**, lalu menulis:

- `data/integration-env/rlradius-alinea.env` — URL gateway, device ID, token.
- `data/rlradius-credentials.txt` — email, kata sandi, token perangkat.

Variabel opsional: `ALINEA_EMAIL`, `ALINEA_NAME`, `ALINEA_DEVICE_NAME`, `PUBLIC_URL`.

### Konfigurasi panel RLRADIUS

Buka **WhatsApp → Setting → Vendor ON-PREMISE**, lalu isi:

| Field | Nilai |
| --- | --- |
| No. WhatsApp | nomor yang dihubungkan ke perangkat Alinea Network |
| Domain | URL publik gateway, mis. `https://wagateway.tristan.center` |
| PORT HTTPS | `443` |

Perangkat harus berstatus **connected** (hubungkan lewat dashboard gateway atau
pairing QR) sebelum panel mengirim pesan. Nomor `sender` dari panel dicocokkan
dengan nomor perangkat yang terhubung; bila belum ada yang cocok, gateway memakai
satu-satunya perangkat milik akun Alinea Network.

### Reverse proxy

Selain proxy biasa, teruskan upgrade WebSocket untuk `/ws`:

```nginx
location /ws {
    proxy_pass http://127.0.0.1:3210;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 3600s;
}
```

Kunci publik panel dapat diganti lewat `RLRADIUS_PUBLIC_KEY` (base64 DER Ed25519)
dan perangkat dapat dipaksa lewat `RLRADIUS_DEVICE_ID`.

**Formalisasi (Batch K):** tanda tangan yang sama ditolak bila diputar ulang selama masih
valid (replay guard in-memory, TTL 5 menit + 60 dtk; klaim dilepas bila respons ≥ 400 atau
koneksi terputus sebelum selesai), CORS dibatasi lewat allowlist eksplisit
`RLRADIUS_CORS_ORIGIN` (dipisah koma; kosong atau `*` = tanpa header CORS, fail-closed),
dan setiap permintaan dicatat terstruktur
`{scope:"rlradius.send", signature_mode:"ed25519", outcome}`. `/ws` memakai
`RLRADIUS_WS_TOKEN`; allowlist `RLRADIUS_WS_ALLOW_IPS` hanya memakai alamat tepercaya
(socket, atau X-Forwarded-For paling kanan bila `RLRADIUS_TRUST_PROXY=1`). Kontrak lengkap:
`shared-contracts/rlradius-vendor.md`.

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
│   ├── routes/             # Auth, devices, messages, campaigns, billing, dll.
│   ├── db.js               # Skema SQLite + seed demo
│   ├── billing.js          # Aktivasi paket, sinkronisasi & kedaluwarsa
│   ├── plans.js            # Katalog paket & metode pembayaran
│   ├── suipay.js           # Client SUIPAY + verifikasi webhook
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