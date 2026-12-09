import express from 'express';
import { db } from '../db.js';
import { cancelMessage, processDue, retryMessage, scheduleMessages } from '../messaging.js';
import { resolveRecipients } from '../recipients.js';
import {
  assert,
  clampInt,
  httpError,
  nowIso,
  parseDate,
} from '../utils.js';
import { assertSafeUrl } from '../ssrf.js';

const router = express.Router();

const MESSAGE_TYPES = ['text', 'image', 'video', 'audio', 'document'];
const STATUSES = ['scheduled', 'sending', 'sent', 'delivered', 'read', 'failed', 'canceled', 'pending', 'received'];

function getOwnedDevice(userId, deviceId) {
  const device = db.prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?').get(deviceId, userId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');
  return device;
}

router.get('/', (req, res) => {
  const page = clampInt(req.query.page, 1, 100000, 1);
  const limit = clampInt(req.query.limit, 1, 100, 25);
  const offset = (page - 1) * limit;

  const where = ['m.user_id = ?'];
  const params = [req.user.id];

  if (req.query.status && STATUSES.includes(String(req.query.status))) {
    where.push('m.status = ?');
    params.push(String(req.query.status));
  }
  if (req.query.direction === 'in' || req.query.direction === 'out') {
    where.push('m.direction = ?');
    params.push(req.query.direction);
  }
  if (req.query.device_id) {
    where.push('m.device_id = ?');
    params.push(String(req.query.device_id));
  }
  if (req.query.campaign_id) {
    where.push('m.campaign_id = ?');
    params.push(String(req.query.campaign_id));
  }
  if (req.query.q) {
    const search = `%${String(req.query.q).trim()}%`;
    where.push('(m.body LIKE ? OR m.to_jid LIKE ? OR m.to_name LIKE ?)');
    params.push(search, search, search);
  }

  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS count FROM messages m WHERE ${whereSql}`).get(...params).count;
  const items = db
    .prepare(`
      SELECT m.*, d.name AS device_name, d.phone AS device_phone, c.name AS campaign_name
      FROM messages m
      LEFT JOIN devices d ON d.id = m.device_id
      LEFT JOIN campaigns c ON c.id = m.campaign_id
      WHERE ${whereSql}
      ORDER BY m.created_at DESC, m.rowid DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  res.json({
    ok: true,
    data: {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

router.get('/:id', (req, res) => {
  const item = db
    .prepare(`
      SELECT m.*, d.name AS device_name, d.phone AS device_phone, c.name AS campaign_name
      FROM messages m
      LEFT JOIN devices d ON d.id = m.device_id
      LEFT JOIN campaigns c ON c.id = m.campaign_id
      WHERE m.id = ? AND m.user_id = ?
    `)
    .get(req.params.id, req.user.id);
  if (!item) throw httpError(404, 'Pesan tidak ditemukan.');
  res.json({ ok: true, data: { message: item } });
});

router.post('/send', async (req, res) => {
  const device = getOwnedDevice(req.user.id, req.body?.device_id);
  const input = req.body?.recipients ?? req.body?.targets ?? req.body?.target;
  const recipients = resolveRecipients(req.user.id, input);
  assert(recipients.length > 0, 400, 'Masukkan minimal satu nomor tujuan yang valid.');

  const type = MESSAGE_TYPES.includes(req.body?.type) ? req.body.type : 'text';
  const message = String(req.body?.message || '').trim();
  const mediaUrl = String(req.body?.media_url || req.body?.url || '').trim() || null;
  const scheduleRaw = req.body?.schedule_at;
  const scheduledDate = scheduleRaw ? parseDate(scheduleRaw) : new Date();
  assert(scheduledDate, 400, 'Format jadwal pengiriman tidak valid.');

  if (type === 'text') {
    assert(message.length > 0, 400, 'Isi pesan tidak boleh kosong.', { message: 'Isi pesan wajib diisi.' });
  } else {
    assert(mediaUrl, 400, 'URL media wajib diisi untuk tipe pesan ini.', {
      media_url: 'URL media wajib diisi.',
    });
    if (!/^data:/i.test(mediaUrl)) {
      await assertSafeUrl(mediaUrl).catch((error) => {
        throw httpError(400, `URL media tidak diizinkan: ${error.message}`, { media_url: error.message });
      });
    }
  }

  const startAt = scheduledDate.getTime() < Date.now() ? new Date() : scheduledDate;
  const delaySeconds = clampInt(req.body?.delay, 0, 3600, recipients.length > 1 ? 3 : 0);

  const rows = scheduleMessages({
    userId: req.user.id,
    deviceId: device.id,
    recipients,
    body: message,
    type,
    mediaUrl,
    startAt,
    delaySeconds,
  });

  setTimeout(() => {
    processDue().catch(() => {});
  }, 120);

  res.status(201).json({
    ok: true,
    data: {
      count: rows.length,
      ids: rows.map((row) => row.id),
      messages: rows.map((row) => ({
        id: row.id,
        target: row.to_jid,
        scheduled_at: row.scheduled_at,
      })),
    },
  });
});

router.delete('/:id', (req, res) => {
  const updated = cancelMessage(req.params.id, req.user.id);
  if (!updated) throw httpError(404, 'Pesan tidak ditemukan.');
  res.json({ ok: true, data: { message: updated } });
});

router.post('/:id/retry', (req, res) => {
  const updated = retryMessage(req.params.id, req.user.id);
  if (!updated) throw httpError(404, 'Pesan tidak ditemukan.');
  setTimeout(() => {
    processDue().catch(() => {});
  }, 120);
  res.json({ ok: true, data: { message: updated } });
});

export { MESSAGE_TYPES, STATUSES };
export default router;