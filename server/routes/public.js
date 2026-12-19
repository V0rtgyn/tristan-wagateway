import express from 'express';
import { db } from '../db.js';
import { deviceTokenAuth } from '../auth.js';
import { getState } from '../devices.js';
import { idempotencyGuard } from '../idempotency.js';
import { logSignature, requireInternalSignature } from '../internal-signature.js';
import { pacingStatus } from '../pacing.js';
import { processDue, scheduleMessages } from '../messaging.js';
import { resolveRecipients } from '../recipients.js';
import {
  assert,
  clampInt,
  httpError,
  parseDate,
} from '../utils.js';
import { assertSafeUrl } from '../ssrf.js';

const router = express.Router();
const MESSAGE_TYPES = ['text', 'image', 'video', 'audio', 'document'];

router.post('/', deviceTokenAuth, logSignature, requireInternalSignature, idempotencyGuard, async (req, res) => {
  const countryCode =
    String(req.body?.countryCode || req.body?.country_code || '62').replace(/\D/g, '').slice(0, 4) ||
    '62';
  const input = req.body?.recipients ?? req.body?.targets ?? req.body?.target;
  const recipients = resolveRecipients(req.device.user_id, input, countryCode);
  assert(recipients.length > 0, 400, 'Parameter target wajib diisi dengan nomor yang valid.');
  assert(recipients.length <= 500, 400, 'Maksimal 500 tujuan per permintaan.');

  const type = MESSAGE_TYPES.includes(req.body?.type) ? req.body.type : 'text';
  const message = String(req.body?.message || '').trim();
  const mediaUrl = String(req.body?.url || req.body?.media_url || '').trim() || null;
  const fileUrl = String(req.body?.file || '').trim() || null;
  const resolvedMedia = mediaUrl || fileUrl;

  if (type === 'text') {
    assert(message.length > 0, 400, 'Parameter message wajib diisi.');
  } else {
    assert(resolvedMedia, 400, 'Parameter url wajib diisi untuk mengirim media.');
    if (!/^data:/i.test(resolvedMedia)) {
      await assertSafeUrl(resolvedMedia).catch((error) => {
        throw httpError(400, `Parameter url tidak diizinkan: ${error.message}`);
      });
    }
  }

  const scheduleDate = req.body?.schedule ? parseDate(req.body.schedule) : new Date();
  assert(scheduleDate, 400, 'Format parameter schedule tidak valid.');
  const startAt = scheduleDate.getTime() < Date.now() ? new Date() : scheduleDate;
  const immediate = startAt.getTime() <= Date.now() + 2500;

  // Rotasi perangkat: bila `rotate` aktif, tersebar ke seluruh perangkat
  // terhubung milik pengirim agar volume tinggi tidak menumpuk di satu nomor.
  const rotate = req.body?.rotate === true || String(req.body?.rotate) === 'true' || String(req.body?.rotate) === '1';
  let devicePool = [req.device.id];
  if (rotate) {
    const connected = db
      .prepare("SELECT id FROM devices WHERE user_id = ? AND status = 'connected'")
      .all(req.device.user_id)
      .map((row) => row.id);
    if (connected.length) devicePool = connected;
  }

  if (immediate && !devicePool.some((id) => getState(id).status === 'connected')) {
    assert(
      false,
      400,
      'Perangkat belum terhubung ke WhatsApp. Hubungkan perangkat terlebih dahulu atau gunakan parameter schedule.',
    );
  }

  const delaySeconds = clampInt(
    req.body?.delay,
    0,
    3600,
    recipients.length > 1 ? 3 : 0,
  );

  // Variabel transaksi (order_id, total_amount, dst) untuk placeholder pesan.
  let vars = null;
  if (req.body?.vars && typeof req.body.vars === 'object' && !Array.isArray(req.body.vars)) {
    vars = {};
    for (const [key, value] of Object.entries(req.body.vars).slice(0, 30)) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) continue;
      vars[key] = String(value ?? '').slice(0, 500);
    }
  } else if (typeof req.body?.vars === 'string' && req.body.vars.trim()) {
    try {
      vars = JSON.parse(req.body.vars);
    } catch {
      vars = null;
    }
  }

  const rows = scheduleMessages({
    userId: req.device.user_id,
    deviceId: rotate ? devicePool : req.device.id,
    recipients,
    body: message,
    type,
    mediaUrl: resolvedMedia,
    startAt,
    delaySeconds,
    vars,
  });

  setTimeout(() => {
    processDue().catch(() => {});
  }, 120);

  const skippedDuplicates = rows.skipped || 0;
  let summary;
  if (rows.length === 0 && skippedDuplicates > 0) {
    summary = 'Pesan identik baru saja diantrekan; duplikat dilewati.';
  } else if (rows.length > 1) {
    summary = `${rows.length} pesan berhasil masuk antrean pengiriman.`;
  } else {
    summary = 'Pesan berhasil masuk antrean pengiriman.';
  }

  res.json({
    status: true,
    ok: true,
    message: summary,
    count: rows.length,
    skipped_duplicates: skippedDuplicates,
    schedule: rows[0]?.scheduled_at || null,
    data: rows.map((row) => ({
      id: row.id,
      target: row.to_jid,
      scheduled_at: row.scheduled_at,
    })),
  });
});

/**
 * Kotak masuk per perangkat — pesan yang masuk (termasuk dari grup) dalam
 * urutan terbaru. Dipakai integrasi eksternal (mis. dashboard rekap) dengan
 * token perangkat, tanpa login dashboard.
 *
 * Query:
 *  - limit  : 1..500 (default 100)
 *  - page   : >= 1
 *  - q      : cari teks pesan / nama pengirim / JID
 *  - jid    : filter JID sumber persis (mis. 1203xxx@g.us)
 *  - group  : "1" = hanya pesan grup (@g.us)
 */
