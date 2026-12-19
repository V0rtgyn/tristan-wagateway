import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { db } from './db.js';
import { resetDevice } from './pacing.js';
import { fireWebhook } from './webhook.js';
import { httpError, nowIso } from './utils.js';

const SESSION_ROOT = path.resolve(process.env.SESSION_DIR || './sessions');
fs.mkdirSync(SESSION_ROOT, { recursive: true });

const waLogger = pino({
  level: process.env.BAILEYS_LOG && process.env.BAILEYS_LOG !== 'silent' ? process.env.BAILEYS_LOG : 'silent',
});

const sessions = new Map();
let cachedVersion = null;
let versionFetched = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getDevice(deviceId) {
  return db.prepare('SELECT * FROM devices WHERE id = ?').get(deviceId);
}

function sessionPath(deviceId) {
  if (!/^[a-zA-Z0-9_-]+$/.test(deviceId)) throw httpError(400, 'ID perangkat tidak valid.');
  return path.join(SESSION_ROOT, deviceId);
}

function hasSession(deviceId) {
  try {
    return fs.existsSync(path.join(sessionPath(deviceId), 'creds.json'));
  } catch {
    return false;
  }
}

function wipeSession(deviceId) {
  try {
    fs.rmSync(sessionPath(deviceId), { recursive: true, force: true });
  } catch (error) {
    console.warn('[tristan] Gagal menghapus sesi:', error.message);
  }
}

function updateDeviceStatus(deviceId, status, extra = {}) {
  const fields = ['status = @status', 'last_seen = @last_seen'];
  const params = { id: deviceId, status, last_seen: nowIso() };
  if (typeof extra.phone !== 'undefined') {
    fields.push('phone = @phone');
    params.phone = extra.phone;
  }
  if (extra.connected_at !== undefined) {
    fields.push('connected_at = @connected_at');
    params.connected_at = extra.connected_at;
  }
  db.prepare(`UPDATE devices SET ${fields.join(', ')} WHERE id = @id`).run(params);
}

function extractPhone(user) {
  if (!user) return null;
  const raw = user.phoneNumber || user.id || '';
  const digits = String(raw).split('@')[0].split(':')[0].replace(/\D/g, '');
  return digits || null;
}

async function getWaVersion() {
  if (versionFetched) return cachedVersion;
  versionFetched = true;
  try {
    const { version } = await fetchLatestBaileysVersion();
    cachedVersion = version;
  } catch {
    cachedVersion = null;
  }
  return cachedVersion;
}

async function teardownSession(session) {
  if (!session) return;
  session.manualStop = true;
  if (session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
  const sock = session.sock;
  session.sock = null;
  if (sock) {
    try {
      await sock.end(undefined);
    } catch {
      // Socket mungkin sudah tertutup.
    }
  }
}

async function startSocket(device, session) {
  if (session.manualStop) return;
  session.starting = true;

  try {
    const dir = sessionPath(device.id);
    fs.mkdirSync(dir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const version = await getWaVersion();

    if (session.manualStop) return;

    const sock = makeWASocket({
      auth: state,
      logger: waLogger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: true,
      syncFullHistory: false,
      generateHighQualityLinkPreview: true,
      ...(version ? { version } : {}),
      getMessage: async () => undefined,
    });

    session.sock = sock;
    session.starting = false;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
      handleConnectionUpdate(device.id, session, update).catch((error) => {
        console.error('[tristan] Kesalahan connection.update:', error.message);
      });
    });

    sock.ev.on('messages.upsert', (payload) => {
      import('./messaging.js')
        .then((messaging) => messaging.handleIncoming(device.id, payload))
        .catch((error) => console.error('[tristan] Kesalahan messages.upsert:', error.message));
    });
  } catch (error) {
    session.starting = false;
    session.sock = null;
    console.error(`[tristan] Gagal memulai perangkat ${device.name}:`, error.message);
    if (sessions.get(device.id) === session && !session.manualStop) {
      session.status = 'disconnected';
      updateDeviceStatus(device.id, 'disconnected');
      const fresh = getDevice(device.id);
      if (fresh) {
        fireWebhook(fresh, 'device.error', { message: error.message }).catch(() => {});
      }
    }
  }
}

