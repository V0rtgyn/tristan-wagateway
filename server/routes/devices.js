import express from 'express';
import { db } from '../db.js';
import {
  connect,
  getGroups,
  getState,
  logout,
  removeDevice,
  requestPairingCode,
} from '../devices.js';
import { assert, httpError, nowIso, randomToken } from '../utils.js';
import { assertSafeUrl } from '../ssrf.js';
import { getPlan } from '../plans.js';

const router = express.Router();

/**
 * Batas jumlah perangkat untuk seorang pengguna.
 * Owner platform (is_admin) tidak dibatasi; pengguna lain mengikuti paketnya.
 * Pengguna tanpa paket yang dikenal dianggap paket gratis (1 perangkat).
 */
export function deviceLimitFor(user) {
  if (!user) return 0;
  if (user.is_admin) return Infinity;
  const plan = getPlan(user.plan);
  return plan?.device_limit ?? 1;
}

/** Jumlah perangkat yang dimiliki pengguna saat ini. */
export function deviceCountFor(userId) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM devices WHERE user_id = ?').get(userId);
  return row?.count || 0;
}

function getOwnedDevice(req, deviceId) {
  const device = db
    .prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?')
    .get(deviceId, req.user.id);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');
  return device;
}

router.get('/', (req, res) => {
  const devices = db
    .prepare(`
      SELECT d.*,
        (SELECT COUNT(*) FROM messages m WHERE m.device_id = d.id AND m.direction = 'out') AS total_messages,
        (SELECT COUNT(*) FROM messages m WHERE m.device_id = d.id AND m.direction = 'out' AND substr(m.created_at, 1, 10) = date('now')) AS today_messages
      FROM devices d
      WHERE d.user_id = ?
      ORDER BY d.created_at ASC
    `)
    .all(req.user.id);

  res.json({ ok: true, data: { items: devices } });
});

router.post('/', (req, res) => {
  const name = String(req.body?.name || '').trim();
  assert(name.length >= 2, 400, 'Nama perangkat minimal 2 karakter.', { name: 'Minimal 2 karakter.' });
  assert(name.length <= 60, 400, 'Nama perangkat terlalu panjang.', { name: 'Maksimal 60 karakter.' });

  // Tegakkan batas perangkat sesuai paket pengguna.
  const limit = deviceLimitFor(req.user);
  const used = deviceCountFor(req.user.id);
  if (used >= limit) {
    throw httpError(
      403,
      `Batas perangkat paket Anda tercapai (${used}/${limit}). Hapus perangkat yang tidak terpakai atau tingkatkan paket.`,
      { limit, used },
    );
  }

  const id = `dev_${randomToken('').replace(/-/g, '').slice(0, 16)}`;
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO devices (id, user_id, name, status, token, webhook_secret, created_at, last_seen)
    VALUES (?, ?, ?, 'disconnected', ?, ?, ?, ?)
  `).run(id, req.user.id, name, randomToken('twg'), randomToken('whsec'), createdAt, createdAt);

  const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: { device } });
});

router.patch('/:id', async (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  const fields = [];
  const params = { id: device.id };

  if (typeof req.body?.name === 'string') {
    const name = req.body.name.trim();
    assert(name.length >= 2, 400, 'Nama perangkat minimal 2 karakter.');
    fields.push('name = @name');
    params.name = name;
  }

  if (typeof req.body?.webhook_url === 'string') {
    const url = req.body.webhook_url.trim();
    if (url) {
      await assertSafeUrl(url).catch((error) => {
        throw httpError(400, `URL webhook tidak diizinkan: ${error.message}`);
      });
    }
    fields.push('webhook_url = @webhook_url');
    params.webhook_url = url || null;
  }

  if (req.body?.reset_webhook_secret === true) {
    fields.push('webhook_secret = @webhook_secret');
    params.webhook_secret = randomToken('whsec');
  }

  if (!fields.length) throw httpError(400, 'Tidak ada perubahan yang dikirim.');
  db.prepare(`UPDATE devices SET ${fields.join(', ')} WHERE id = @id`).run(params);
  const updated = db.prepare('SELECT * FROM devices WHERE id = ?').get(device.id);
  res.json({ ok: true, data: { device: updated } });
});

router.delete('/:id', async (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  await removeDevice(device.id);
  res.json({ ok: true, data: { message: 'Perangkat dihapus.' } });
});

router.post('/:id/connect', async (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  const phone = String(req.body?.phone || '').trim();

  if (phone) {
    const result = await requestPairingCode(device.id, phone);
    res.json({ ok: true, data: { ...getState(device.id), ...result } });
    return;
  }

  const state = await connect(device.id);
  res.json({ ok: true, data: state });
});

router.get('/:id/qr', (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  res.json({ ok: true, data: getState(device.id) });
});

router.post('/:id/logout', async (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  await logout(device.id);
  res.json({ ok: true, data: { message: 'Perangkat berhasil diputuskan.' } });
});

router.post('/:id/rotate-token', (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  const token = randomToken('twg');
  db.prepare('UPDATE devices SET token = ? WHERE id = ?').run(token, device.id);
  res.json({ ok: true, data: { token } });
});

router.get('/:id/groups', async (req, res) => {
  const device = getOwnedDevice(req, req.params.id);
  const groups = await getGroups(device.id);
  res.json({ ok: true, data: { items: groups } });
});

export default router;