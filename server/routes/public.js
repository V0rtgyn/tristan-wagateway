import express from 'express';
import { deviceTokenAuth } from '../auth.js';
import { getState } from '../devices.js';
import { processDue, scheduleMessages } from '../messaging.js';
import { resolveRecipients } from '../recipients.js';
import {
  assert,
  clampInt,
  isValidHttpUrl,
  parseDate,
} from '../utils.js';

const router = express.Router();
const MESSAGE_TYPES = ['text', 'image', 'video', 'audio', 'document'];

router.post('/', deviceTokenAuth, async (req, res) => {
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
      assert(isValidHttpUrl(resolvedMedia), 400, 'Parameter url harus berupa URL http(s) yang valid.');
    }
  }

  const scheduleDate = req.body?.schedule ? parseDate(req.body.schedule) : new Date();
  assert(scheduleDate, 400, 'Format parameter schedule tidak valid.');
  const startAt = scheduleDate.getTime() < Date.now() ? new Date() : scheduleDate;
  const immediate = startAt.getTime() <= Date.now() + 2500;

  if (immediate && getState(req.device.id).status !== 'connected') {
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

  const rows = scheduleMessages({
    userId: req.device.user_id,
    deviceId: req.device.id,
    recipients,
    body: message,
    type,
    mediaUrl: resolvedMedia,
    startAt,
    delaySeconds,
  });

  setTimeout(() => {
    processDue().catch(() => {});
  }, 120);

  res.json({
    status: true,
    ok: true,
    message:
      rows.length > 1
        ? `${rows.length} pesan berhasil masuk antrean pengiriman.`
        : 'Pesan berhasil masuk antrean pengiriman.',
    count: rows.length,
    schedule: rows[0]?.scheduled_at || null,
    data: rows.map((row) => ({
      id: row.id,
      target: row.to_jid,
      scheduled_at: row.scheduled_at,
    })),
  });
});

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
    },
  });
}

export default router;