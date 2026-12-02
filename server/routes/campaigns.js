import express from 'express';
import { db } from '../db.js';
import { refreshCampaign, scheduleMessages } from '../messaging.js';
import { resolveRecipients } from '../recipients.js';
import { assert, clampInt, httpError, nowIso, parseDate, uid } from '../utils.js';

const router = express.Router();

router.get('/', (req, res) => {
  const items = db
    .prepare(`
      SELECT c.*, d.name AS device_name, d.phone AS device_phone
      FROM campaigns c
      LEFT JOIN devices d ON d.id = c.device_id
      WHERE c.user_id = ?
      ORDER BY c.created_at DESC
    `)
    .all(req.user.id);
  res.json({ ok: true, data: { items } });
});

router.get('/:id', (req, res) => {
  const campaign = db
    .prepare(`
      SELECT c.*, d.name AS device_name, d.phone AS device_phone
      FROM campaigns c
      LEFT JOIN devices d ON d.id = c.device_id
      WHERE c.id = ? AND c.user_id = ?
    `)
    .get(req.params.id, req.user.id);
  if (!campaign) throw httpError(404, 'Siaran tidak ditemukan.');
  res.json({ ok: true, data: { campaign } });
});

router.post('/', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const message = String(req.body?.message || '').trim();
  const deviceId = String(req.body?.device_id || '');
  assert(name.length >= 2, 400, 'Nama siaran minimal 2 karakter.', { name: 'Minimal 2 karakter.' });
  assert(message.length > 0, 400, 'Isi pesan wajib diisi.', { message: 'Isi pesan wajib diisi.' });

  const device = db
    .prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?')
    .get(deviceId, req.user.id);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');

  let input = req.body?.recipients ?? req.body?.targets ?? req.body?.target;
  if (Array.isArray(req.body?.contact_ids) && req.body.contact_ids.length) {
    const ids = req.body.contact_ids.map(String).slice(0, 5000);
    const placeholders = ids.map(() => '?').join(',');
    const contacts = db
      .prepare(`SELECT name, phone FROM contacts WHERE user_id = ? AND id IN (${placeholders})`)
      .all(req.user.id, ...ids);
    input = contacts.map((contact) => ({ name: contact.name, phone: contact.phone }));
  }

  const recipients = resolveRecipients(req.user.id, input);
  assert(recipients.length > 0, 400, 'Pilih minimal satu penerima yang valid.');

  const scheduleRaw = req.body?.schedule_at;
  const scheduledDate = scheduleRaw ? parseDate(scheduleRaw) : new Date();
  assert(scheduledDate, 400, 'Format jadwal tidak valid.');
  const startAt = scheduledDate.getTime() < Date.now() ? new Date() : scheduledDate;
  const delaySeconds = clampInt(req.body?.delay, 1, 3600, 5);

  const campaignId = uid('cmp');
  const now = nowIso();
  db.prepare(`
    INSERT INTO campaigns (id, user_id, device_id, name, message, status, total, sent, failed, delay, scheduled_at, created_at)
    VALUES (?, ?, ?, ?, ?, 'scheduled', ?, 0, 0, ?, ?, ?)
  `).run(
    campaignId,
    req.user.id,
    device.id,
    name,
    message,
    recipients.length,
    delaySeconds,
    startAt.toISOString(),
    now,
  );

  const rows = scheduleMessages({
    userId: req.user.id,
    deviceId: device.id,
    campaignId,
    recipients: recipients.map((recipient) => ({
      ...recipient,
      body: message
        .replaceAll('{{nama}}', recipient.name ? recipient.name.split(' ')[0] : 'Kak')
        .replaceAll('{{name}}', recipient.name ? recipient.name.split(' ')[0] : 'Kak')
        .replaceAll('{{phone}}', recipient.phone || ''),
    })),
    body: message,
    startAt,
    delaySeconds,
  });

  refreshCampaign(campaignId);
  const campaign = db
    .prepare(`
      SELECT c.*, d.name AS device_name FROM campaigns c
      LEFT JOIN devices d ON d.id = c.device_id
      WHERE c.id = ?
    `)
    .get(campaignId);

  res.status(201).json({
    ok: true,
    data: { campaign, count: rows.length, ids: rows.map((row) => row.id) },
  });
});

router.post('/:id/cancel', (req, res) => {
  const campaign = db
    .prepare('SELECT * FROM campaigns WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!campaign) throw httpError(404, 'Siaran tidak ditemukan.');
  if (['done', 'canceled'].includes(campaign.status)) {
    throw httpError(400, 'Siaran ini sudah selesai dan tidak bisa dibatalkan.');
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE messages
      SET status = 'canceled'
      WHERE campaign_id = ? AND status IN ('scheduled', 'pending')
    `).run(campaign.id);
    db.prepare("UPDATE campaigns SET status = 'canceled' WHERE id = ?").run(campaign.id);
  })();

  refreshCampaign(campaign.id);
  res.json({ ok: true, data: { message: 'Siaran dibatalkan.' } });
});

export default router;