/**
 * Klien TristanPay untuk pembayaran online.
 *
 * Transaksi dibuat lewat Merchant API TristanPay:
 *   POST /api/v1/payments   header X-Api-Key: tp_live_…
 * Status selalu dibaca ulang lewat GET /api/v1/payments/:id.
 * Webhook ditandatangani HMAC-SHA256 atas body mentah:
 *   X-TristanPay-Signature = hex(HMAC-SHA256(raw body, webhook secret))
 */
import crypto from 'node:crypto';
import { exposeError, httpError, nowIso } from './utils.js';

const BASE_URL = String(process.env.TRISTANPAY_BASE_URL || 'https://pay.tristan.center').replace(/\/+$/, '');
const API_KEY = String(process.env.TRISTANPAY_API_KEY || '').trim();
const WEBHOOK_SECRET = String(process.env.TRISTANPAY_WEBHOOK_SECRET || '').trim();
const REQUEST_TIMEOUT_MS = 20_000;

export function tristanpayConfigured() {
  return Boolean(API_KEY);
}

export function tristanpayWebhookConfigured() {
  return Boolean(WEBHOOK_SECRET);
}

async function request(path, { method = 'GET', body } = {}) {
  if (!API_KEY) {
    throw exposeError(httpError(503, 'Pembayaran online TristanPay belum dikonfigurasi.'));
  }
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'X-Api-Key': API_KEY,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error?.name === 'TimeoutError' ? 'waktu permintaan habis' : 'tidak dapat terhubung';
    throw exposeError(httpError(502, `TristanPay ${reason}. Coba beberapa saat lagi.`));
  }

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const detail = payload?.error?.message || payload?.message;
    if (response.status === 401 || response.status === 403) {
      throw exposeError(httpError(response.status, 'Kredensial TristanPay ditolak. Periksa konfigurasi API key.'));
    }
    throw exposeError(httpError(502, detail ? `TristanPay menolak permintaan: ${detail}` : `TristanPay membalas HTTP ${response.status}.`));
  }
  if (!payload) {
    throw exposeError(httpError(502, 'TristanPay mengembalikan respons yang tidak valid.'));
  }
  return payload;
}

export const BUSINESS_CODE = 'WAGATEWAY';

export function createPayment(body = {}) {
  // Default defensif: seluruh jalur pembuatan payment Wagateway wajib
  // mengirim business_code WAGATEWAY (aditif). Pemanggil boleh menimpa.
  const payload = { business_code: BUSINESS_CODE, ...body };
  if (!payload.business_code) payload.business_code = BUSINESS_CODE;
  return request('/api/v1/payments', { method: 'POST', body: payload });
}

export function getPayment(orderId) {
  return request(`/api/v1/payments/${encodeURIComponent(orderId)}`);
}

/** Status internal Transaksi → status pembayaran lokal. */
export function mapTristanpayStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'paid') return 'success';
  if (value === 'pending' || value === 'initializing') return 'pending';
  if (value === 'expired') return 'expired';
  if (value === 'refunded' || value === 'refund') return 'refunded';
  return 'failed';
}

export function tristanpayFromQuery(result) {
  const data = result?.data || result || {};
  const mapped = mapTristanpayStatus(data.status);
  return {
    provider: 'tristanpay',
    providerStatus: data.status,
    status: mapped === 'success' ? 'success' : mapped === 'pending' ? 'pending' : 'failed',
    transactionStatus: mapped,
    transactionId: data.id || null,
    merchantOrderId: data.order_id || null,
    fee: data.fee ?? null,
    netAmount: data.net_amount ?? null,
    paidAmount: mapped === 'success' ? data.amount : null,
    paidAt: data.paid_at ? new Date(data.paid_at).toISOString() : nowIso(),
    qrisContent: data.qris_content || null,
    paymentLink: data.payment_link || null,
    raw: data,
  };
}

export function tristanpayFromWebhook(payload) {
  return tristanpayFromQuery({ data: payload?.data || payload });
}

export function computeWebhookSignature(rawBody, secret = WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(String(rawBody || ''), 'utf8').digest('hex');
}

export function verifyWebhookSignature(rawBody, signature, secret = WEBHOOK_SECRET, timestamp = '') {
  if (!secret) return false;
  const given = String(signature || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(given)) return false;
  // Header timestamp wajib dan masih dalam jendela ±5 menit.
  const ts = String(timestamp || '').trim();
  if (!/^\d+$/.test(ts)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(ts).update(String(rawBody || ''), 'utf8').digest('hex');
  const a = Buffer.from(given, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Verifikasi format internal baru `X-Tristan-Signature: t=<unix>,v1=<hex>`
 * (shared-contracts/webhook-signature.md). v1 = HMAC(secret, "<t>." + raw).
 */
export function verifyTristanSignatureV1(rawBody, header, secret = WEBHOOK_SECRET, nowSec = Math.floor(Date.now() / 1000)) {
  if (!secret) return false;
  if (!header) return false;
  let t = '';
  let v1 = '';
  for (const part of String(header).split(',')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === 't') t = value;
    else if (key === 'v1') v1 = value;
  }
  if (!/^\d+$/.test(t) || !/^[a-f0-9]{64}$/i.test(v1)) return false;
  const tsNum = Number(t);
  if (tsNum > nowSec + 60 || Math.abs(nowSec - tsNum) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(t).update('.').update(String(rawBody || ''), 'utf8').digest('hex');
  const a = Buffer.from(v1.toLowerCase(), 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export { BASE_URL as TRISTANPAY_BASE_URL };