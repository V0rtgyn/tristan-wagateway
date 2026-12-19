import { db } from './db.js';
import { nowIso, uid } from './utils.js';

/**
 * Pengeluaran dari grup WhatsApp.
 *
 * Gambar (nota/bukti pengeluaran) yang caption atau hasil OCR-nya memuat
 * kata kunci "pengeluaran" dicatat ke tabel `pengeluaran`. Nominal diambil
 * dari hasil OCR gambar; bila OCR tidak menemukan nominal, baris tetap
 * disimpan dengan nominal 0 agar bisa dilengkapi manual dari dashboard.
 *
 * Selain caption/teks OCR, pesan teks dari pengirim yang sama dalam ±5 menit
 * juga dianggap konteks, sehingga pola "kirim gambar lalu tulis pengeluaran"
 * tetap terdeteksi.
 */

export const EXPENSE_KEYWORD = 'pengeluaran';

/** Bulan WIB (YYYY-MM) dari timestamp ISO UTC. */
export function wibMonth(iso) {
  const t = Date.parse(String(iso || ''));
  const base = Number.isFinite(t) ? t : Date.now();
  return new Date(base + 7 * 3600 * 1000).toISOString().slice(0, 7);
}

export function hasExpenseKeyword(text) {
  return new RegExp(EXPENSE_KEYWORD, 'i').test(String(text || ''));
}

/**
 * Grup khusus foto pengeluaran. Foto di grup ini dianggap pengeluaran meski
 * caption-nya tidak memuat kata kunci. Daftar JID diambil dari env
 * EXPENSE_GROUP_JIDS (dipisah koma).
 */
export function expenseGroupJids() {
  return String(process.env.EXPENSE_GROUP_JIDS || '')
    .split(',')
    .map((jid) => jid.trim())
    .filter(Boolean);
}

export function isExpenseGroup(jid) {
  const target = String(jid || '').trim();
  if (!target) return false;
  return expenseGroupJids().includes(target);
}

/** Apakah pesan ini bermaksud mencatat pengeluaran? */
export function hasExpenseIntent({
  deviceId,
  senderJid,
  createdAt,
  caption,
  ocrText,
  toJid,
} = {}) {
  if (isExpenseGroup(toJid)) return true;
  if (hasExpenseKeyword(caption) || hasExpenseKeyword(ocrText)) return true;
  return Boolean(findExpenseContext(deviceId, senderJid, createdAt));
}

/** Cari pesan teks "pengeluaran" dari pengirim sama di sekitar waktu gambar. */
export function findExpenseContext(deviceId, senderJid, createdAt) {
  if (!deviceId || !createdAt) return null;
  return (
    db
      .prepare(`
        SELECT body FROM messages
        WHERE device_id = ?
          AND direction = 'in'
          AND type = 'text'
          AND sender_jid IS ?
          AND abs(strftime('%s', created_at) - strftime('%s', ?)) <= 300
          AND lower(body) LIKE '%pengeluaran%'
        ORDER BY abs(strftime('%s', created_at) - strftime('%s', ?)) ASC
        LIMIT 1
      `)
      .get(deviceId, senderJid || null, createdAt, createdAt) || null
  );
}

/**
 * Simpan pengeluaran bila memenuhi kata kunci.
 *
 * `rows` berisi baris tabel hasil pembacaan foto: satu foto bisa memuat
 * banyak pengeluaran. Baris pertama memakai message_id asli (kompatibel dengan
 * data lama), baris berikutnya memakai sufiks `#2`, `#3`, dst.
 * Mengembalikan jumlah baris yang benar-benar dimasukkan.
 */
export function recordExpense({
  deviceId,
  userId,
  messageId,
  createdAt,
  caption,
  ocrText,
  nominal,
  mediaUrl,
  senderJid,
  toJid,
  waId,
  mediaKey,
  rows,
}) {
  if (!userId || !messageId) return 0;

  const captionText = String(caption || '').trim();
  const ocr = String(ocrText || '').trim();
  const intent = hasExpenseIntent({
    deviceId,
    senderJid,
    createdAt,
    caption: captionText,
    ocrText: ocr,
    toJid,
  });
  if (!intent) return 0;

  // Keterangan: caption asli bila informatif, lalu teks OCR, lalu pesan konteks.
  const placeholder = /^\[(gambar|image)\]$/i.test(captionText);
  const fallbackKeterangan = (
    (!placeholder && captionText) ||
    ocr ||
    String(findExpenseContext(deviceId, senderJid, createdAt)?.body || '')
  ).slice(0, 1000);

  const fallbackValue = Number.isFinite(Number(nominal))
    ? Math.max(0, Math.round(Number(nominal)))
    : 0;

  const list = Array.isArray(rows)
    ? rows
    : [{ keterangan: '', nominal: fallbackValue }];

  const insert = db.prepare(`
    INSERT OR IGNORE INTO pengeluaran (
      id, user_id, device_id, message_id, tanggal, bulan, keterangan,
      nominal, sumber, media_url, ocr_text, wa_id, media_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let inserted = 0;
  list.forEach((row, index) => {
    const rawValue = Number(row?.nominal);
    const value = Number.isFinite(rawValue) && rawValue > 0
      ? Math.min(50_000_000, Math.round(rawValue))
      : list.length > 1 ? 0 : fallbackValue;
    if (list.length > 1 && value <= 0) return;
    const keterangan = String(row?.keterangan || '').trim().slice(0, 1000) || fallbackKeterangan;
    const waKey = waId
      ? index === 0 ? String(waId) : `${waId}#${index + 1}`
      : null;
    const mediaKeyRow = mediaKey
      ? index === 0 ? String(mediaKey) : `${mediaKey}#${index + 1}`
      : null;
    const info = insert.run(
      uid('exp'),
      userId,
      deviceId || null,
      index === 0 ? messageId : `${messageId}#${index + 1}`,
      createdAt || nowIso(),
      wibMonth(createdAt),
      keterangan,
      value,
      list.length > 1 ? 'ocr-tabel' : 'ocr',
      mediaUrl || null,
      ocr || null,
      waKey,
      mediaKeyRow,
      nowIso(),
    );
    if (info.changes > 0) inserted += 1;
  });
  return inserted;
}
