/**
 * Bridge WebSocket `/ws` vendor RLRADIUS (Fase 3.3): autentikasi token/IP,
 * batas payload + laju per koneksi, cakupan perangkat opsional, dan pemantauan
 * status/QR perangkat.
 */
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { connect, getState, logout } from './devices.js';
import { normalizePhone } from './utils.js';
import { clientIp } from './rlradius-clientip.js';
import { resolveRlDevice } from './rlradius-device.js';
import {
  WS_MAX_PAYLOAD,
  parseAllowedDevices,
  isDeviceAllowed,
  createConnectionRateLimiter,
} from './rlradius-ws-guard.js';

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
