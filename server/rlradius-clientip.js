/**
 * IP klien untuk log/blokir RLRADIUS. Header X-Forwarded-For hanya dipercaya
 * bila RLRADIUS_TRUST_PROXY=1 (proxy tepercaya); yang dipakai elemen paling
 * kanan (alamat yang ditambahkan proxy kita), bukan yang dikirim klien.
 */
export function clientIp(req) {
  if (String(process.env.RLRADIUS_TRUST_PROXY || '') === '1') {
    const forwarded = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    if (forwarded.length) return forwarded[forwarded.length - 1].replace(/^::ffff:/, '');
  }
  return String(req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}
