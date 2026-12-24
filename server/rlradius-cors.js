/**
 * CORS vendor RLRADIUS untuk `/send-message` (B-29/W-02).
 *
 * Kebijakan fail-closed: hanya origin yang tercantum eksplisit di
 * `RLRADIUS_CORS_ORIGIN` (daftar dipisah koma) yang diizinkan. Nilai kosong
 * atau `*` tidak pernah menghasilkan `Access-Control-Allow-Origin: *`;
 * permintaan non-browser tanpa header Origin tetap dilayani (CORS hanya
 * pembatasan browser, bukan autentikasi).
 */
let warnedWildcard = false;

/** Daftar origin yang diizinkan (format origin tanpa path/trailing slash). */
export function rlRadiusAllowedOrigins(value = process.env.RLRADIUS_CORS_ORIGIN) {
  const raw = String(value || '').trim();
  if (!raw) return [];
  const origins = [];
  for (const part of raw.split(',')) {
    const entry = part.trim();
    if (!entry) continue;
    if (entry === '*') {
      if (!warnedWildcard) {
        warnedWildcard = true;
        console.warn('[rlradius-cors] RLRADIUS_CORS_ORIGIN berisi "*" diabaikan; gunakan daftar origin eksplisit.');
      }
      continue;
    }
    try {
      const parsed = new URL(entry);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      origins.push(parsed.origin);
    } catch {
      // entri tidak valid diabaikan (fail-closed)
    }
  }
  return [...new Set(origins)];
}

/**
 * Pasang header CORS untuk respons RLRADIUS. Origin yang tidak diizinkan
 * tidak mendapat `Access-Control-Allow-Origin` (tidak ada wildcard).
 * Mengembalikan origin yang cocok atau `null`.
 */
export function applyRlRadiusCors(req, res, allowed = rlRadiusAllowedOrigins()) {
  const origin = String(req?.headers?.origin || '').trim();
  res.setHeader('Vary', 'Origin');
  res.removeHeader('Access-Control-Allow-Origin');
  if (!origin || !allowed.includes(origin)) return null;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Rl-Trace, X-Rl-Token');
  return origin;
}

/** Middleware CORS RLRADIUS (termasuk preflight OPTIONS fail-closed). */
export function rlRadiusCors(req, res, next) {
  const matched = applyRlRadiusCors(req, res);
  if (req.method === 'OPTIONS') {
    if (req.headers.origin && !matched) {
      return res.status(403).json({ ok: false, error: 'Origin tidak diizinkan.' });
    }
    return res.sendStatus(204);
  }
  return next();
}

/** Handler preflight `/send-message` (dengan/tanpa trailing slash). */
export function rlRadiusPreflight(req, res) {
  return rlRadiusCors(req, res, () => {});
}
