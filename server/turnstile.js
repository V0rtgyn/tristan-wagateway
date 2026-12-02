import { httpError } from './utils.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function isTurnstileEnabled() {
  return Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
}

export function publicTurnstileConfig() {
  return {
    enabled: isTurnstileEnabled(),
    site_key: isTurnstileEnabled() ? process.env.TURNSTILE_SITE_KEY : '',
  };
}

export async function verifyTurnstile(token, remoteip) {
  if (!isTurnstileEnabled()) return { ok: true, skipped: true };

  const value = String(token || '').trim();
  if (!value || value.length > 2048) {
    return { ok: false, reason: 'missing', error_codes: ['missing-input-response'] };
  }

  const body = new URLSearchParams();
  body.set('secret', process.env.TURNSTILE_SECRET_KEY);
  body.set('response', value);
  if (remoteip) body.set('remoteip', remoteip);

  let response;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      response = await fetch(VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { ok: false, reason: 'unavailable', error_codes: ['verification-unavailable'] };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    return { ok: false, reason: 'unavailable', error_codes: ['invalid-verification-response'] };
  }

  if (!response.ok) {
    return {
      ok: false,
      reason: 'unavailable',
      error_codes: data?.['error-codes'] || ['verification-http-error'],
    };
  }

  return {
    ok: Boolean(data.success),
    reason: data.success ? null : 'invalid',
    error_codes: data['error-codes'] || [],
    hostname: data.hostname,
    action: data.action,
  };
}

export async function requireTurnstile(req) {
  if (!isTurnstileEnabled()) return;

  const token = req.body?.turnstile_token ?? req.body?.['cf-turnstile-response'];
  const remoteip = req.headers['cf-connecting-ip'] || req.ip;
  const result = await verifyTurnstile(token, remoteip);

  if (result.ok) return;

  if (result.reason === 'unavailable') {
    throw httpError(
      503,
      'Layanan verifikasi keamanan sedang tidak tersedia. Coba lagi sebentar lagi.',
    );
  }

  throw httpError(
    400,
    'Verifikasi keamanan gagal atau kedaluwarsa. Silakan selesaikan ulang verifikasi.',
    { turnstile: 'Verifikasi keamanan gagal atau kedaluwarsa.' },
  );
}