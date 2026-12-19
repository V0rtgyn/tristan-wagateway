/**
 * Verifikasi tanda tangan vendor RLRADIUS (Ed25519) — Batch K (Fase 2.2 prioritas 5).
 *
 * Protokol vendor (waonpremise):
 *   payload   : `${x-rl-trace}\n${body mentah}`
 *   signature : header `x-rl-token` (hex 128 karakter = 64 byte Ed25519)
 *   timestamp : header `x-rl-trace` (detik epoch, toleransi ±300 detik)
 *
 * Modul ini murni (tanpa DB/jaringan) agar mudah diuji.
 */
import crypto from 'node:crypto';

// Kunci publik panel RLRADIUS (sama dengan yang dipakai waonpremise).
export const DEFAULT_RL_PUBLIC_KEY =
  'MCowBQYDK2VwAyEAaOtlva5WuUheVhb9/cJVjZvF3YYNEFM8jcP0Fzl8f8c=';

export const RL_SKEW_SECONDS = 300;
const TOKEN_RE = /^[0-9a-fA-F]{128}$/;
const TRACE_RE = /^\d+$/;

/** Muat kunci publik Ed25519 (base64 DER/SPKI). */
export function loadRlPublicKey(base64 = process.env.RLRADIUS_PUBLIC_KEY || DEFAULT_RL_PUBLIC_KEY) {
  const raw = String(base64 || '').trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
    throw new Error('RLRADIUS_PUBLIC_KEY bukan base64 yang valid (DER/SPKI Ed25519).');
  }
  const key = crypto.createPublicKey({ key: Buffer.from(raw, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error(`RLRADIUS_PUBLIC_KEY harus Ed25519, bukan ${key.asymmetricKeyType || 'tidak dikenal'}.`);
  }
  return key;
}

/**
 * Verifikasi murni. `key` adalah KeyObject publik Ed25519.
 * Mengembalikan true hanya bila trace valid, dalam jendela waktu, dan tanda tangan cocok.
 */
export function verifyRlPayload({
  trace,
  token,
  rawBody = '',
  key,
  nowSec = Math.floor(Date.now() / 1000),
  skewSeconds = RL_SKEW_SECONDS,
}) {
  const traceStr = String(trace || '').trim();
  const tokenStr = String(token || '').trim();
  if (!TRACE_RE.test(traceStr) || !TOKEN_RE.test(tokenStr)) return false;
  const timestamp = Number(traceStr);
  if (!Number.isFinite(timestamp)) return false;
  if (Math.abs(nowSec - timestamp) > skewSeconds) return false;
  try {
    return crypto.verify(
      null,
      Buffer.from(`${traceStr}\n${rawBody ?? ''}`, 'utf8'),
      key,
      Buffer.from(tokenStr, 'hex'),
    );
  } catch {
    return false;
  }
}

/**
 * Penjaga replay sederhana in-memory berbasis digest tanda tangan.
 * Tanda tangan yang sama tidak boleh dipakai dua kali selama masih valid
 * (TTL = toleransi waktu + 60 dtk). Klaim dilepas bila respons ≥ 400 agar
 * vendor dapat mencoba ulang setelah galat validasi.
 */
export class ReplayGuard {
  constructor({ ttlMs = (RL_SKEW_SECONDS + 60) * 1000, max = 5000, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
    this.seen = new Map();
  }

  prune() {
    const now = this.now();
    for (const [k, v] of this.seen) {
      if (v.expiresAt <= now) this.seen.delete(k);
    }
  }

  /**
   * Klaim token; mengembalikan false bila token sudah tercatat (replay) atau
   * kapasitas penuh (fail-closed — entri valid tidak dieviki agar replay tetap tertutup).
   */
  claim(token, res) {
    const key = String(token || '').toLowerCase();
    if (!key) return false;
    this.prune();
    if (this.seen.has(key)) return false;
    if (this.seen.size >= this.max) return false;
    this.seen.set(key, { expiresAt: this.now() + this.ttlMs });
    if (res && typeof res.on === 'function') {
      res.on('finish', () => {
        if (Number(res.statusCode) >= 400) this.seen.delete(key);
      });
      // Klien memutus koneksi sebelum respons selesai: lepaskan agar retry sah tidak tertolak.
      res.on('close', () => {
        if (!res.writableEnded) this.seen.delete(key);
      });
    }
    return true;
  }
}
