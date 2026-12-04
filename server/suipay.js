import crypto from 'node:crypto';
import { exposeError, httpError } from './utils.js';

const BASE_URL = (process.env.SUIPAY_BASE_URL || 'https://api.suipay.space/api/merchant').replace(/\/+$/, '');
const API_KEY = String(process.env.SUIPAY_API_KEY || '').trim();
const WEBHOOK_SECRET = String(process.env.SUIPAY_WEBHOOK_SECRET || '').trim();
const REQUEST_TIMEOUT_MS = 20_000;

export function suipayConfigured() {
  return Boolean(API_KEY);
}

export function suipayWebhookConfigured() {
  return Boolean(WEBHOOK_SECRET);
}

function providerError(message) {
  return exposeError(httpError(502, message));
}

async function request(path, { method = 'GET', body } = {}) {
  if (!API_KEY) {
    throw exposeError(
      httpError(503, 'Pembayaran online belum dikonfigurasi. Hubungi admin platform.'),
    );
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
    throw providerError(`SUIPAY ${reason}. Coba beberapa saat lagi.`);
  }

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail = payload?.status_message || payload?.message || payload?.error;
    if (response.status === 401 || response.status === 403) {
      throw providerError('Kredensial SUIPAY ditolak. Periksa konfigurasi API key platform.');
    }
    throw providerError(detail ? `SUIPAY menolak permintaan: ${detail}` : `SUIPAY membalas HTTP ${response.status}.`);
  }

  if (!payload) {
    throw providerError('SUIPAY mengembalikan respons yang tidak valid.');
  }

  const statusCode = Number(payload.status_code ?? 200);
  if (!Number.isFinite(statusCode) || statusCode >= 300) {
    throw providerError(
      payload.status_message || payload.message || `SUIPAY mengembalikan status ${payload.status_code || 'tidak dikenal'}.`,
    );
  }

  return payload;
}

export function createPayin(body) {
  return request('/payin', { method: 'POST', body });
}

export function queryOrder(orderId, type = 'payin') {
  return request('/query-order', { method: 'POST', body: { order_id: orderId, type } });
}

export function getBalance() {
  return request('/balance');
}

/**
 * SUIPAY menandatangani webhook dengan SHA-256 dari:
 *   key1=value1&key2=value2&...&key=<webhook_secret>
 *
 * Seluruh field kecuali `sign` ikut dihitung, nilai kosong dibuang, dan key
 * diurutkan ascending secara Unicode. Signature yang dikirim berupa hex.
 */
export function computeWebhookSignature(payload, secret = WEBHOOK_SECRET) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const line = Object.keys(source)
    .filter((key) => key !== 'sign')
    .filter((key) => {
      const value = source[key];
      return value !== null && value !== undefined && value !== '';
    })
    .sort()
    .map((key) => `${key}=${source[key]}`)
    .join('&');
  return crypto.createHash('sha256').update(`${line}&key=${secret}`).digest('hex');
}

export function verifyWebhookSignature(payload, secret = WEBHOOK_SECRET) {
  if (!secret) return false;
  const provided = String(payload?.sign || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const expected = computeWebhookSignature(payload, secret);
  return crypto.timingSafeEqual(Buffer.from(provided, 'hex'), Buffer.from(expected, 'hex'));
}

export { BASE_URL as SUIPAY_BASE_URL };