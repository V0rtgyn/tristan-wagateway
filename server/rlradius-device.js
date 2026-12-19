/**
 * Resolver perangkat RLRADIUS: memetakan nomor pengirim dari panel ke baris
 * `devices` (dipisah dari bridge WebSocket agar dapat diuji dan dipakai ulang).
 */
import { db } from './db.js';
import { normalizePhone } from './utils.js';

// Akun/perangkat default untuk integrasi "Alinea Network". Dipakai bila nomor
// `sender` dari panel belum cocok dengan nomor perangkat yang sudah terhubung.
const ALINEA_EMAIL = process.env.RLRADIUS_USER_EMAIL || 'alinea@alineanetwork.id';

/**
 * Cari perangkat untuk nomor pengirim dari panel. Urutan:
 *  1. nomor perangkat yang sudah terhubung (paling akurat),
 *  2. RLRADIUS_DEVICE_ID bila disetel,
 *  3. satu-satunya perangkat milik akun Alinea Network.
 */
export function resolveRlDevice(sender) {
  const phone = normalizePhone(sender);
  const devices = db.prepare('SELECT * FROM devices').all();

  if (phone) {
    const byPhone = devices.find((device) => normalizePhone(device.phone) === phone);
    if (byPhone) return byPhone;
  }

  if (process.env.RLRADIUS_DEVICE_ID) {
    const forced = devices.find((device) => device.id === process.env.RLRADIUS_DEVICE_ID);
    if (forced) return forced;
  }

  const owned = db
    .prepare(
      `SELECT d.* FROM devices d JOIN users u ON u.id = d.user_id
       WHERE u.email = ? COLLATE NOCASE`,
    )
    .all(ALINEA_EMAIL);
  if (owned.length === 1) return owned[0];

  return null;
}