async function handleConnectionUpdate(deviceId, session, update) {
  if (sessions.get(deviceId) !== session) return;
  const { connection, lastDisconnect, qr } = update;

  if (qr) {
    session.status = 'connecting';
    session.qr = qr;
    updateDeviceStatus(deviceId, 'connecting');
    try {
      session.qrDataUrl = await QRCode.toDataURL(qr, {
        margin: 1,
        width: 360,
        color: { dark: '#0b1220', light: '#ffffff' },
      });
    } catch {
      session.qrDataUrl = null;
    }
  }

  if (connection === 'open') {
    session.status = 'connected';
    session.qr = null;
    session.qrDataUrl = null;
    session.pairingCode = null;
    session.retry = 0;
    // Sesi baru: status ritme lama (mundur/kuota) tidak lagi relevan.
    resetDevice(deviceId);

    const phone = extractPhone(session.sock?.user);
    const connectedAt = nowIso();
    updateDeviceStatus(deviceId, 'connected', { phone, connected_at: connectedAt });
    const fresh = getDevice(deviceId);
    if (fresh) {
      // Redaksi nomor (K3-16): cukup 4 digit terakhir agar log tidak memuat PII penuh.
      const maskedPhone = phone ? String(phone).replace(/^(\d{2})\d+(\d{4})$/, '$1***$2') : '';
      console.log(`[tristan] Perangkat "${fresh.name}" terhubung (${maskedPhone || 'tanpa nomor'}).`);
      fireWebhook(fresh, 'device.connected', { phone: fresh.phone, connected_at: connectedAt }).catch(() => {});
    }
    return;
  }

  if (connection === 'close') {
    session.sock = null;
    session.qr = null;
    session.qrDataUrl = null;
    session.pairingCode = null;
    session.status = 'disconnected';

    if (session.manualStop) return;

    const statusCode =
      lastDisconnect?.error?.output?.statusCode ||
      lastDisconnect?.error?.output?.payload?.statusCode ||
      0;

    if (statusCode === DisconnectReason.loggedOut) {
      wipeSession(deviceId);
      updateDeviceStatus(deviceId, 'disconnected', { connected_at: null });
      sessions.delete(deviceId);
      const fresh = getDevice(deviceId);
      if (fresh) {
        fireWebhook(fresh, 'device.logged_out', { reason: 'logged_out' }).catch(() => {});
      }
      return;
    }

    if (statusCode === DisconnectReason.connectionReplaced) {
      updateDeviceStatus(deviceId, 'disconnected');
      sessions.delete(deviceId);
      const fresh = getDevice(deviceId);
      if (fresh) {
        fireWebhook(fresh, 'device.disconnected', { reason: 'connection_replaced' }).catch(() => {});
      }
      return;
    }

    session.retry = (session.retry || 0) + 1;
    if (session.retry > 6) {
      updateDeviceStatus(deviceId, 'disconnected');
      const fresh = getDevice(deviceId);
      if (fresh) {
        fireWebhook(fresh, 'device.disconnected', { reason: statusCode || 'connection_closed' }).catch(() => {});
      }
      return;
    }

    const delayMs = Math.min(30000, 2000 * 2 ** (session.retry - 1));
    updateDeviceStatus(deviceId, 'connecting');
    session.timer = setTimeout(() => {
      session.timer = null;
      const fresh = getDevice(deviceId);
      if (fresh && sessions.get(deviceId) === session && !session.manualStop) {
        startSocket(fresh, session).catch(() => {});
      }
    }, delayMs);
  }
}

