/**
 * Tanda tangan internal untuk API antar-project (`X-Tristan-Signature` v1).
 *
 * Kunci dipisah per pasangan layanan dan dibaca dari berkas JSON:
 *   { "hosting": "<hex>", "ppob": "<hex>", "smm": "<hex>", "pay": "<hex>" }
 *
 * Sumber: env `TRISTAN_INTERNAL_KEYS` (JSON inline) atau berkas
 * `TRISTAN_INTERNAL_KEYS_FILE` (default `/etc/tristan-secrets/wagateway/internal-hmac-keys.json`).
 * Berkas dibaca ulang saat mtime berubah, sehingga rotasi kunci tidak butuh restart.
 *
 * Masa transisi: permintaan tanpa `X-Tristan-Signature` tetap diterima (mode
 * legacy, diautentikasi token perangkat) dan dicatat sebagai `signature_mode=legacy`.
 */
import fs from 'node:fs';
import { db } from './db.js';
import { httpError } from './utils.js';
import { verifyTristanSignatureV1 } from './tristanpay.js';

const DEFAULT_KEYS_FILE = '/etc/tristan-secrets/wagateway/internal-hmac-keys.json';
const KEY_RE = /^[a-f0-9]{64}$/i;
let cache = { at: null, keys: {} };
let lastWarning = '';

function warn(message) {
  if (lastWarning === message) return;
  lastWarning = message;
  console.warn(`[internal-signature] ${message}`);
}

function normalizeEntry(value) {
  if (typeof value === 'string') {
    return KEY_RE.test(value) ? { secret: value, userIds: null } : null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const secret = typeof value.secret === 'string' ? value.secret.trim() : '';
  if (!KEY_RE.test(secret)) return null;
  const ids = Array.isArray(value.user_ids) ? value.user_ids.map((id) => String(id).trim()).filter(Boolean) : [];
  return { secret, userIds: ids.length ? ids : null };
}

function sanitizeKeys(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [kid, value] of Object.entries(raw)) {
    if (kid === 'default') {
      warn('entri "default" diabaikan; setiap pengirim wajib memakai kid sendiri');
      continue;
    }
    const entry = normalizeEntry(value);
    if (!entry) {
      warn(`kunci "${kid}" diabaikan: wajib hex 64 karakter (32 byte) atau objek {secret, user_ids}`);
      continue;
    }
    out[kid] = entry;
  }
  if (!Object.keys(out).length) warn('tidak ada kunci internal yang valid');
  return out;
}

export function loadInternalKeys() {
  const inline = String(process.env.TRISTAN_INTERNAL_KEYS || '').trim();
  if (inline) {
    try {
      return sanitizeKeys(JSON.parse(inline));
    } catch {
      warn('TRISTAN_INTERNAL_KEYS bukan JSON yang valid');
      return {};
    }
  }
  const file = String(process.env.TRISTAN_INTERNAL_KEYS_FILE || DEFAULT_KEYS_FILE);
  try {
    const stat = fs.statSync(file);
    // Mode 0640 root:wagateway adalah konfigurasi normal (grup perlu membaca);
    // hanya peringatkan bila world-accessible atau group-writable.
    if ((stat.mode & 0o007) || (stat.mode & 0o020)) warn(`izin berkas kunci terlalu terbuka: ${file} (mode ${(stat.mode & 0o777).toString(8)})`);
    if (cache.at === stat.mtimeMs) return cache.keys;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { at: stat.mtimeMs, keys: sanitizeKeys(parsed) };
    return cache.keys;
  } catch (err) {
    warn(`berkas kunci tidak dapat dibaca (${file}): ${err.message}`);
    return {};
  }
}

/** Ambil `kid` dari header terpisah atau parameter `kid=` di header signature. */
export function signatureKeyId(req) {
  const explicit = String(req.get?.('x-tristan-key-id') || req.headers?.['x-tristan-key-id'] || '').trim();
  if (explicit) return explicit;
  const header = String(req.get?.('x-tristan-signature') || req.headers?.['x-tristan-signature'] || '');
  for (const part of header.split(',')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === 'kid') return part.slice(eq + 1).trim();
  }
  return 'default';
}

