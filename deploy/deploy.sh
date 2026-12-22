#!/usr/bin/env bash
# Deploy Tristan WA Gateway (CT1002) dari paket sumber — tanpa git.
#
# Skrip menerima direktori sumber (argumen $1, env SRC, atau default root repo
# ini), memaketkan kode aplikasi, lalu memasangnya ke /opt/wagateway lewat
# Proxmox (`pct push` + `pct exec`). `deploy/update.sh` lama tidak diubah;
# skrip rilis baru ini TIDAK memanggil git, sehingga tetap berjalan walau
# working tree runtime kotor. Data runtime (.env, data/, sessions/, media/)
# tidak pernah ikut paket dan tidak ditimpa.
#
# Pemakaian:
#   deploy/deploy.sh [SRC]             # default SRC = root repo ini
#   DRY_RUN=1 deploy/deploy.sh         # cetak langkah tanpa menyentuh CT
#   SKIP_BACKUP=1 deploy/deploy.sh     # lewati backup pra-deploy
#
# Variabel lingkungan opsional: PVE, SSH_KEY, CT, APP_DIR, SERVICE, HEALTH_URL,
# TGZ, RUN_USER, BACKUP_CMD, DRY_RUN, SKIP_BACKUP.
set -euo pipefail

usage() {
  cat <<'EOF'
Pemakaian: deploy/deploy.sh [SRC]

Deploy kode Tristan WA Gateway ke CT1002 (/opt/wagateway) tanpa git.
SRC default adalah root repo (direktori induk deploy/), bisa juga direktori
hasil ekstrak paket rilis.

Opsi lingkungan:
  DRY_RUN=1       cetak langkah tanpa membuat perubahan di CT
  SKIP_BACKUP=1   lewati backup pra-deploy (tristan-backup --only=wagateway)
  CT, APP_DIR, SERVICE, HEALTH_URL, PVE, SSH_KEY   override default
EOF
  exit "${1:-0}"
}

case "${1:-}" in
  -h|--help) usage 0 ;;
  -*) echo "argumen tidak dikenal: $1" >&2; usage 2 ;;
esac
[ $# -le 1 ] || { echo "terlalu banyak argumen" >&2; usage 2; }

DRY_RUN="${DRY_RUN:-0}"
SKIP_BACKUP="${SKIP_BACKUP:-0}"
case "$DRY_RUN" in 1|true|yes|TRUE|YES) DRY_RUN=1 ;; *) DRY_RUN=0 ;; esac
case "$SKIP_BACKUP" in 1|true|yes|TRUE|YES) SKIP_BACKUP=1 ;; *) SKIP_BACKUP=0 ;; esac

