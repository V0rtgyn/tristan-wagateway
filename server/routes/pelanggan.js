import express from 'express';
import { db } from '../db.js';
import { deviceTokenAuth } from '../auth.js';
import { assert, displayPhone, httpError, normalizePhone, nowIso, uid } from '../utils.js';

const router = express.Router();

/**
 * Daftar pelanggan berlangganan WiFi TRISATEL.
 * Digunakan untuk mencocokkan pembayaran masuk (teks atau gambar OCR)
 * dengan data pelanggan, sehingga konfirmasi nominal paket dapat divalidasi
 * otomatis (terutama pembayaran tunai/cash yang tanpa bukti transfer).
 *
 * Autentikasi: token perangkat (Authorization: <token>), sama seperti
 * endpoint /api/v1/inbox yang dipakai dashboard.
 */
router.get('/', deviceTokenAuth, (req, res) => {
  const search = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 500));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  let where = 'WHERE user_id = ?';
  const params = [req.device.user_id];

  if (search) {
    where += ` AND (nama_lengkap LIKE ? OR nomor_whatsapp LIKE ? OR paket LIKE ? OR alamat LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (status) {
    where += ' AND status = ?';
    params.push(status);
  }

  const items = db
    .prepare(`
      SELECT * FROM pelanggan ${where}
      ORDER BY nama_lengkap COLLATE NOCASE ASC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  const total = db.prepare(`SELECT COUNT(*) AS count FROM pelanggan ${where}`).get(...params).count;

  res.json({ ok: true, data: { items, total, limit, offset } });
});