export async function connect(deviceId, { force = false } = {}) {
  const device = getDevice(deviceId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');

  const existing = sessions.get(deviceId);
  if (existing && !force) {
    if (existing.status === 'connected') return getState(deviceId);
    if (existing.starting || existing.sock || existing.timer) return getState(deviceId);
  }

  if (existing) {
    await teardownSession(existing);
    sessions.delete(deviceId);
  }

  const session = {
    status: 'connecting',
    sock: null,
    qr: null,
    qrDataUrl: null,
    pairingCode: null,
    retry: 0,
    manualStop: false,
    timer: null,
    starting: false,
  };
  sessions.set(deviceId, session);
  updateDeviceStatus(deviceId, 'connecting');
  await startSocket(device, session);

  return getState(deviceId);
}

export function getState(deviceId) {
  const device = getDevice(deviceId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');
  const session = sessions.get(deviceId);
  return {
    id: device.id,
    status: session?.status || device.status,
    qr: session?.qrDataUrl || null,
    pairingCode: session?.pairingCode || null,
    phone: device.phone,
    name: device.name,
  };
}

export async function requestPairingCode(deviceId, rawPhone) {
  const device = getDevice(deviceId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');

  const digits = String(rawPhone || '').replace(/\D/g, '');
  const phone = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  if (phone.length < 9 || phone.length > 15) {
    throw httpError(400, 'Nomor WhatsApp tidak valid. Gunakan format 628xxxxxxxxxx.');
  }

  await connect(deviceId, { force: true });
  const session = sessions.get(deviceId);
  if (!session?.sock) throw httpError(400, 'Koneksi WhatsApp belum siap. Coba lagi.');

  await sleep(1400);
  if (sessions.get(deviceId) !== session || session.manualStop) {
    throw httpError(400, 'Koneksi dibatalkan. Silakan coba lagi.');
  }
  if (session.status === 'connected') {
    throw httpError(400, 'Perangkat sudah terhubung ke WhatsApp.');
  }

  try {
    const code = await session.sock.requestPairingCode(phone);
    session.pairingCode = code;
    return { phone, pairingCode: code };
  } catch (error) {
    throw httpError(
      400,
      'Gagal membuat kode pairing. Pastikan nomor belum terhubung ke gateway lain, lalu coba lagi.',
    );
  }
}

export async function logout(deviceId) {
  const device = getDevice(deviceId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');

  const session = sessions.get(deviceId);
  if (session) {
    session.manualStop = true;
    if (session.timer) clearTimeout(session.timer);
    if (session.sock) {
      try {
        await session.sock.logout();
      } catch {
        try {
          await session.sock.end(undefined);
        } catch {
          // diamkan
        }
      }
    }
    sessions.delete(deviceId);
  }

  wipeSession(deviceId);
  updateDeviceStatus(deviceId, 'disconnected', { connected_at: null });
  const fresh = getDevice(deviceId);
  if (fresh) {
    fireWebhook(fresh, 'device.logged_out', { reason: 'manual_logout' }).catch(() => {});
  }
  return { ok: true };
}

export async function removeDevice(deviceId) {
  await logout(deviceId);
  db.prepare('DELETE FROM devices WHERE id = ?').run(deviceId);
  db.prepare('DELETE FROM auto_replies WHERE device_id = ?').run(deviceId);
  return { ok: true };
}

export function getSocket(deviceId) {
  const session = sessions.get(deviceId);
  if (!session || session.status !== 'connected' || !session.sock) return null;
  return session.sock;
}

/**
 * Hanya untuk uji: suntik socket tiruan tanpa koneksi WhatsApp nyata.
 * Nonaktif di produksi agar tak bisa dipakai menyalahi jalur sungguhan.
 */
export function __setSocketForTest(deviceId, sock) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Penyuntikan socket tidak tersedia di produksi.');
  }
  sessions.set(deviceId, {
    status: 'connected',
    sock,
    retry: 0,
    manualStop: true,
    timer: null,
    starting: false,
  });
}

export async function getGroups(deviceId) {
  const sock = getSocket(deviceId);
  if (!sock) throw httpError(400, 'Perangkat harus terhubung untuk memuat grup.');
  try {
    const groups = await sock.groupFetchAllParticipating();
    return Object.values(groups)
      .map((group) => ({
        id: group.id,
        name: group.subject || 'Grup tanpa nama',
        size: group.participants?.length || 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    throw httpError(500, `Gagal memuat daftar grup: ${error.message}`);
  }
}

export function countConnected() {
  let connected = 0;
  for (const session of sessions.values()) {
    if (session.status === 'connected') connected += 1;
  }
  return connected;
}

export async function restoreSessions() {
  db.prepare("UPDATE devices SET status = 'disconnected' WHERE status <> 'disconnected'").run();
  const devices = db.prepare('SELECT * FROM devices').all();
  for (const device of devices) {
    if (!hasSession(device.id)) continue;
    console.log(`[tristan] Memulihkan sesi perangkat "${device.name}"...`);
    connect(device.id).catch((error) => {
      console.error(`[tristan] Gagal memulihkan "${device.name}":`, error.message);
    });
  }
}

export async function shutdownSessions() {
  const tasks = [];
  for (const session of sessions.values()) {
    tasks.push(teardownSession(session));
  }
  sessions.clear();
  await Promise.allSettled(tasks);
}

export function hasStoredSession(deviceId) {
  return hasSession(deviceId);
}