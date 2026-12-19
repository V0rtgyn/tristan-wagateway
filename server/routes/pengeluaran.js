import fs from 'node:fs';
import express from 'express';
import { db } from '../db.js';
import { deviceTokenAuth } from '../auth.js';
import { assert, httpError, nowIso } from '../utils.js';
import { recordExpense, hasExpenseIntent } from '../expenses.js';
import {
  absoluteMediaPath,
  extractExpenseRows,
  fileHash,
  parseRowsJson,
  visionEnabled,
} from '../expense_table.js';

const router = express.Router();

/** Cari file media yang benar-benar ada (media bisa tersimpan di perangkat lain). */
function existingMediaPath(row) {
  const direct = absoluteMediaPath(row.media_url);
  if (direct && fs.existsSync(direct)) return direct;
  if (!row.wa_message_id) return direct;
  const siblings = db
    .prepare('SELECT media_url FROM messages WHERE wa_message_id = ? AND media_url IS NOT NULL')
    .all(row.wa_message_id);
  for (const sib of siblings) {
    const abs = absoluteMediaPath(sib.media_url);
    if (abs && fs.existsSync(abs)) return abs;
  }
  return direct;
}

/** Baca kolom ocr_rows (JSON) dari database menjadi array baris tervalidasi. */
function parseStoredRows(raw) {
  if (!raw) return null;
  try {
    return parseRowsJson(raw);
  } catch {
    return null;
  }
}

/**
 * Tabel pengeluaran (nota/bukti) yang dibaca dari gambar grup WhatsApp.
 * Baris dibuat otomatis saat OCR menemukan kata kunci "pengeluaran" pada
 * caption/teks gambar (atau chat teks pengirim yang sama di sekitarnya).
 * Endpoint ini dipakai dashboard TRISATEL dengan token perangkat.
 */

const MONTH_RE = /^\d{4}-\d{2}$/;

router.get('/', deviceTokenAuth, (req, res) => {
  const month = String(req.query.month || '').trim();
  const limit = Math.min(2000, Math.max(1, Number(req.query.limit) || 1000));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  assert(!month || MONTH_RE.test(month), 400, 'Format bulan harus YYYY-MM.', {
    month: 'Contoh: 2026-12.',
  });

  const params = [req.device.user_id];
  let where = 'WHERE user_id = ?';
  if (month) {
    where += ' AND bulan = ?';
    params.push(month);
  }

  const items = db
    .prepare(`
      SELECT * FROM pengeluaran ${where}
      ORDER BY tanggal DESC, id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM pengeluaran ${where}`)
    .get(...params).count;

  const summary = db
    .prepare(`
      SELECT bulan, COUNT(*) AS jumlah, COALESCE(SUM(nominal), 0) AS total
      FROM pengeluaran
      WHERE user_id = ?
      GROUP BY bulan
      ORDER BY bulan DESC
    `)
    .all(req.device.user_id);

  res.json({ ok: true, data: { items, total, summary, limit, offset } });
});

/**
 * Pindai ulang pesan gambar lama, lalu masukkan yang memuat kata kunci
 * "pengeluaran" (atau berada di grup pengeluaran) ke tabel. Untuk foto tabel,
 * baris kredit dibaca ulang dengan model visi bila tersedia.
 * Idempoten lewat message_id unik; `replace=1` mengganti baris lama.
 */
