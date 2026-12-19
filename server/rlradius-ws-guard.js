/**
 * Penjaga koneksi WebSocket /ws vendor RLRADIUS (Fase 3.3):
 *  - batas ukuran payload dan laju pesan per koneksi,
 *  - cakupan perangkat opsional lewat RLRADIUS_WS_DEVICE_IDS.
 *
 * Modul murni (tanpa DB/jaringan) agar mudah diuji.
 */

export const WS_MAX_PAYLOAD = 64 * 1024; // 64 KB per pesan
export const WS_RATE_MAX = 30; // pesan maksimum per jendela
export const WS_RATE_WINDOW_MS = 10_000;

/** Parse daftar device id (dipisah koma) dari env; array kosong = tanpa batas (perilaku lama). */
export function parseAllowedDevices(value) {
  return String(value || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Apakah perangkat diizinkan untuk aksi panel? Bila allowlist kosong, izinkan. */
export function isDeviceAllowed(deviceId, allowlist) {
  if (!Array.isArray(allowlist) || allowlist.length === 0) return true;
  return Boolean(deviceId) && allowlist.includes(String(deviceId));
}

/**
 * Pembatas laju pesan per koneksi (token bucket sederhana).
 * Mengembalikan false bila laju melebihi batas.
 */
export function createConnectionRateLimiter({
  max = WS_RATE_MAX,
  windowMs = WS_RATE_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  let windowStart = now();
  let count = 0;
  return {
    allow() {
      const t = now();
      if (t - windowStart >= windowMs) {
        windowStart = t;
        count = 0;
      }
      count += 1;
      return count <= max;
    },
  };
}
