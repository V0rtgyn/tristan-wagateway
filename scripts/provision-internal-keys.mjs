#!/usr/bin/env node
/**
 * Siapkan berkas kunci HMAC internal Wagateway (aditif, idempoten).
 *   node scripts/provision-internal-keys.mjs [--force] [--add <kid[,kid…]>] [--dry-run] [--help]
 *
 * Kunci per layanan: hosting, ppob, smm, pay — 32 byte acak (hex 64).
 * Kunci yang sudah ada dipertahankan kecuali --force atau `--add <kid>`.
 *
 * Lokasi berkas (presedensi, sama dengan loader server `server/internal-signature.js`):
 *   1. TRISTAN_INTERNAL_KEYS_FILE  — override penuh (mis. path khusus/uji)
 *   2. ${TRISTAN_SECRETS_DIR}/internal-hmac-keys.json
 *   3. /etc/tristan-secrets/wagateway/internal-hmac-keys.json   (default produksi)
 * Default lama `/root/.tristan-secrets/wagateway/…` sudah tidak dipakai (B-11) dan
 * tidak terbaca oleh unit systemd `wagateway.service` (ProtectHome=yes).
 *
 * Izin: direktori 0750, berkas 0640, pemilik root:grup `wagateway` — unit systemd
 * berjalan sebagai User=wagateway Group=wagateway sehingga grup perlu membaca tanpa
 * membuat kunci dapat dibaca pengguna lain. Jalankan sebagai root di CT1002; bila grup
 * belum ada (mis. uji di direktori sementara) chown dilewati dengan peringatan.
 * Penulisan atomik (tmp + rename) agar pembacaan berjalan tidak terputus.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_SECRETS_DIR = '/etc/tristan-secrets/wagateway';
const KEY_BASENAME = 'internal-hmac-keys.json';
const DIR_MODE = 0o750;
const FILE_MODE = 0o640;
const GROUP_NAME = 'wagateway';
const KIDS = ['hosting', 'ppob', 'smm', 'pay'];

const SECRETS_DIR = path.resolve(process.env.TRISTAN_SECRETS_DIR || DEFAULT_SECRETS_DIR);
const FILE = path.resolve(
  process.env.TRISTAN_INTERNAL_KEYS_FILE || path.join(SECRETS_DIR, KEY_BASENAME),
);

const args = process.argv.slice(2);
const force = args.includes('--force');
const dryRun = args.includes('--dry-run');
const help = args.includes('--help') || args.includes('-h');
const addIdx = args.indexOf('--add');
// Ambil token setelah --add sampai flag berikutnya; dukung pemisah koma.
function parseAdd(list) {
  const out = [];
  for (const raw of list) {
    if (raw.startsWith('-')) break;
    out.push(...raw.split(',').map((v) => v.trim()).filter(Boolean));
  }
  return out;
}
const only = addIdx !== -1 ? parseAdd(args.slice(addIdx + 1)) : null;

const IS_ROOT = typeof process.getuid === 'function' && process.getuid() === 0;

/** Cari gid grup `wagateway` tanpa dependensi native; bisa dioverride TRISTAN_SECRETS_GID. */
function lookupGid(name) {
  const override = String(process.env.TRISTAN_SECRETS_GID || '').trim();
  if (/^\d+$/.test(override)) return Number(override);
  try {
    for (const line of fs.readFileSync('/etc/group', 'utf8').split('\n')) {
      const [gname, , gid] = line.split(':');
      if (gname === name && /^\d+$/.test(gid || '')) return Number(gid);
    }
  } catch {
    /* /etc/group tidak terbaca: anggap grup tidak ada */
  }
  return null;
}

const GID = lookupGid(GROUP_NAME);
let warnedGroup = false;

/** Terapkan kepemilikan root:wagateway + mode. Gagal chown/chmod tidak menghentikan skrip. */
function harden(target, mode) {
  if (IS_ROOT && GID !== null) {
    try {
      fs.chownSync(target, 0, GID);
    } catch (err) {
      console.warn(`Peringatan: gagal chown ${target} ke root:${GROUP_NAME}: ${err.message}`);
    }
  } else if (!warnedGroup) {
    warnedGroup = true;
    console.warn(
      `Peringatan: ${IS_ROOT ? `grup \`${GROUP_NAME}\` tidak ditemukan` : 'bukan root'} — `
      + `kepemilikan grup dilewati; jalankan sebagai root di CT1002 agar berkas menjadi root:${GROUP_NAME}.`,
    );
  }
  try {
    fs.chmodSync(target, mode);
  } catch (err) {
    console.warn(`Peringatan: gagal chmod ${target} ke ${mode.toString(8)}: ${err.message}`);
  }
}

const modeOf = (target) => {
  try {
    const st = fs.statSync(target);
    return `${(st.mode & 0o777).toString(8)} uid=${st.uid} gid=${st.gid}`;
  } catch {
    return 'belum ada';
  }
};

/** Hanya rapikan direktori bila berada di dalam direktori rahasia (jangan ubah izin direktori lain). */
function hardenDir(dir) {
  const inside = dir === SECRETS_DIR || dir.startsWith(`${SECRETS_DIR}${path.sep}`);
  if (inside) harden(dir, DIR_MODE);
}

if (help) {
  console.log([
    'Pemakaian: node scripts/provision-internal-keys.mjs [--force] [--add <kid[,kid…]>] [--dry-run] [--help]',
    `Direktori rahasia : ${SECRETS_DIR} (dari TRISTAN_SECRETS_DIR atau default)`,
    `Berkas kunci      : ${FILE}`,
    `Izin              : dir ${DIR_MODE.toString(8)}, berkas ${FILE_MODE.toString(8)}, grup ${GROUP_NAME} (gid ${GID ?? 'tidak ditemukan'})`,
    `Kunci default     : ${KIDS.join(', ')}`,
  ].join('\n'));
  process.exit(0);
}

let keys = {};
if (fs.existsSync(FILE) && !force) {
  try {
    keys = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (err) {
    console.error(`Berkas kunci tidak valid (${FILE}): ${err.message}`);
    process.exit(1);
  }
}

const targets = only?.length ? only : KIDS;
if (force && !only) keys = {};
for (const kid of targets) {
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(kid) || kid === 'default') {
    console.error(`kid tidak valid: ${kid}`);
    process.exit(1);
  }
  if (!keys[kid]) keys[kid] = crypto.randomBytes(32).toString('hex');
}

const payload = `${JSON.stringify(keys, null, 2)}\n`;
const dir = path.dirname(FILE);
if (dryRun) {
  console.log(`[dry-run] target berkas: ${FILE}`);
  console.log(`[dry-run] direktori: ${dir} (${modeOf(dir)})`);
  console.log(`[dry-run] berkas: ${modeOf(FILE)}`);
  console.log(`[dry-run] kunci akan berisi: ${Object.keys(keys).join(', ')}`);
  process.exit(0);
}

fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
hardenDir(dir);

// Tulis atomik: tmp di direktori yang sama, sudah dimiliki root:wagateway + mode 0640
// sebelum rename agar tidak ada jeda berkas terbuka bagi pengguna lain.
const tmp = `${FILE}.tmp-${process.pid}`;
fs.writeFileSync(tmp, payload, { mode: FILE_MODE });
harden(tmp, FILE_MODE);
fs.renameSync(tmp, FILE);
// Idempoten: rapikan juga bila berkas lama sudah ada sebelum skrip ini diubah.
harden(FILE, FILE_MODE);
console.log(
  `Kunci internal tersimpan di ${FILE} (${modeOf(FILE)}): ${Object.keys(keys).join(', ')}`,
);
