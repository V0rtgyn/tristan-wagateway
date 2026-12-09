import express from 'express';
import { db } from '../db.js';
import {
  assert,
  displayPhone,
  httpError,
  normalizePhone,
  nowIso,
  parseContactCsv,
  uid,
} from '../utils.js';

const router = express.Router();

router.get('/', (req, res) => {
  const search = String(req.query.q || '').trim();
  const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 500));
  const items = search
    ? db
        .prepare(`
          SELECT * FROM contacts
          WHERE user_id = ? AND (name LIKE ? OR phone LIKE ?)
          ORDER BY name COLLATE NOCASE ASC LIMIT ?
        `)
        .all(req.user.id, `%${search}%`, `%${search}%`, limit)
    : db
        .prepare('SELECT * FROM contacts WHERE user_id = ? ORDER BY name COLLATE NOCASE ASC LIMIT ?')
        .all(req.user.id, limit);
  const total = db.prepare('SELECT COUNT(*) AS count FROM contacts WHERE user_id = ?').get(req.user.id).count;
  res.json({ ok: true, data: { items, total } });
});

router.post('/', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = normalizePhone(req.body?.phone);
  const tags = String(req.body?.tags || '').trim().slice(0, 200) || null;
  const email = String(req.body?.email || '').trim().slice(0, 160) || null;
  const city = String(req.body?.city || '').trim().slice(0, 120) || null;
  assert(name.length >= 2, 400, 'Nama kontak minimal 2 karakter.', { name: 'Minimal 2 karakter.' });
  assert(phone, 400, 'Nomor WhatsApp tidak valid.', { phone: 'Gunakan nomor yang valid, contoh 08123456789.' });

  const existing = db
    .prepare('SELECT id FROM contacts WHERE user_id = ? AND phone = ?')
    .get(req.user.id, phone);
  if (existing) throw httpError(409, 'Kontak dengan nomor ini sudah ada.', { phone: 'Nomor sudah terdaftar.' });

  const id = uid('con');
  db.prepare(
    'INSERT INTO contacts (id, user_id, name, phone, email, city, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, req.user.id, name, phone, email, city, tags, nowIso());
  const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: { contact } });
});

router.patch('/:id', (req, res) => {
  const contact = db
    .prepare('SELECT * FROM contacts WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!contact) throw httpError(404, 'Kontak tidak ditemukan.');

  const name = String(req.body?.name ?? contact.name).trim();
  const phone = normalizePhone(req.body?.phone ?? contact.phone);
  const tags =
    req.body?.tags === undefined
      ? contact.tags
      : String(req.body.tags || '').trim().slice(0, 200) || null;
  const email =
    req.body?.email === undefined
      ? contact.email
      : String(req.body.email || '').trim().slice(0, 160) || null;
  const city =
    req.body?.city === undefined
      ? contact.city
      : String(req.body.city || '').trim().slice(0, 120) || null;

  assert(name.length >= 2, 400, 'Nama kontak minimal 2 karakter.');
  assert(phone, 400, 'Nomor WhatsApp tidak valid.');

  const duplicate = db
    .prepare('SELECT id FROM contacts WHERE user_id = ? AND phone = ? AND id <> ?')
    .get(req.user.id, phone, contact.id);
  if (duplicate) throw httpError(409, 'Nomor sudah dipakai kontak lain.', { phone: 'Nomor sudah terdaftar.' });

  db.prepare('UPDATE contacts SET name = ?, phone = ?, email = ?, city = ?, tags = ? WHERE id = ?').run(
    name,
    phone,
    email,
    city,
    tags,
    contact.id,
  );
  const updated = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contact.id);
  res.json({ ok: true, data: { contact: updated } });
});

router.delete('/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM contacts WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (!result.changes) throw httpError(404, 'Kontak tidak ditemukan.');
  res.json({ ok: true, data: { message: 'Kontak dihapus.' } });
});

router.post('/import', (req, res) => {
  let contacts = [];
  if (typeof req.body?.csv === 'string' && req.body.csv.trim()) {
    contacts = parseContactCsv(req.body.csv);
  } else if (Array.isArray(req.body?.contacts)) {
    const seen = new Set();
    for (const item of req.body.contacts.slice(0, 5000)) {
      const phone = normalizePhone(item?.phone);
      if (!phone || seen.has(phone)) continue;
      seen.add(phone);
      contacts.push({
        name: String(item?.name || displayPhone(phone)).trim(),
        phone,
        email: String(item?.email || '').trim().slice(0, 160) || null,
        city: String(item?.city || '').trim().slice(0, 120) || null,
      });
    }
  }
  assert(contacts.length > 0, 400, 'Tidak ada kontak valid yang ditemukan dalam data impor.');

  const insert = db.prepare(
    'INSERT OR IGNORE INTO contacts (id, user_id, name, phone, email, city, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)',
  );
  let imported = 0;
  const createdAt = nowIso();
  db.transaction(() => {
    for (const contact of contacts) {
      const result = insert.run(
        uid('con'),
        req.user.id,
        contact.name,
        contact.phone,
        contact.email || null,
        contact.city || null,
        createdAt,
      );
      imported += result.changes;
    }
  })();

  res.status(201).json({
    ok: true,
    data: {
      imported,
      skipped: contacts.length - imported,
      total: contacts.length,
    },
  });
});

export default router;