router.post('/backfill', deviceTokenAuth, async (req, res) => {
  const replace = ['1', 'true', 'yes'].includes(String(req.query.replace || '').toLowerCase());
  const forceReocr = ['1', 'true', 'yes'].includes(String(req.query.reocr || '').toLowerCase());
  const reset = ['1', 'true', 'yes'].includes(String(req.query.reset || '').toLowerCase());
  // Batasi jumlah OCR visi per permintaan agar tidak melewati batas waktu proxy.
  let visionBudget = Math.min(12, Math.max(1, Number(req.query.limit) || 6));
  const rows = db
    .prepare(`
      SELECT m.id, m.device_id, m.body, m.ocr_text, m.ocr_amount, m.ocr_rows, m.media_url,
             m.sender_jid, m.to_jid, m.wa_message_id, m.created_at
      FROM messages m
      JOIN devices d ON d.id = m.device_id
      WHERE d.user_id = ? AND m.type = 'image' AND m.direction IN ('in', 'self')
      ORDER BY (m.media_url IS NULL), m.created_at ASC
    `)
    .all(req.device.user_id);

  // Rebuild penuh: buang baris lama (semua baris pengeluaran berasal dari OCR).
  if (reset) {
    db.prepare('DELETE FROM pengeluaran WHERE user_id = ?').run(req.device.user_id);
  } else if (replace) {
    db.prepare('DELETE FROM pengeluaran WHERE user_id = ? AND wa_id IS NULL').run(req.device.user_id);
  }

  let inserted = 0;
  let reocrCount = 0;
  const seenWa = new Set();
  for (const row of rows) {
    // Satu media bisa diterima beberapa perangkat; cukup diproses sekali.
    const wa = row.wa_message_id || '';
    if (wa && seenWa.has(wa)) continue;
    if (wa) seenWa.add(wa);
    const absMedia = existingMediaPath(row);
    const mediaHash = absMedia ? fileHash(absMedia) : null;
    let tableRows = forceReocr ? null : parseStoredRows(row.ocr_rows);
    const intent = hasExpenseIntent({
      deviceId: row.device_id,
      senderJid: row.sender_jid,
      createdAt: row.created_at,
      caption: row.body,
      ocrText: row.ocr_text,
      toJid: row.to_jid,
    });
    if (!tableRows && !intent) continue;
    if (!tableRows && intent && visionEnabled() && visionBudget > 0) {
      if (absMedia) {
        visionBudget -= 1;
        tableRows = await extractExpenseRows(absMedia);
        if (tableRows && tableRows.length) {
          db.prepare('UPDATE messages SET ocr_rows = ? WHERE wa_message_id = ? AND device_id = ?')
            .run(JSON.stringify(tableRows), row.wa_message_id || '', row.device_id);
          reocrCount += 1;
        }
      }
    }
    if (replace) {
      db.prepare(`DELETE FROM pengeluaran WHERE user_id = ?
        AND (message_id = ? OR message_id LIKE ? OR (? <> '' AND (wa_id = ? OR wa_id LIKE ?)))`)
        .run(req.device.user_id, row.id, `${row.id}#%`, wa, wa, `${wa}#%`);
    }
    inserted += recordExpense({
      deviceId: row.device_id,
      userId: req.device.user_id,
      messageId: row.id,
      createdAt: row.created_at,
      caption: row.body,
      ocrText: row.ocr_text,
      nominal: Number(row.ocr_amount) || 0,
      mediaUrl: row.media_url,
      senderJid: row.sender_jid,
      toJid: row.to_jid,
      waId: row.wa_message_id || null,
      mediaKey: mediaHash,
      rows: tableRows || undefined,
    });
  }

  const total = db
    .prepare('SELECT COUNT(*) AS count FROM pengeluaran WHERE user_id = ?')
    .get(req.device.user_id).count;

  res.json({ ok: true, data: { scanned: rows.length, reocr: reocrCount, inserted, total } });
});

router.patch('/:id', deviceTokenAuth, (req, res) => {
  const current = db
    .prepare('SELECT * FROM pengeluaran WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.device.user_id);
  if (!current) throw httpError(404, 'Pengeluaran tidak ditemukan.');

  const nominal = Number(req.body?.nominal ?? current.nominal);
  assert(Number.isFinite(nominal) && nominal >= 0 && nominal <= 50_000_000, 400, 'Nominal tidak valid.', {
    nominal: 'Isi angka 0 – 50.000.000.',
  });
  const keterangan = String(req.body?.keterangan ?? current.keterangan ?? '').trim().slice(0, 1000);
  const tanggal = String(req.body?.tanggal || current.tanggal);

  db.prepare('UPDATE pengeluaran SET nominal = ?, keterangan = ?, tanggal = ?, bulan = substr(?, 1, 7) WHERE id = ?')
    .run(Math.round(nominal), keterangan, tanggal, tanggal, current.id);

  const item = db.prepare('SELECT * FROM pengeluaran WHERE id = ?').get(current.id);
  res.json({ ok: true, data: { item } });
});

router.delete('/:id', deviceTokenAuth, (req, res) => {
  const info = db
    .prepare('DELETE FROM pengeluaran WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.device.user_id);
  if (!info.changes) throw httpError(404, 'Pengeluaran tidak ditemukan.');
  res.json({ ok: true, data: { deleted: true } });
});

export default router;