/**
 * Middleware: bila `X-Tristan-Signature` ada, wajib valid (tidak fallback diam-diam).
 * Untuk jalur kunci internal (`req.internalSender`) tanda tangan **wajib**; hanya
 * jalur legacy token perangkat yang boleh tanpa tanda tangan (Batch K4, K3-03).
 */
export function requireInternalSignature(req, res, next) {
  const header = String(req.get('x-tristan-signature') || '').trim();
  if (!header) {
    if (req.internalSender) {
      req.signatureMode = 'missing';
      req.signatureInvalid = true;
      throw httpError(401, 'X-Tristan-Signature wajib untuk jalur kunci internal.');
    }
    req.signatureMode = 'legacy';
    return next();
  }
  const kid = signatureKeyId(req);
  if (kid === 'default') {
    req.signatureMode = 'v1';
    req.signatureInvalid = true;
    throw httpError(401, 'X-Tristan-Key-Id wajib diisi untuk tanda tangan v1.');
  }
  const entry = loadInternalKeys()[kid];
  if (!entry) {
    req.signatureMode = 'v1';
    req.signatureInvalid = true;
    throw httpError(401, 'Tanda tangan internal tidak valid.');
  }
  // Ikat kid ke lini bisnis pemilik kunci internal (K31): HMAC satu layanan tidak
  // boleh dipakai menandatangani permintaan atas nama layanan lain.
  const senderBusiness = String(req.internalSender?.businessCode || '').toUpperCase();
  if (senderBusiness) {
    const base = senderBusiness.toLowerCase();
    if (!(kid === base || kid.startsWith(`${base}-`))) {
      req.signatureMode = 'v1';
      req.signatureInvalid = true;
      throw httpError(401, 'Tanda tangan internal tidak valid.');
    }
  }
  const ok = verifyTristanSignatureV1(req.rawBody ?? '', header, entry.secret);
  // Kunci dapat dibatasi ke pemilik perangkat tertentu (TH-08): kid tidak boleh
  // dipakai bersama token perangkat layanan lain.
  const owner = String(req.device?.user_id || req.user?.id || req.internalSender?.userId || '');
  const allowedOwner = entry.userIds === null || entry.userIds.includes(owner);
  if (!ok || !allowedOwner) {
    req.signatureMode = 'v1';
    req.signatureInvalid = true;
    throw httpError(401, 'Tanda tangan internal tidak valid.');
  }
  req.signatureMode = 'v1';
  req.signatureKeyId = kid;
  return next();
}

/** Cacah mode tanda tangan per hari (tanpa menyimpan isi pesan). */
function recordStat(req, res) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const mode = req.signatureInvalid ? 'v1-invalid' : (req.signatureMode || 'legacy');
    const statusClass = `${Math.trunc(res.statusCode / 100)}xx`;
    db.prepare(`
      INSERT INTO wa_send_stats (day, signature_mode, status_class, count)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(day, signature_mode, status_class) DO UPDATE SET count = count + 1`)
      .run(day, mode, statusClass);
  } catch {
    // metrik tidak boleh mengganggu permintaan
  }
}

/** Catat mode tanda tangan + status respons untuk mengukur adopsi v1. */
export function logSignature(req, res, next) {
  res.on('finish', () => {
    recordStat(req, res);
    try {
      console.log(JSON.stringify({
        scope: 'wa.send',
        signature_mode: req.signatureInvalid ? 'v1-invalid' : (req.signatureMode || 'legacy'),
        key_id: req.signatureKeyId || null,
        idempotency: req.idempotencyState || 'absent',
        status: res.statusCode,
      }));
    } catch {
      // logging tidak boleh mengganggu permintaan
    }
  });
  next();
}