SRC="${1:-${SRC:-$(cd "$(dirname "$0")/.." && pwd)}}"
PVE="${PVE:-root@10.0.32.36}"
SSH_KEY="${SSH_KEY:-/root/.ssh/id_ed25519_deploy_pve}"
CT="${CT:-1002}"
APP_DIR="${APP_DIR:-/opt/wagateway}"
SERVICE="${SERVICE:-wagateway}"
RUN_USER="${RUN_USER:-wagateway}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3210/api/health}"
BACKUP_CMD="${BACKUP_CMD:-env NAS_DIR=/mnt/syno_backups/tristan-app/predeploy/wagateway STAGE_ROOT=/var/lib/tristan-backup/staging-predeploy STATE_DIR=/var/lib/tristan-backup/predeploy LOG_FILE=/var/log/tristan-backup-predeploy.log /usr/local/sbin/tristan-backup --only=wagateway}"
TGZ="${TGZ:-/tmp/opencode/wagateway-deploy.tgz}"
REMOTE_TGZ="/tmp/$(basename "$TGZ")"
SSH_OPTS=(-i "$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15)

step() { printf '==> %s\n' "$*"; }
warn() { printf '!! %s\n' "$*" >&2; }
die() { warn "$*"; exit 1; }

step "pra-cek sumber: $SRC"
[ -d "$SRC" ] || die "direktori sumber tidak ada: $SRC"
SRC=$(cd "$SRC" && pwd)
[ -f "$SRC/package-lock.json" ] || die "package-lock.json tidak ada di $SRC (deploy wajib npm ci dengan lockfile)"
[ -f "$SRC/package.json" ] || die "package.json tidak ada di $SRC"
[ -f "$SRC/.npmrc" ] || die ".npmrc tidak ada di $SRC (wajib berisi legacy-peer-deps=true agar npm ci tidak ERESOLVE: peerOptional Baileys 7.2.4 vs better-sqlite3 13.x)"
[ -d "$SRC/server" ] || die "server/ tidak ada di $SRC"
[ -d "$SRC/client" ] || die "client/ tidak ada di $SRC (vite root: client)"
[ -d "$SRC/scripts" ] || die "scripts/ tidak ada di $SRC"
[ -d "$SRC/deploy" ] || die "deploy/ tidak ada di $SRC"
for bin in tar ssh scp; do
  command -v "$bin" >/dev/null 2>&1 || die "$bin tidak ditemukan di host deploy"
done
[ -r "$SSH_KEY" ] || die "kunci SSH tidak dapat dibaca: $SSH_KEY"

INCLUDE=(package.json package-lock.json .npmrc server client scripts deploy)
VITE_CFG=""
for f in vite.config.js vite.config.mjs vite.config.cjs vite.config.ts; do
  if [ -f "$SRC/$f" ]; then
    INCLUDE+=("$f")
    VITE_CFG=$f
  fi
done
[ -n "$VITE_CFG" ] || die "vite.config.* tidak ditemukan di $SRC"

step "paket kode (tanpa data/ sessions/ media/ .env dist/ node_modules/ test/)"
mkdir -p "$(dirname "$TGZ")"
tar -czf "$TGZ" -C "$SRC" --anchored \
  --exclude='.env' --exclude='.env.*' --exclude='*/.env' --exclude='*/.env.*' \
  --exclude='data' --exclude='sessions' --exclude='media' \
  --exclude='.git' --exclude='node_modules' --exclude='*/node_modules' \
  --exclude='dist' --exclude='*/dist' \
  --exclude='test' --exclude='*/test' \
  "${INCLUDE[@]}"
ENTRIES=$(tar -tzf "$TGZ" | wc -l | tr -d ' ')
SIZE=$(du -h "$TGZ" | cut -f1)
step "arsip: $TGZ ($SIZE, $ENTRIES entri)"

if [ "$DRY_RUN" = "1" ]; then
  step "DRY-RUN: tidak ada perubahan yang dilakukan"
  cat <<EOF
  Rencana langkah ke CT $CT ($APP_DIR):
  1) backup   : ssh $PVE '$BACKUP_CMD'   [SKIP_BACKUP=$SKIP_BACKUP]
  2) kirim    : scp $TGZ $PVE:$REMOTE_TGZ
  3) pct push : ssh $PVE "pct push $CT $REMOTE_TGZ $REMOTE_TGZ"
  4) pasang   : pct exec $CT -- bash -s
                ekstrak ke $APP_DIR (tanpa .env/data/sessions/media),
                chown -R $RUN_USER:$RUN_USER, npm ci, npm run build, npm prune --omit=dev
  5) restart  : systemctl restart $SERVICE; tunggu is-active; curl -fsS $HEALTH_URL
  6) log      : journalctl -u $SERVICE -n 20 --no-pager (periksa koneksi WA)
EOF
  exit 0
fi

if [ "$SKIP_BACKUP" = "1" ]; then
  step "backup dilewati (SKIP_BACKUP=1)"
else
  step "backup pra-deploy: $BACKUP_CMD"
  ssh "${SSH_OPTS[@]}" "$PVE" "$BACKUP_CMD"
fi

