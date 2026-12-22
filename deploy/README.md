# Deploy Tristan WA Gateway

## Skrip rilis baru: `deploy.sh`

`deploy/deploy.sh` memasang kode ke CT1002 (`/opt/wagateway`) dari **paket
sumber**, bukan dari `git pull`:

1. memaketkan kode (tanpa `data/`, `sessions/`, `media/`, `.env`, `dist/`,
   `node_modules/`, `test/`);
2. mengirim arsip ke PVE lalu `pct push` + `pct exec` ke CT1002;
3. ekstrak ke `/opt/wagateway`, `chown -R wagateway:wagateway`;
4. `npm ci` (termasuk devDependencies) → `npm run build` →
   `npm prune --omit=dev`;
5. restart `wagateway`, cek `systemctl is-active` + `GET /api/health`, lalu
   tampilkan 20 baris log terakhir untuk memeriksa koneksi WhatsApp.

Skrip ini **tidak memanggil git**, sehingga tetap berjalan walau working tree
runtime kotor. `SRC` opsional (default root repo; bisa direktori hasil ekstrak
paket rilis). Default aman: `DRY_RUN=1` hanya mencetak langkah, dan backup
pra-deploy memakai `tristan-backup --only wagateway` (lewati dengan
`SKIP_BACKUP=1`).

Contoh:

```bash
deploy/deploy.sh                      # deploy (backup + install + restart)
DRY_RUN=1 deploy/deploy.sh            # cetak rencana langkah
SKIP_BACKUP=1 deploy/deploy.sh        # tanpa backup pra-deploy
```

`data/`, `sessions/`, `media/`, dan `.env` tidak pernah ditimpa; restart hanya
memutus koneksi WA sementara (sesi Baileys di `sessions/` tetap utuh).

## `.npmrc` + Baileys 7.2.4 (update keamanan 2026-12-22)

`@whiskeysockets/baileys` dipin **exact `7.2.4`** (bukan caret). Versi 7.0.0
sebelumnya terkena 6 advisory GitHub (3 High, 2 Medium, 1 Low) plus `libsignal`
6.0.0 High; 7.2.2 adalah batas minimum aman dan 7.2.4 patch terakhir sebelum
7.3.0. `npm audit`/OSV memberi false negative, jadi jangan menurunkan pin ini
hanya karena audit bersih. Evaluasi 7.3.0 dilakukan terpisah di staging.

`.npmrc` berisi `legacy-peer-deps=true` karena Baileys 7.2.4 mendeklarasikan
`peerOptional better-sqlite3 "^11.0.0 || ^12.11.1"`, sedangkan project memakai
`better-sqlite3` 13.x. Peer itu hanya dipakai `useSqliteAuthState` (tidak
dipakai di sini), jadi mismatch-nya masalah resolver npm, bukan runtime.
Tanpa `.npmrc`, `npm ci` (deploy.sh, Dockerfile, CI) gagal `ERESOLVE`.
Hapus `.npmrc` setelah Baileys mengizinkan better-sqlite3 13.x.

Efek samping `legacy-peer-deps`: npm tidak lagi memasang peer otomatis, sehingga
`react-is` (peer wajib `recharts`) dideklarasikan eksplisit di `devDependencies`
agar build Vite tetap deterministik. `npm ls` akan melaporkan `better-sqlite3`
"invalid" terhadap peer Baileys — itu kondisi yang diketahui dan tidak
mempengaruhi runtime.

`deploy.sh` ikut memaketkan `.npmrc` (ada di `INCLUDE`, tidak ada di daftar
exclude) dan menolak deploy bila file itu hilang. `Dockerfile` juga menyalin
`.npmrc` sebelum `npm ci`.

Sesi Baileys 7.0.0 diperkirakan tetap terbaca tanpa pairing ulang (format sesi
dipertahankan, penamaan file auth di Linux sama). Risiko: file sesi JSON yang
korup kini melempar `AuthFileCorruptError` (dulu lolos diam-diam) sehingga
device tersebut `disconnected` sampai sesi dipulihkan/di-pair ulang. Validasi
dan backup folder `sessions/` sebelum deploy; jangan menyalin sesi yang sama ke
dua host sekaligus.

Rollback darurat (mengembalikan 6 advisory, segera rencanakan upgrade ulang):

```bash
git checkout <commit-sebelum> -- package.json package-lock.json
rm -f .npmrc
npm ci
# deploy ulang + restart; bila sesi sudah termigrasi dan gagal dibaca 7.0.0,
# pulihkan backup sessions/ dan siapkan kemungkinan re-pair.
```

## Berkas lama

- `update.sh` — skrip lama berbasis `git pull --ff-only`; dipertahankan hanya
  untuk kompatibilitas dan tidak dipakai untuk rilis baru karena `git pull`
  gagal pada working tree runtime yang kotor.
- `wagateway.service`, `nginx.conf`, `cloudflared.yml.example`, dan
  `wagateway-signature-monitor.{service,timer}` — berkas konfigurasi.
