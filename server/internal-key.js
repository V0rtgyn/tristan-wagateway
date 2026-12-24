/**
 * Autentikasi endpoint internal `/api/internal/send-message`.
 *
 * Dua jalur yang diterima:
 * 1. `X-Tristan-Internal-Key` — kunci bersama per pemanggil (hex 64 karakter),
 *    dipetakan ke pemilik perangkat lewat `TRISTAN_INTERNAL_BUSINESS_USERS`
 *    atau berkas `internal-business-users.json`.
 * 2. Token perangkat (`Authorization: <token>`) — jalur lama yang sudah
 *    dipakai klien WA; tetap didukung agar backward-compatible.
 *
 * Rahasia tidak pernah di-commit. Bila kunci belum dikonfigurasi, endpoint
 * menolak semua permintaan (503) alih-alih fail-open.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { db } from './db.js';
import { httpError } from './utils.js';

const DEFAULT_KEY_FILE = '/etc/tristan-secrets/wagateway/internal-send-key';
// Kunci per lini bisnis (Batch K4): {"HOSTING":"<hex>","PPOB":"<hex>",...}.
// Kunci tunggal lama tetap didukung selama transisi (dapat dimatikan dengan
// TRISTAN_INTERNAL_LEGACY_KEY=deny setelah semua pemanggil dimigrasi).
const DEFAULT_KEYS_FILE = '/etc/tristan-secrets/wagateway/internal-send-keys.json';
const DEFAULT_USERS_FILE = '/etc/tristan-secrets/wagateway/internal-business-users.json';
const BUSINESS_CODES = ['HOSTING', 'TRISATEL', 'HYDRO', 'SMM', 'PPOB', 'AI'];

function readFile(path) {
  try {
    return fs.readFileSync(path, 'utf8').trim();
  } catch {
    return '';
  }
}

function loadKey() {
  const inline = String(process.env.TRISTAN_INTERNAL_SEND_KEY || '').trim();
  if (inline) return inline;
  return readFile(process.env.TRISTAN_INTERNAL_SEND_KEY_FILE || DEFAULT_KEY_FILE);
}

function loadBusinessKeys() {
  const inline = String(process.env.TRISTAN_INTERNAL_SEND_KEYS || '').trim();
  const text = inline || readFile(process.env.TRISTAN_INTERNAL_SEND_KEYS_FILE || DEFAULT_KEYS_FILE);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [code, value] of Object.entries(parsed)) {
      const k = String(code || '').trim().toUpperCase();
      if (!BUSINESS_CODES.includes(k)) continue;
      // Nilai boleh string (lama) atau array: [kunciBaru, kunciLama?] agar rotasi
      // 90 hari bisa berjalan tanpa downtime (K30). Entri pertama = kunci aktif.
      const list = (Array.isArray(value) ? value : [value])
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      if (list.length) out[k] = list;
    }
    return out;
  } catch {
    return {};
  }
}

function matchBusinessKey(key) {
  const keys = loadBusinessKeys();
  for (const code of BUSINESS_CODES) {
    for (const candidate of keys[code] || []) {
      if (timingSafeEqual(key, candidate)) return code;
    }
  }
  return null;
}

function loadBusinessUsers() {
  const inline = String(process.env.TRISTAN_INTERNAL_BUSINESS_USERS || '').trim();
  const text = inline || readFile(process.env.TRISTAN_INTERNAL_BUSINESS_USERS_FILE || DEFAULT_USERS_FILE);
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a || ''), 'utf8');
  const right = Buffer.from(String(b || ''), 'utf8');
  if (!left.length || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/**
 * Middleware. `req.internalSender` = { businessCode, userId } bila memakai
 * kunci internal; bila memakai token perangkat, `req.device` sudah diisi oleh
 * `deviceTokenAuth`.
 */
export function internalKeyAuth(req, res, next) {
  const key = String(req.get('x-tristan-internal-key') || '').trim();
  if (!key) return next();

  const bodyCode = String(req.body?.business_code || '').trim().toUpperCase();
  const matchedCode = matchBusinessKey(key);
  let businessCode = matchedCode;

  if (matchedCode) {
    // Kunci per lini: tidak boleh dipakai untuk business_code lain.
    if (bodyCode && bodyCode !== matchedCode) {
      throw httpError(403, 'Kunci internal tidak berhak untuk business_code ini.');
    }
    businessCode = matchedCode;
  } else {
    // Aman-by-default (N-03): kunci bersama lama hanya aktif bila eksplisit
    // diizinkan; tanpa env dianggap ditolak.
    const legacyAllowed = String(process.env.TRISTAN_INTERNAL_LEGACY_KEY || 'deny').toLowerCase() === 'allow';
    const expected = loadKey();
    if (!legacyAllowed || !expected || !timingSafeEqual(key, expected)) {
      throw httpError(401, 'X-Tristan-Internal-Key tidak valid.');
    }
    businessCode = bodyCode;
  }

  if (!BUSINESS_CODES.includes(businessCode)) {
    throw httpError(400, `business_code wajib diisi (${BUSINESS_CODES.join(', ')}).`);
  }
  const mapping = loadBusinessUsers()[businessCode] || {};
  const userId = String(mapping.user_id || '').trim();
  if (!userId) {
    throw httpError(503, `Pemilik perangkat untuk business_code ${businessCode} belum dipetakan.`);
  }
  req.internalSender = { businessCode, userId };
  if (matchedCode) req.internalSender.perBusinessKey = true;
  return next();
}

/** Pilih perangkat: eksplisit, milik pemetaan, atau perangkat terhubung pertama. */
export function resolveInternalDevice(userId, requestedDeviceId) {
  if (requestedDeviceId) {
    const row = db.prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?').get(requestedDeviceId, userId);
    if (!row) throw httpError(403, 'Perangkat bukan milik akun pengirim.');
    return row;
  }
  const connected = db
    .prepare("SELECT * FROM devices WHERE user_id = ? AND status = 'connected' ORDER BY last_seen DESC LIMIT 1")
    .get(userId);
  if (connected) return connected;
  const any = db.prepare('SELECT * FROM devices WHERE user_id = ? ORDER BY last_seen DESC LIMIT 1').get(userId);
  if (!any) throw httpError(503, 'Belum ada perangkat WhatsApp untuk akun ini.');
  return any;
}

/**
 * Cari business_code pemilik akun berdasarkan pemetaan internal.
 * Dipakai kebijakan tanda tangan /send per business_code (B-29/W-01).
 */
export function businessCodeForUserId(userId) {
  const id = String(userId || '').trim();
  if (!id) return '';
  const mapping = loadBusinessUsers();
  for (const code of BUSINESS_CODES) {
    if (String(mapping[code]?.user_id || '').trim() === id) return code;
  }
  return '';
}

export { BUSINESS_CODES };