step "kirim arsip ke $PVE"
scp -q "${SSH_OPTS[@]}" "$TGZ" "$PVE:$REMOTE_TGZ"

step "pct push ke CT $CT"
ssh "${SSH_OPTS[@]}" "$PVE" "pct push $CT '$REMOTE_TGZ' '$REMOTE_TGZ'"

step "pasang di CT $CT:$APP_DIR (npm ci → npm run build → npm prune --omit=dev)"
ssh "${SSH_OPTS[@]}" "$PVE" "pct exec $CT -- bash -s -- '$APP_DIR' '$REMOTE_TGZ' '$RUN_USER'" <<'REMOTE'
set -euo pipefail
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
APP_DIR=$1
TGZ=$2
RUN_USER=$3

[ -f "$APP_DIR/.env" ] || {
  echo "!! $APP_DIR/.env tidak ada — deploy dibatalkan agar konfigurasi tidak hilang" >&2
  exit 1
}
id -u "$RUN_USER" >/dev/null 2>&1 || {
  echo "!! user $RUN_USER tidak ada di CT" >&2
  exit 1
}

echo "  ekstrak $(basename "$TGZ") -> $APP_DIR"
mkdir -p "$APP_DIR"
tar -xzf "$TGZ" -C "$APP_DIR"
chown -R "$RUN_USER:$RUN_USER" "$APP_DIR"

cd "$APP_DIR"
echo "  npm ci (termasuk devDependencies untuk build Vite)"
npm ci --no-audit --no-fund --no-progress
echo "  npm run build"
npm run build
echo "  npm prune --omit=dev"
npm prune --omit=dev

chown -R "$RUN_USER:$RUN_USER" "$APP_DIR/node_modules"
if [ -d "$APP_DIR/dist" ]; then
  chown -R "$RUN_USER:$RUN_USER" "$APP_DIR/dist"
fi
echo "  pasang selesai: data/, sessions/, media/, dan .env tidak disentuh"
REMOTE

step "restart $SERVICE + health check"
ssh "${SSH_OPTS[@]}" "$PVE" "pct exec $CT -- bash -s -- '$SERVICE' '$HEALTH_URL'" <<'REMOTE'
set -euo pipefail
SERVICE=$1
HEALTH_URL=$2

systemctl restart "$SERVICE"
for ((i = 1; i <= 20; i++)); do
  systemctl is-active --quiet "$SERVICE" && break
  sleep 1
done
if ! systemctl is-active --quiet "$SERVICE"; then
  echo "!! $SERVICE gagal aktif setelah restart" >&2
  systemctl status --no-pager -n 30 "$SERVICE" >&2 || true
  exit 1
fi
echo "  status: $(systemctl is-active "$SERVICE")"

body=""
ok=0
for ((i = 1; i <= 30; i++)); do
  if body=$(curl -fsS --max-time 5 "$HEALTH_URL"); then
    ok=1
    break
  fi
  sleep 1
done
if [ "$ok" != "1" ]; then
  echo "!! health check gagal: $HEALTH_URL" >&2
  systemctl status --no-pager -n 30 "$SERVICE" >&2 || true
  exit 1
fi
printf '  health: %s\n' "$body"
REMOTE

step "20 baris log terakhir $SERVICE (periksa status koneksi WhatsApp)"
ssh "${SSH_OPTS[@]}" "$PVE" "pct exec $CT -- journalctl -u $SERVICE -n 20 --no-pager" \
  || warn "journalctl gagal — periksa log manual di CT $CT"

step "bersihkan arsip sementara"
ssh "${SSH_OPTS[@]}" "$PVE" "pct exec $CT -- rm -f '$REMOTE_TGZ'; rm -f '$REMOTE_TGZ'" \
  || warn "gagal membersihkan arsip sementara"

step "selesai. Restart memutus koneksi WA sementara; sesi Baileys di $APP_DIR/sessions tidak diubah."
