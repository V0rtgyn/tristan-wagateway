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
 * legacy, diautentikasi token perangkat) selama kebijakan `/send` belum
 * diaktifkan. Saklar bertahap (B-29/W-01):
 *   off     — default, legacy diterima (perilaku lama);
 *   warn    — legacy diterima tetapi dicatat di log + metrik;
 *   enforce — tanpa HMAC v1 valid → 401.
 * Kebijakan dapat ditimpa per perangkat (kolom `devices.signature_mode`
 * atau env `TRISTAN_SEND_SIGNATURE_DEVICE_MODES`) dan per business_code
 * (env `TRISTAN_SEND_SIGNATURE_BUSINESS_MODES`). Jalur kunci internal
 * `X-Tristan-Internal-Key` tetap selalu mewajibkan HMAC dan tidak terpengaruh.
 */
import fs from 'node:fs';
import { db } from './db.js';
import { httpError } from './utils.js';
import { businessCodeForUserId } from './internal-key.js';
import { verifyTristanSignatureV1 } from './tristanpay.js';

const DEFAULT_KEYS_FILE = '/etc/tristan-secrets/wagateway/internal-hmac-keys.json';
const KEY_RE = /^[a-f0-9]{64}$/i;
const SEND_POLICY_MODES = ['off', 'warn', 'enforce'];
let cache = { at: null, keys: {} };
let lastWarning = '';
const warnedOnce = new Set();

function warn(message) {
  if (lastWarning === message) return;
  lastWarning = message;
  console.warn(`[internal-signature] ${message}`);
}

function warnOnce(key, message) {
  if (warnedOnce.has(key)) return;
  warnedOnce.add(key);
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

/** Normalisasi nilai mode; `null` = tidak diisi/tidak dikenal (inherit/default). */
function parseSendMode(value) {
  const mode = String(value ?? '').trim().toLowerCase();
  if (!mode) return null;
  if (mode === 'off' || mode === '0' || mode === 'false' || mode === 'no') return 'off';
  if (mode === 'warn' || mode === 'warning') return 'warn';
  if (mode === 'enforce' || mode === 'strict' || mode === 'required' || mode === '1' || mode === 'true' || mode === 'yes') return 'enforce';
  return null;
}

function parseModeMap(raw, { uppercaseKeys = false } = {}) {
  const text = String(raw || '').trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out = {};
    for (const [key, value] of Object.entries(parsed)) {
      const mode = parseSendMode(value);
      if (!mode) continue;
      const id = uppercaseKeys ? String(key).trim().toUpperCase() : String(key).trim();
      if (id) out[id] = mode;
    }
    return out;
  } catch {
    return {};
  }
}

/** Kebijakan global: `TRISTAN_SEND_SIGNATURE_MODE`, lalu alias boolean lama. */
export function globalSendSignaturePolicy() {
  const rawMode = String(process.env.TRISTAN_SEND_SIGNATURE_MODE ?? '').trim();
  const explicit = parseSendMode(rawMode);
  const rawLegacy = String(process.env.TRISTAN_REQUIRE_SEND_SIGNATURE ?? '').trim();
  const legacy = parseSendMode(rawLegacy);
  if (explicit) {
    // MODE eksplisit menang; peringatkan bila alias lama bertentangan agar
    // operator tidak mengira REQUIRE=1 mengaktifkan enforce saat MODE=off.
    if (legacy && legacy !== explicit) {
      warnOnce(
        `mode-conflict:${explicit}:${legacy}`,
        `TRISTAN_REQUIRE_SEND_SIGNATURE=${rawLegacy} bertentangan dengan TRISTAN_SEND_SIGNATURE_MODE=${rawMode}; memakai MODE=${explicit}.`,
      );
    }
    return { mode: explicit, source: 'global' };
  }
  if (rawMode) warnOnce(`mode-invalid:${rawMode.slice(0, 20)}`, `TRISTAN_SEND_SIGNATURE_MODE "${rawMode.slice(0, 20)}" tidak dikenal; memakai fallback.`);
  if (legacy) return { mode: legacy, source: 'legacy_flag' };
  return { mode: 'off', source: 'default' };
}

/**
 * Kebijakan dari env tanpa melihat kolom DB perangkat:
 * perangkat (env) → business_code (env) → global/alias.
 */
