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

const DEFAULT_KEY_FILE = '/root/.tristan-secrets/wagateway/internal-send-key';
const DEFAULT_USERS_FILE = '/root/.tristan-secrets/wagateway/internal-business-users.json';
const BUSINESS_CODES = ['HOSTING', 'TRISATEL', 'HYDRO', 'SMM', 'PPOB'];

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

  const expected = loadKey();
  if (!expected) throw httpError(503, 'Endpoint internal belum dikonfigurasi (TRISTAN_INTERNAL_SEND_KEY kosong).');
  if (!timingSafeEqual(key, expected)) throw httpError(401, 'X-Tristan-Internal-Key tidak valid.');

  const businessCode = String(req.body?.business_code || '').trim().toUpperCase();
  if (!BUSINESS_CODES.includes(businessCode)) {
    throw httpError(400, `business_code wajib diisi (${BUSINESS_CODES.join(', ')}).`);
  }
  const mapping = loadBusinessUsers()[businessCode] || {};
  const userId = String(mapping.user_id || '').trim();
  if (!userId) {
    throw httpError(503, `Pemilik perangkat untuk business_code ${businessCode} belum dipetakan.`);
  }
  req.internalSender = { businessCode, userId };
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

export { BUSINESS_CODES };
