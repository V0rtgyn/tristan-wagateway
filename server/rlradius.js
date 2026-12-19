/**
 * Integrasi RLRADIUS — endpoint kompatibel vendor ON-PREMISE.
 *
 * Panel RLRADIUS memanggil `POST /send-message` dengan tiga parameter:
 *   sender  — nomor WhatsApp pengirim yang terdaftar di panel
 *   number  — nomor tujuan
 *   message — isi pesan
 *
 * Setiap request ditandatangani Ed25519 oleh panel:
 *   payload  : `${x-rl-trace}\n${body mentah}`
 *   signature: header `x-rl-token` (hex, 128 karakter)
 *   timestamp: header `x-rl-trace` (detik epoch, toleransi 5 menit)
 *
 * WebSocket `/ws` dipakai panel untuk cek status, pairing QR, reconnect,
 * dan logout. Protokolnya mengikuti implementasi waonpremise:
 *   { action: 'cekstatus' | 'reconnect' | 'logout', senderphone }
 *   balasan: { error, result: 'CONNECTED' | 'QR' | 'DISCONNECT', qr?, jid? }
 */
import express from 'express';
import { db } from './db.js';
import { getState } from './devices.js';
import { processMessage, scheduleMessages } from './messaging.js';
import { normalizeJid, normalizePhone, nowIso } from './utils.js';
import {
  loadRlPublicKey,
  verifyRlPayload,
  ReplayGuard,
  RL_SKEW_SECONDS,
} from './rlradius-signature.js';

// Kunci publik panel RLRADIUS (dapat diganti lewat RLRADIUS_PUBLIC_KEY, base64 DER/SPKI).
const rlVerifyKey = loadRlPublicKey();

import { clientIp } from './rlradius-clientip.js';
import { resolveRlDevice } from './rlradius-device.js';
export { attachRlRadiusWebSocket } from './rlradius-ws.js';

const SKEW_SECONDS = RL_SKEW_SECONDS;
const FAIL_LIMIT = 20;
const BLOCK_MS = 60 * 60 * 1000;
const authFailures = new Map();
const replayGuard = new ReplayGuard();
// Origin panel vendor (bawaan * mengikuti perilaku waonpremise; batasi bila panel diketahui).
const CORS_ORIGIN = String(process.env.RLRADIUS_CORS_ORIGIN || '*').trim() || '*';



function isBlocked(ip) {
  const entry = authFailures.get(ip);
  if (!entry?.blockedUntil) return false;
  if (Date.now() >= entry.blockedUntil) {
    authFailures.delete(ip);
    return false;
  }
  return true;
}

function registerFailure(ip) {
  const now = Date.now();
  let entry = authFailures.get(ip);
  if (!entry) entry = { count: 0, windowStart: now, blockedUntil: 0 };
  // Hitungan "20 kegagalan per jam" dengan jendela waktu, bukan akumulasi tanpa batas.
  if (now - entry.windowStart > BLOCK_MS) {
    entry.count = 0;
    entry.windowStart = now;
  }
  entry.count += 1;
  if (entry.count >= FAIL_LIMIT) {
    entry.blockedUntil = now + BLOCK_MS;
    entry.count = 0;
    entry.windowStart = now;
    console.warn(`[rlradius] IP diblokir 1 jam karena percobaan tanda tangan gagal: ${ip}`);
  }
  authFailures.set(ip, entry);
  // Cegah map tumbuh tanpa batas bila diserang dari banyak alamat.
  if (authFailures.size > 5000) {
    authFailures.delete(authFailures.keys().next().value);
  }
}

export function verifyRlSignature(req) {
  return verifyRlPayload({
    trace: req.headers['x-rl-trace'],
    token: req.headers['x-rl-token'],
    rawBody: req.rawBody ?? '',
    key: rlVerifyKey,
    skewSeconds: SKEW_SECONDS,
  });
}

function rlLog(fields) {
  try {
    console.log(JSON.stringify({ scope: 'rlradius.send', signature_mode: 'ed25519', ...fields }));
  } catch {
    // logging tidak boleh menggagalkan permintaan
  }
}


