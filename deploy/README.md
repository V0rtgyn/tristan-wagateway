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

## Berkas lama

- `update.sh` — skrip lama berbasis `git pull --ff-only`; dipertahankan hanya
  untuk kompatibilitas dan tidak dipakai untuk rilis baru karena `git pull`
  gagal pada working tree runtime yang kotor.
- `wagateway.service`, `nginx.conf`, `cloudflared.yml.example`, dan
  `wagateway-signature-monitor.{service,timer}` — berkas konfigurasi.
