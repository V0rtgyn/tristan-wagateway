import express from 'express';
import { db } from '../db.js';
import { assert, httpError, nowIso, uid } from '../utils.js';

const router = express.Router();
const MATCH_TYPES = ['contains', 'exact', 'starts_with'];

function getOwnedDevice(userId, deviceId) {
  const device = db.prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?').get(deviceId, userId);
  if (!device) throw httpError(404, 'Perangkat tidak ditemukan.');
  return device;
}

router.get('/', (req, res) => {
  const params = [req.user.id];
  let filter = '';
  if (req.query.device_id) {
    filter = ' AND a.device_id = ?';
    params.push(String(req.query.device_id));
  }
  const items = db
    .prepare(`
      SELECT a.*, d.name AS device_name, d.phone AS device_phone
      FROM auto_replies a
      LEFT JOIN devices d ON d.id = a.device_id
      WHERE a.user_id = ?${filter}
      ORDER BY a.created_at DESC
    `)
    .all(...params);
  res.json({ ok: true, data: { items } });
});

router.post('/', (req, res) => {
  const device = getOwnedDevice(req.user.id, req.body?.device_id);
  const keyword = String(req.body?.keyword || '').trim();
  const response = String(req.body?.response || '').trim();
  const matchType = MATCH_TYPES.includes(req.body?.match_type) ? req.body.match_type : 'contains';

  assert(keyword.length >= 1, 400, 'Kata kunci wajib diisi.', { keyword: 'Wajib diisi.' });
  assert(keyword.length <= 120, 400, 'Kata kunci terlalu panjang.');
  assert(response.length > 0, 400, 'Balasan wajib diisi.', { response: 'Wajib diisi.' });
  assert(response.length <= 5000, 400, 'Balasan terlalu panjang.');

  const id = uid('ar');
  db.prepare(`
    INSERT INTO auto_replies (id, user_id, device_id, keyword, match_type, response, enabled, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, req.user.id, device.id, keyword, matchType, response, req.body?.enabled === false ? 0 : 1, nowIso());
  const item = db.prepare('SELECT * FROM auto_replies WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: { auto_reply: item } });
});

router.patch('/:id', (req, res) => {
  const rule = db
    .prepare('SELECT * FROM auto_replies WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!rule) throw httpError(404, 'Auto-reply tidak ditemukan.');

  const device = req.body?.device_id
    ? getOwnedDevice(req.user.id, req.body.device_id)
    : getOwnedDevice(req.user.id, rule.device_id);
  const keyword = String(req.body?.keyword ?? rule.keyword).trim();
  const response = String(req.body?.response ?? rule.response).trim();
  const matchType = MATCH_TYPES.includes(req.body?.match_type)
    ? req.body.match_type
    : rule.match_type;
  const enabled =
    req.body?.enabled === undefined ? rule.enabled : req.body.enabled ? 1 : 0;

  assert(keyword.length >= 1, 400, 'Kata kunci wajib diisi.');
  assert(response.length > 0, 400, 'Balasan wajib diisi.');

  db.prepare(`
    UPDATE auto_replies
    SET device_id = ?, keyword = ?, match_type = ?, response = ?, enabled = ?
    WHERE id = ?
  `).run(device.id, keyword, matchType, response, enabled, rule.id);
  const updated = db.prepare('SELECT * FROM auto_replies WHERE id = ?').get(rule.id);
  res.json({ ok: true, data: { auto_reply: updated } });
});

router.delete('/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM auto_replies WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (!result.changes) throw httpError(404, 'Auto-reply tidak ditemukan.');
  res.json({ ok: true, data: { message: 'Auto-reply dihapus.' } });
});

export default router;