router.post('/', deviceTokenAuth, (req, res) => {
  const nama_lengkap = String(req.body?.nama_lengkap || '').trim();
  const nomor_whatsapp = normalizePhone(req.body?.nomor_whatsapp);
  const paket = String(req.body?.paket || '').trim();
  const harga = Number(req.body?.harga || 0);
  const alamat = String(req.body?.alamat || '').trim().slice(0, 500) || null;
  const status = String(req.body?.status || 'aktif').trim();

  assert(nama_lengkap.length >= 2, 400, 'Nama lengkap minimal 2 karakter.', {
    nama_lengkap: 'Minimal 2 karakter.',
  });
  assert(nomor_whatsapp, 400, 'Nomor WhatsApp tidak valid.', {
    nomor_whatsapp: 'Gunakan nomor yang valid, contoh 08123456789.',
  });
  // Paket & harga boleh kosong: data dapat diisi otomatis dari RLRadius.
  assert(Number.isFinite(harga) && harga >= 0, 400, 'Harga paket tidak valid.', {
    harga: 'Tidak boleh negatif.',
  });
  assert(['aktif', 'nonaktif'].includes(status), 400, 'Status harus aktif atau nonaktif.', {
    status: 'Nilai: aktif atau nonaktif.',
  });

  const existing = db
    .prepare('SELECT id FROM pelanggan WHERE user_id = ? AND nomor_whatsapp = ?')
    .get(req.device.user_id, nomor_whatsapp);
  if (existing) throw httpError(409, 'Pelanggan dengan nomor ini sudah ada.', {
    nomor_whatsapp: 'Nomor sudah terdaftar.',
  });

  const id = uid('pel');
  const createdAt = nowIso();
  db.prepare(
    'INSERT INTO pelanggan (id, user_id, nama_lengkap, nomor_whatsapp, paket, harga, alamat, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, req.device.user_id, nama_lengkap, nomor_whatsapp, paket, harga, alamat, status, createdAt, createdAt);

  const pelanggan = db.prepare('SELECT * FROM pelanggan WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: { pelanggan } });
});

router.patch('/:id', deviceTokenAuth, (req, res) => {
  const pelanggan = db
    .prepare('SELECT * FROM pelanggan WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.device.user_id);
  if (!pelanggan) throw httpError(404, 'Pelanggan tidak ditemukan.');

  const nama_lengkap = String(req.body?.nama_lengkap ?? pelanggan.nama_lengkap).trim();
  const nomor_whatsapp = normalizePhone(req.body?.nomor_whatsapp ?? pelanggan.nomor_whatsapp);
  const paket = String(req.body?.paket ?? pelanggan.paket).trim();
  const harga = req.body?.harga === undefined ? pelanggan.harga : Number(req.body.harga || 0);
  const alamat =
    req.body?.alamat === undefined
      ? pelanggan.alamat
      : String(req.body.alamat || '').trim().slice(0, 500) || null;
  const status = String(req.body?.status ?? pelanggan.status).trim();

  assert(nama_lengkap.length >= 2, 400, 'Nama lengkap minimal 2 karakter.');
  assert(nomor_whatsapp, 400, 'Nomor WhatsApp tidak valid.');
  assert(Number.isFinite(harga) && harga >= 0, 400, 'Harga paket tidak valid.');

  const duplicate = db
    .prepare('SELECT id FROM pelanggan WHERE user_id = ? AND nomor_whatsapp = ? AND id <> ?')
    .get(req.device.user_id, nomor_whatsapp, pelanggan.id);
  if (duplicate) throw httpError(409, 'Nomor sudah dipakai pelanggan lain.', {
    nomor_whatsapp: 'Nomor sudah terdaftar.',
  });

  db.prepare(
    'UPDATE pelanggan SET nama_lengkap = ?, nomor_whatsapp = ?, paket = ?, harga = ?, alamat = ?, status = ?, updated_at = ? WHERE id = ?',
  ).run(nama_lengkap, nomor_whatsapp, paket, harga, alamat, status, nowIso(), pelanggan.id);

  const updated = db.prepare('SELECT * FROM pelanggan WHERE id = ?').get(pelanggan.id);
  res.json({ ok: true, data: { pelanggan: updated } });
});

router.delete('/:id', deviceTokenAuth, (req, res) => {
  const result = db
    .prepare('DELETE FROM pelanggan WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.device.user_id);
  if (!result.changes) throw httpError(404, 'Pelanggan tidak ditemukan.');
  res.json({ ok: true, data: { message: 'Pelanggan dihapus.' } });
});

/**
 * Cari pelanggan berdasarkan nomor WhatsApp (digunakan untuk pencocokan
 * pembayaran masuk dari grup WhatsApp).
 */
router.get('/cari/:nomor', deviceTokenAuth, (req, res) => {
  const nomor = normalizePhone(req.params.nomor);
  if (!nomor) throw httpError(400, 'Nomor WhatsApp tidak valid.');

  const p = db
    .prepare('SELECT * FROM pelanggan WHERE user_id = ? AND nomor_whatsapp = ?')
    .get(req.device.user_id, nomor);

  if (!p) {
    return res.json({ ok: true, data: { ditemukan: false, pelanggan: null } });
  }

  res.json({ ok: true, data: { ditemukan: true, pelanggan: p } });
});

/**
 * Impor pelanggan dari CSV atau JSON array.
 * Kolom: nama_lengkap, nomor_whatsapp, paket, harga, alamat, status
 */
router.post('/import', deviceTokenAuth, (req, res) => {
  let pelanggans = [];

  if (typeof req.body?.csv === 'string' && req.body.csv.trim()) {
    const lines = req.body.csv.trim().split(/\r?\n/);
    const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map((v) => v.trim());
      const row = {};
      header.forEach((h, idx) => {
        row[h] = values[idx] || '';
      });
      pelanggans.push({
        nama_lengkap: String(row.nama_lengkap || row.nama || '').trim(),
        nomor_whatsapp: normalizePhone(row.nomor_whatsapp || row.phone || row.nomor || ''),
        paket: String(row.paket || '').trim(),
        harga: Number(row.harga || row.tarif || 0) || 0,
        alamat: String(row.alamat || '').trim().slice(0, 500) || null,
        status: String(row.status || 'aktif').trim() || 'aktif',
      });
    }
  } else if (Array.isArray(req.body?.pelanggans)) {
    for (const item of req.body.pelanggans.slice(0, 5000)) {
      const nomor = normalizePhone(item?.nomor_whatsapp || item?.phone || '');
      if (!nomor) continue;
      pelanggans.push({
        nama_lengkap: String(item?.nama_lengkap || item?.nama || displayPhone(nomor)).trim(),
        nomor_whatsapp: nomor,
        paket: String(item?.paket || '').trim(),
        harga: Number(item?.harga || item?.tarif || 0) || 0,
        alamat: String(item?.alamat || '').trim().slice(0, 500) || null,
        status: String(item?.status || 'aktif').trim() || 'aktif',
      });
    }
  }

  assert(pelanggans.length > 0, 400, 'Tidak ada pelanggan valid yang ditemukan dalam data impor.');

  const insert = db.prepare(
    'INSERT OR IGNORE INTO pelanggan (id, user_id, nama_lengkap, nomor_whatsapp, paket, harga, alamat, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  let imported = 0;
  const createdAt = nowIso();
  db.transaction(() => {
    for (const p of pelanggans) {
      const result = insert.run(
        uid('pel'),
        req.device.user_id,
        p.nama_lengkap,
        p.nomor_whatsapp,
        p.paket,
        p.harga,
        p.alamat,
        p.status,
        createdAt,
        createdAt,
      );
      imported += result.changes;
    }
  })();

  res.status(201).json({
    ok: true,
    data: {
      imported,
      skipped: pelanggans.length - imported,
      total: pelanggans.length,
    },
  });
});

export default router;
