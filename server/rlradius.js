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
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer } from 'ws';
import { db } from './db.js';
import { connect, getState, logout } from './devices.js';
import { processMessage, scheduleMessages } from './messaging.js';
import { normalizeJid, normalizePhone, nowIso } from './utils.js';
import {
  WS_MAX_PAYLOAD,
  parseAllowedDevices,
  isDeviceAllowed,
  createConnectionRateLimiter,
} from './rlradius-ws-guard.js';
import {
  loadRlPublicKey,
  verifyRlPayload,
  ReplayGuard,
  RL_SKEW_SECONDS,
} from './rlradius-signature.js';

// Kunci publik panel RLRADIUS (dapat diganti lewat RLRADIUS_PUBLIC_KEY, base64 DER/SPKI).
const rlVerifyKey = loadRlPublicKey();

const SKEW_SECONDS = RL_SKEW_SECONDS;
const FAIL_LIMIT = 20;
const BLOCK_MS = 60 * 60 * 1000;
const authFailures = new Map();
const replayGuard = new ReplayGuard();
// Origin panel vendor (bawaan * mengikuti perilaku waonpremise; batasi bila panel diketahui).
const CORS_ORIGIN = String(process.env.RLRADIUS_CORS_ORIGIN || '*').trim() || '*';

// Akun/perangkat default untuk integrasi "Alinea Network". Dipakai bila nomor
// `sender` dari panel belum cocok dengan nomor perangkat yang sudah terhubung.
const ALINEA_EMAIL = process.env.RLRADIUS_USER_EMAIL || 'alinea@alineanetwork.id';

/**
 * IP untuk log/blokir. Header X-Forwarded-For hanya dipercaya bila
 * RLRADIUS_TRUST_PROXY=1 (proxy tepercaya); yang dipakai elemen paling kanan
 * (alamat yang ditambahkan proxy kita), bukan yang dikirim klien.
 */
