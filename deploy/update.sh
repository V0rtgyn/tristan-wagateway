#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/root/wagateway}"
cd "$APP_DIR"

echo "[1/4] Menarik update dari GitHub..."
git pull --ff-only

echo "[2/4] Memasang dependency..."
npm ci

echo "[3/4] Build frontend..."
npm run build

echo "[4/4] Restart service..."
npm prune --omit=dev
systemctl restart wagateway
systemctl --no-pager --lines=0 status wagateway || true
echo "Update selesai."