function envScopedSignaturePolicy(req = {}) {
  const device = req.device;
  if (device) {
    const deviceId = String(device.id || '').trim();
    if (deviceId) {
      const deviceMap = parseModeMap(process.env.TRISTAN_SEND_SIGNATURE_DEVICE_MODES);
      if (deviceMap[deviceId]) return { mode: deviceMap[deviceId], source: 'device_env' };
    }
  }
  const businessMap = parseModeMap(process.env.TRISTAN_SEND_SIGNATURE_BUSINESS_MODES, { uppercaseKeys: true });
  if (Object.keys(businessMap).length) {
    const businessCode = String(
      req.internalSender?.businessCode
      || businessCodeForUserId(device?.user_id || req.user?.id),
    ).trim().toUpperCase();
    if (businessCode && businessMap[businessCode]) {
      return { mode: businessMap[businessCode], source: 'business_env' };
    }
  }
  return globalSendSignaturePolicy();
}

/**
 * Kebijakan efektif untuk permintaan token perangkat.
 * Urutan: perangkat (DB) → perangkat (env) → business_code (env) → global.
 */
export function sendSignaturePolicy(req = {}) {
  const device = req.device;
  const deviceMode = device ? parseSendMode(device.signature_mode) : null;
  if (deviceMode) {
    // WG-B29-03: override DB yang melonggarkan enforce harus terlihat di log.
    if (deviceMode === 'off') {
      const higher = envScopedSignaturePolicy(req);
      if (higher.mode === 'enforce') {
        warnOnce(
          `device-db-off:${String(device.id || '-')}`,
          `devices.signature_mode="off" menimpa kebijakan ${higher.source}=enforce; perangkat tersebut tetap legacy.`,
        );
      }
    }
    return { mode: deviceMode, source: 'device' };
  }
  return envScopedSignaturePolicy(req);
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

/**
 * Middleware saklar bertahap untuk `/send` dan `/api/v1/send` (token perangkat).
 * `off` mempertahankan legacy 200; `warn` tetap melayani legacy tetapi
 * menandai log/metrik; `enforce` menolak tanpa HMAC v1 valid dengan 401.
 * Bila header tanda tangan dikirim, verifikasi tetap memakai
 * `requireInternalSignature` (header tidak valid selalu 401).
 */
export function requireSendSignature(req, res, next) {
  const policy = sendSignaturePolicy(req);
  req.signaturePolicy = policy.mode;
  req.signaturePolicySource = policy.source;
  const header = String(req.get('x-tristan-signature') || '').trim();
  if (!header) {
    req.signatureMode = 'legacy';
    if (policy.mode === 'enforce') {
      req.signatureEnforced = true;
      throw httpError(401, 'X-Tristan-Signature wajib untuk endpoint /send (kebijakan strict).');
    }
    if (policy.mode === 'warn') req.signatureWarning = true;
    return next();
  }
  return requireInternalSignature(req, res, next);
}

/** Cacah mode tanda tangan per hari (tanpa menyimpan isi pesan). */
function recordStat(req, res) {
  const mode = req.signatureInvalid ? 'v1-invalid' : (req.signatureMode || 'legacy');
  const statusClass = `${Math.trunc(res.statusCode / 100)}xx`;
  try {
    const day = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO wa_send_stats (day, signature_mode, status_class, count)
      VALUES (?, ?, ?, 1)
      ON CONFLICT(day, signature_mode, status_class) DO UPDATE SET count = count + 1`)
      .run(day, mode, statusClass);
  } catch {
    // metrik tidak boleh mengganggu permintaan
  }
  if (SEND_POLICY_MODES.includes(req.signaturePolicy)) {
    try {
      const day = new Date().toISOString().slice(0, 10);
      const source = String(req.signaturePolicySource || 'default').slice(0, 40);
      db.prepare(`
        INSERT INTO wa_send_policy_stats (day, policy, policy_source, signature_mode, status_class, count)
        VALUES (?, ?, ?, ?, ?, 1)
        ON CONFLICT(day, policy, policy_source, signature_mode, status_class) DO UPDATE SET count = count + 1`)
        .run(day, req.signaturePolicy, source, mode, statusClass);
    } catch {
      // metrik tidak boleh mengganggu permintaan
    }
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
        signature_policy: req.signaturePolicy || 'off',
        signature_policy_source: req.signaturePolicySource || 'default',
        key_id: req.signatureKeyId || null,
        idempotency: req.idempotencyState || 'absent',
        status: res.statusCode,
        ...(req.signatureEnforced ? { signature_enforced: true } : {}),
        ...(req.signatureWarning ? { signature_warn: true } : {}),
      }));
    } catch {
      // logging tidak boleh mengganggu permintaan
    }
  });
  next();
}