function clientIp(req) {
  if (String(process.env.RLRADIUS_TRUST_PROXY || '') === '1') {
    const forwarded = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    if (forwarded.length) return forwarded[forwarded.length - 1].replace(/^::ffff:/, '');
  }
  return String(req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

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

/**
 * Cari perangkat untuk nomor pengirim dari panel. Urutan:
 *  1. nomor perangkat yang sudah terhubung (paling akurat),
 *  2. RLRADIUS_DEVICE_ID bila disetel,
 *  3. satu-satunya perangkat milik akun Alinea Network.
 */
export function resolveRlDevice(sender) {
  const phone = normalizePhone(sender);
  const devices = db.prepare('SELECT * FROM devices').all();

  if (phone) {
    const byPhone = devices.find((device) => normalizePhone(device.phone) === phone);
    if (byPhone) return byPhone;
  }

  if (process.env.RLRADIUS_DEVICE_ID) {
    const forced = devices.find((device) => device.id === process.env.RLRADIUS_DEVICE_ID);
    if (forced) return forced;
  }

  const owned = db
    .prepare(
      `SELECT d.* FROM devices d JOIN users u ON u.id = d.user_id
       WHERE u.email = ? COLLATE NOCASE`,
    )
    .all(ALINEA_EMAIL);
  if (owned.length === 1) return owned[0];

  return null;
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

function wsSend(ws, payload) {
  if (ws.readyState === 1) ws.send(JSON.stringify(payload));
}

/**
 * Pantau status perangkat setelah permintaan pairing dan kirim QR/status ke
 * panel lewat WebSocket yang sama.
 */
function watchDevice(ws, deviceId, timeoutMs = 60000) {
  const started = Date.now();
  let lastQr = null;
  if (ws._rlWatch) clearInterval(ws._rlWatch);
  const timer = setInterval(() => {
    if (ws.readyState !== 1 || Date.now() - started > timeoutMs) {
      clearInterval(timer);
      return;
    }
    let state;
    try {
      state = getState(deviceId);
    } catch {
      clearInterval(timer);
      return;
    }
    if (state.status === 'connected') {
      clearInterval(timer);
      const phone = normalizePhone(state.phone);
      wsSend(ws, {
        error: false,
        result: 'CONNECTED',
        jid: phone ? `${phone}@s.whatsapp.net` : null,
      });
      return;
    }
    if (state.qr && state.qr !== lastQr) {
      lastQr = state.qr;
      wsSend(ws, { error: false, result: 'QR', qr: state.qr });
    }
  }, 1500);
  ws._rlWatch = timer;
  ws.on('close', () => clearInterval(timer));
}

export function attachRlRadiusWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: WS_MAX_PAYLOAD });
  const wsToken = String(process.env.RLRADIUS_WS_TOKEN || '').trim();
  const allowIps = String(process.env.RLRADIUS_WS_ALLOW_IPS || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  // Otorisasi per perangkat opsional (Fase 3.3): bila diisi, hanya device id
  // pada daftar ini yang boleh diakses lewat /ws. Kosong = perilaku lama.
  const allowedDevices = parseAllowedDevices(process.env.RLRADIUS_WS_DEVICE_IDS);

  if (wsToken.length < 16 && allowIps.length === 0) {
    console.warn('[rlradius] RLRADIUS_WS_TOKEN/RLRADIUS_WS_ALLOW_IPS kosong — semua koneksi /ws akan ditolak.');
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const provided = String(
      url.searchParams.get('token') || req.headers['x-rl-ws-token'] || '',
    ).trim();
    let ok = false;
    if (wsToken.length >= 16 && provided.length === wsToken.length) {
      ok = crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(wsToken));
    }
    if (!ok && allowIps.length > 0) {
      // Hanya alamat tepercaya: socket atau (bila RLRADIUS_TRUST_PROXY=1) elemen
      // X-Forwarded-For paling kanan. Header klien mentah tidak dipercaya.
      const remote = clientIp(req);
      ok = remote !== 'unknown' && allowIps.includes(remote);
    }
    if (!ok) {
      console.warn('[rlradius] WebSocket ditolak: token/IP panel tidak diizinkan.');
      ws.close(1008, 'unauthorized');
      return;
    }
    ws.on('error', (error) => console.warn('[rlradius] WebSocket error:', error.message));

    // Batas laju per koneksi: koneksi yang membanjiri pesan diputus.
    const wsLimiter = createConnectionRateLimiter();
    let closedForFlood = false;

    ws.on('message', async (raw) => {
      if (!wsLimiter.allow()) {
        if (!closedForFlood) {
          closedForFlood = true;
          console.warn('[rlradius] WebSocket ditutup: laju pesan melebihi batas.');
          ws.close(1008, 'rate_limited');
        }
        return;
      }
      let payload;
      try {
        payload = JSON.parse(String(raw));
      } catch {
        return;
      }

      const action = String(payload?.action || '');
      const sender = payload?.senderphone;
      if (!action || typeof sender === 'undefined') return;

      const device = resolveRlDevice(sender);
      if (!device || !isDeviceAllowed(device.id, allowedDevices)) {
        if (device) console.warn(`[rlradius] Perangkat ${device.id} di luar cakupan /ws.`);
        wsSend(ws, { error: true, result: 'DISCONNECT', jid: null });
        return;
      }

      if (action === 'logout') {
        // Logout hanya boleh untuk nomor yang benar-benar cocok dengan perangkat.
        const senderPhone = normalizePhone(sender);
        if (!senderPhone || normalizePhone(device.phone) !== senderPhone) {
          wsSend(ws, { error: true, result: 'DISCONNECT', jid: null });
          return;
        }
        try {
          await logout(device.id);
        } catch (error) {
          console.warn('[rlradius] Logout gagal:', error.message);
        }
        wsSend(ws, { error: true, result: 'DISCONNECT', jid: null });
        return;
      }

      if (action !== 'cekstatus' && action !== 'reconnect') {
        wsSend(ws, { error: true, result: 'DISCONNECT', jid: null });
        return;
      }

      const state = getState(device.id);
      if (state.status === 'connected') {
        const phone = normalizePhone(state.phone) || normalizePhone(sender);
        wsSend(ws, {
          error: false,
          result: 'CONNECTED',
          jid: phone ? `${phone}@s.whatsapp.net` : null,
        });
        return;
      }

      if (state.qr) {
        wsSend(ws, { error: false, result: 'QR', qr: state.qr });
      } else {
        wsSend(ws, { error: true, result: 'DISCONNECT', jid: null });
      }

      if (action === 'reconnect' || state.status !== 'connecting') {
        connect(device.id).catch((error) =>
          console.warn('[rlradius] Gagal menghubungkan perangkat:', error.message),
        );
      }
      watchDevice(ws, device.id);
    });
  });

  return wss;
}
