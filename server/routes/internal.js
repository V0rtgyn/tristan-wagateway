/**
 * Endpoint internal antar-lini bisnis:
 *   POST /api/internal/send-message
 *
 * Header: `X-Tristan-Internal-Key` (jalur internal) atau `Authorization`
 * dengan token perangkat (jalur legacy). Bila `X-Tristan-Signature` dikirim,
 * tanda tangan v1 wajib valid (lihat `internal-signature.js`).
 *
 * Body:
 * {
 *   "business_code": "HOSTING",
 *   "target": "62812...",              // atau "recipients": [...]
 *   "template": "PAYMENT_PAID",        // opsional; lihat internal-templates.js
 *   "message": "teks bebas",           // dipakai bila template kosong
 *   "vars": { "invoice_no": "...", "amount": 150000 },
 *   "device_id": "dev_...",            // opsional
 *   "delay": 3                        // detik antar penerima (0..3600)
 * }
 */
import express from 'express';
import { deviceTokenAuth } from '../auth.js';
import { idempotencyGuard } from '../idempotency.js';
import { internalDeliveryGuard } from '../internal-delivery.js';
import { logSignature, requireInternalSignature, requireSendSignature } from '../internal-signature.js';
import { internalKeyAuth, resolveInternalDevice } from '../internal-key.js';
import { processDue, scheduleMessages } from '../messaging.js';
import { resolveRecipients } from '../recipients.js';
import { renderTemplate, templateNames } from '../internal-templates.js';
import { assert, clampInt, httpError } from '../utils.js';

const router = express.Router();

// Token perangkat opsional: bila tidak ada Authorization, jalur kunci internal.
function deviceTokenAuthOptional(req, res, next) {
  const header = String(req.get('authorization') || '').trim();
  if (!header) return next();
  return deviceTokenAuth(req, res, next);
}

// WG-B29-01: cabang token perangkat pada rute internal harus tunduk pada
// kebijakan strict /send yang sama; jalur X-Tristan-Internal-Key tetap
// memakai requireInternalSignature (HMAC v1 selalu wajib).
function requireRouteSignature(req, res, next) {
  if (req.internalSender) return requireInternalSignature(req, res, next);
  return requireSendSignature(req, res, next);
}

router.post(
  '/send-message',
  deviceTokenAuthOptional,
  internalKeyAuth,
  logSignature,
  requireRouteSignature,
  internalDeliveryGuard,
  idempotencyGuard,
  (req, res) => {
    const sender = req.internalSender;
    const userId = sender?.userId || req.device?.user_id;
    assert(userId, 401, 'Autentikasi internal diperlukan.');

    const businessCode = sender?.businessCode
      || String(req.body?.business_code || '').trim().toUpperCase()
      || 'GENERAL';
    const device = sender
      ? resolveInternalDevice(userId, String(req.body?.device_id || '').trim() || null)
      : req.device;

    const countryCode = String(req.body?.country_code || '62').replace(/\D/g, '').slice(0, 4) || '62';
    const input = req.body?.recipients ?? req.body?.target ?? req.body?.targets;
    const recipients = resolveRecipients(userId, input, countryCode);
    assert(recipients.length > 0, 400, 'target/recipients wajib berisi nomor yang valid.');
    assert(recipients.length <= 500, 400, 'Maksimal 500 tujuan per permintaan.');

    const template = String(req.body?.template || '').trim();
    const vars = req.body?.vars && typeof req.body.vars === 'object' && !Array.isArray(req.body.vars)
      ? req.body.vars
      : {};
    let message = String(req.body?.message || '').trim();
    if (template) {
      message = renderTemplate(template, { ...vars, business_code: businessCode }) || '';
      if (!message) {
        throw httpError(400, `Template tidak dikenal. Pilihan: ${templateNames().join(', ')}`);
      }
    }
    assert(message.length > 0, 400, 'message atau template wajib diisi.');

    const delaySeconds = clampInt(req.body?.delay, 0, 3600, recipients.length > 1 ? 3 : 0);
    const rows = scheduleMessages({
      userId,
      deviceId: device.id,
      recipients,
      body: message,
      type: 'text',
      startAt: new Date(),
      delaySeconds,
      vars,
    });

    setTimeout(() => { processDue().catch(() => {}); }, 120);

    res.json({
      status: true,
      ok: true,
      business_code: businessCode,
      device_id: device.id,
      template: template || null,
      count: rows.length,
      skipped_duplicates: rows.skipped || 0,
      data: rows.map((row) => ({ id: row.id, target: row.to_jid, scheduled_at: row.scheduled_at })),
    });
  },
);

export default router;
