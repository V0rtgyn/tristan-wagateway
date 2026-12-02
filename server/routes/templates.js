import express from 'express';
import { db } from '../db.js';
import { assert, httpError, nowIso, uid } from '../utils.js';

const router = express.Router();

function sanitizeTemplate(req) {
  const name = String(req.body?.name || '').trim();
  const body = String(req.body?.body || '').trim();
  const category = String(req.body?.category || 'umum').trim().toLowerCase() || 'umum';
  assert(name.length >= 2, 400, 'Nama template minimal 2 karakter.', { name: 'Minimal 2 karakter.' });
  assert(name.length <= 80, 400, 'Nama template terlalu panjang.');
  assert(body.length > 0, 400, 'Isi template wajib diisi.', { body: 'Isi template wajib diisi.' });
  assert(body.length <= 5000, 400, 'Isi template terlalu panjang.');
  return { name, body, category: category.slice(0, 30) };
}

router.get('/', (req, res) => {
  const items = db
    .prepare('SELECT * FROM templates WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json({ ok: true, data: { items } });
});

router.post('/', (req, res) => {
  const data = sanitizeTemplate(req);
  const id = uid('tpl');
  db.prepare(
    'INSERT INTO templates (id, user_id, name, body, category, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(id, req.user.id, data.name, data.body, data.category, nowIso());
  const template = db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: { template } });
});

router.patch('/:id', (req, res) => {
  const template = db
    .prepare('SELECT * FROM templates WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!template) throw httpError(404, 'Template tidak ditemukan.');
  const data = sanitizeTemplate(req);
  db.prepare('UPDATE templates SET name = ?, body = ?, category = ? WHERE id = ?').run(
    data.name,
    data.body,
    data.category,
    template.id,
  );
  const updated = db.prepare('SELECT * FROM templates WHERE id = ?').get(template.id);
  res.json({ ok: true, data: { template: updated } });
});

router.delete('/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM templates WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (!result.changes) throw httpError(404, 'Template tidak ditemukan.');
  res.json({ ok: true, data: { message: 'Template dihapus.' } });
});

export default router;