export function deviceInboxHandler(req, res) {
  const page = clampInt(req.query.page, 1, 100000, 1);
  const limit = clampInt(req.query.limit, 1, 500, 100);
  const offset = (page - 1) * limit;
  const search = String(req.query.q || '').trim();
  const jid = String(req.query.jid || '').trim();
  const onlyGroups = String(req.query.group || '') === '1' || String(req.query.group || '').toLowerCase() === 'true';
  // self=1 menyertakan pesan dari nomor perangkat sendiri (arah 'self'),
  // mis. gambar nota + teks "pengeluaran" yang dikirim admin ke grup. WhatsApp
  // hanya mengirim echo fromMe ke sebagian perangkat tertaut, jadi pesan self
  // dari perangkat lain dengan nomor yang sama ikut disertakan.
  const includeSelf = ['1', 'true', 'yes', 'on'].includes(
    String(req.query.self || '').toLowerCase(),
  );

  const where = [];
  const params = [];
  if (includeSelf) {
    const phone = String(req.device.phone || '').trim();
    const siblings = phone
      ? db
          .prepare('SELECT id FROM devices WHERE user_id = ? AND phone = ?')
          .all(req.device.user_id, phone)
          .map((row) => row.id)
      : [];
    if (!siblings.includes(req.device.id)) siblings.push(req.device.id);
    const placeholders = siblings.map(() => '?').join(',');
    where.push(
      `((m.direction = 'in' AND m.device_id = ?) OR (m.direction = 'self' AND m.device_id IN (${placeholders})))`,
    );
    params.push(req.device.id, ...siblings);
  } else {
    where.push("m.direction = 'in'", 'm.device_id = ?');
    params.push(req.device.id);
  }

  if (jid) {
    where.push('m.to_jid = ?');
    params.push(jid);
  }
  if (onlyGroups) where.push("m.to_jid LIKE '%@g.us'");
  if (search) {
    const like = `%${search}%`;
    where.push('(m.body LIKE ? OR m.to_jid LIKE ? OR m.to_name LIKE ?)');
    params.push(like, like, like);
  }

  const whereSql = where.join(' AND ');
  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM messages m WHERE ${whereSql}`)
    .get(...params).count;
  const items = db
    .prepare(`
      SELECT m.id, m.device_id, m.to_jid AS from_jid, m.to_name AS from_name,
             m.direction, m.body, m.type, m.media_url, m.ocr_text, m.ocr_amount, m.ocr_rows, m.sender_jid,
             m.wa_message_id, m.created_at
      FROM messages m
      WHERE ${whereSql}
      ORDER BY m.created_at DESC, m.rowid DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  // Sertakan pencocokan pelanggan berdasarkan nama dari teks pesan,
  // agar dashboard dapat menampilkan paket & harga pelanggan untuk
  // konfirmasi nominal pembayaran (terutama pembayaran tunai/cash).
  const userId = req.device.user_id;
  const pelangganList = db.prepare('SELECT * FROM pelanggan WHERE user_id = ?').all(userId);

  function cleanNameForMatch(text) {
    let s = String(text || '').toLowerCase();
    s = s.replace(/\b(cash|tunai|lunas|sudah|done|ok|oke|ya|min|admin)\b/gi, ' ');
    s = s.replace(/rp\.?\s*\d[\d.,]*/gi, ' ');
    s = s.replace(/\d[\d.,]*\s*(rb|ribu|k|jt|juta)?/gi, ' ');
    s = s.replace(/[^\p{L}\s'.-]/gu, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  function matchPelangganByName(nameText) {
    if (!pelangganList.length || !nameText) return null;
    const name = cleanNameForMatch(nameText);
    if (!name) return null;
    // 1. Exact match (case-insensitive)
    for (const p of pelangganList) {
      if (String(p.nama_lengkap || '').toLowerCase() === name) return p;
    }
    // 2. Contains match
    for (const p of pelangganList) {
      const pname = String(p.nama_lengkap || '').toLowerCase().trim();
      if (pname && (name.includes(pname) || pname.includes(name))) return p;
    }
    return null;
  }

  const itemsWithPelanggan = items.map((item) => {
    const body = String(item.body || '');
    const pel = matchPelangganByName(body);
    const amt = Number(item.ocr_amount || 0);
    return {
      ...item,
      pelanggan: pel ? {
        id: pel.id,
        nama_lengkap: pel.nama_lengkap,
        nomor_whatsapp: pel.nomor_whatsapp,
        paket: pel.paket,
        harga: pel.harga,
        alamat: pel.alamat,
        status: pel.status,
        selisih: amt - pel.harga,
        cocok: amt === pel.harga && amt > 0,
      } : null,
    };
  });

  res.json({
    status: true,
    ok: true,
    data: {
      items: itemsWithPelanggan,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      device: {
        id: req.device.id,
        name: req.device.name,
        phone: req.device.phone,
        status: getState(req.device.id).status,
      },
    },
  });
}

export function deviceInfoHandler(req, res) {
  const state = getState(req.device.id);
  res.json({
    status: true,
    ok: true,
    data: {
      id: req.device.id,
      name: req.device.name,
      phone: req.device.phone,
      connected: state.status === 'connected',
      status: state.status,
      pacing: pacingStatus(req.device.id),
    },
  });
}

export default router;