function rlCors(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Rl-Trace, X-Rl-Token');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}

async function waitForResult(messageId, timeoutMs = 4000) {
  const started = Date.now();
  for (;;) {
    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
    if (!row) return null;
    if (['sent', 'delivered', 'read', 'failed', 'canceled'].includes(row.status)) return row;
    if (Date.now() - started >= timeoutMs) return row;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export const rlRadiusRouter = express.Router();

rlRadiusRouter.use(rlCors);

rlRadiusRouter.post('/', async (req, res) => {
  const ip = clientIp(req);
  if (isBlocked(ip)) {
    return res.status(429).json({ status: false, message: 'Too many requests' });
  }
  const token = String(req.headers['x-rl-token'] || '').trim();
  if (!verifyRlSignature(req)) {
    registerFailure(ip);
    console.warn(`[rlradius] Tanda tangan ditolak dari ${ip}`);
    rlLog({ outcome: 'reject', reason: 'signature', ip });
    return res.status(401).json({ status: false, message: 'Forbidden' });
  }
  if (!replayGuard.claim(token, res)) {
    // Replay tidak dihitung sebagai kegagalan autentikasi agar retry sah vendor
    // tidak memicu blokir IP; tetap ditolak 401 sesuai protokol panel.
    console.warn(`[rlradius] Tanda tangan diputar ulang dari ${ip}`);
    rlLog({ outcome: 'reject', reason: 'replay', ip });
    return res.status(401).json({ status: false, message: 'Forbidden' });
  }

  const body = req.body || {};
  if (
    typeof body.sender === 'undefined' ||
    typeof body.number === 'undefined' ||
    typeof body.message === 'undefined'
  ) {
    return res.status(422).json({ status: false, message: 'Parameter salah' });
  }

  const message = String(body.message);
  if (!message.trim()) {
    return res.status(422).json({ status: false, message: 'Pesan tidak boleh kosong' });
  }

  const device = resolveRlDevice(body.sender);
  if (!device) {
    return res.status(404).json({
      status: false,
      message: 'Nomor pengirim tidak terdaftar di gateway.',
    });
  }

  const state = getState(device.id);
  if (state.status !== 'connected') {
    return res.status(400).json({
      status: false,
      message: 'Perangkat WhatsApp belum terhubung. Hubungkan lewat dashboard atau pairing QR.',
    });
  }

  const jid = normalizeJid(body.number);
  if (!jid) {
    return res.status(400).json({ status: false, message: 'Nomor tujuan tidak valid' });
  }

  try {
    const rows = scheduleMessages({
      userId: device.user_id,
      deviceId: device.id,
      recipients: [{ jid, phone: normalizePhone(body.number), name: null }],
      body: message,
      type: 'text',
      startAt: new Date(),
      delaySeconds: 0,
      // Notifikasi RLRADIUS bisa berisi teks identik berulang (mis. tagihan
      // bulanan), jadi dedupe isi tidak dipakai untuk jalur ini.
      dedupe: false,
    });

    if (!rows.length) {
      // Duplikat persis dalam jendela dedupe dianggap sudah terkirim.
      return res.json({
        status: true,
        message: 'Pesan identik baru saja dikirim; duplikat dilewati.',
        response: { duplicate: true },
      });
    }

    await processMessage(rows[0].id);
    const row = await waitForResult(rows[0].id);

    if (!row || row.status === 'failed') {
      return res.status(400).json({
        status: false,
        message: row?.error || 'Gagal mengirim pesan',
        response: row ? { id: row.id, status: row.status } : null,
      });
    }

    if (['scheduled', 'pending', 'sending'].includes(row.status)) {
      return res.json({
        status: true,
        message: 'Pesan masuk antrean pengiriman.',
        response: { id: row.id, status: row.status, target: row.to_jid },
      });
    }

    // Redaksi JID (N-04): hanya 4 digit terakhir nomor yang dicatat.
    const maskedJid = String(row.to_jid || '').replace(/^(\d{2})\d+(\d{4})@/, '$1***$2@');
    console.log(`[rlradius] Pesan terkirim -> ${device.name} -> ${maskedJid}`);
    rlLog({ outcome: 'sent', device_id: device.id, message_id: row.id, status: row.status });
    return res.json({
      status: true,
      message: 'Pesan berhasil dikirim',
      response: {
        id: row.id,
        wa_message_id: row.wa_message_id || null,
        target: row.to_jid,
        status: row.status,
        sent_at: row.sent_at || nowIso(),
      },
    });
  } catch (error) {
    console.error('[rlradius] Gagal mengirim pesan:', error.message);
    return res.status(500).json({
      status: false,
      message: error.message || 'Gagal mengirim pesan',
    });
  }
});
