/**
 * Penjaga jalur kunci internal `/api/internal/send-message` (K29, temuan audit P2-1):
 *   1. Pembatas laju per lini bisnis (default 300 permintaan/menit, env
 *      `INTERNAL_SEND_RATE_PER_MIN`) memakai tabel `rate_limits` yang sudah ada.
 *   2. Dedupe replay `X-Tristan-Delivery` (retensi 7 hari lewat `webhook_events`) bila
 *      header dikirim — permintaan kembar dijawab 200 `{duplicate:true}` tanpa kirim ulang.
 *
 * Aditif: permintaan tanpa `X-Tristan-Delivery` tetap diproses (kompatibel dengan
 * pemanggil lama). Jalur legacy token perangkat tidak disentuh.
 */
import crypto from 'node:crypto';
import { claimWebhookEvent, hitRateLimit } from './db.js';
import { httpError } from './utils.js';

const DELIVERY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function rateMax(env = process.env) {
  const n = Number(env.INTERNAL_SEND_RATE_PER_MIN);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 300;
}

export function internalDeliveryGuard(req, res, next) {
  const sender = req.internalSender;
  if (!sender) return next();
  const business = String(sender.businessCode || 'GENERAL').toUpperCase();

  const rl = hitRateLimit(`internal-send:${business}`, rateMax(), 60_000);
  if (!rl.allowed) {
    res.set('Retry-After', String(rl.retryAfter));
    throw httpError(429, `Batas pengiriman internal ${business} tercapai, coba lagi dalam ${rl.retryAfter} detik.`);
  }

  const delivery = String(req.get('x-tristan-delivery') || '').trim();
  if (!delivery) return next();
  if (!DELIVERY_RE.test(delivery)) throw httpError(400, 'X-Tristan-Delivery tidak valid.');

  const payloadHash = crypto.createHash('sha256').update(String(req.rawBody ?? '')).digest('hex');
  const first = claimWebhookEvent(`internal:${business}:${delivery}`, 'internal-send-message', payloadHash);
  if (!first) {
    return res.status(200).json({
      status: true,
      ok: true,
      duplicate: true,
      skipped_duplicates: 1,
      business_code: business,
    });
  }
  return next();
}
