/**
 * Deteksi perintah "sync RL" di grup billing lalu minta dashboard melakukan
 * sinkronisasi pembayaran dengan RLRadius. Dashboard yang menyusun laporan dan
 * mengirimkannya ke grup, sehingga kredensial RLRadius tetap di server web.
 */
import { nowIso } from './utils.js';

const GROUP_JID =
  process.env.RLSYNC_GROUP_JID || process.env.RECAP_GROUP_JID || '120363427216996986@g.us';
const DASHBOARD_URL = (process.env.DASHBOARD_URL || 'https://trisatel.tristan.center').replace(/\/+$/, '');
const SYNC_KEY = process.env.DASHBOARD_SYNC_KEY || '';
const COMMAND_RE = /\b(sync|sinkron)\s*rl\b/i;

const seen = new Map(); // wa_message_id -> waktu (ms)
let running = false;
let lastRun = 0;

function pruneSeen(now) {
  if (seen.size < 500) return;
  for (const [id, ts] of seen) {
    if (now - ts > 3600_000) seen.delete(id);
  }
}

/**
 * Dipanggil untuk setiap pesan masuk. Hanya bereaksi pada teks berisi
 * "sync RL" di grup billing; pesan ganda (beberapa perangkat) dan perintah
 * beruntun diabaikan.
 */
export function maybeRunSyncCommand({ deviceId, remoteJid, text, messageId } = {}) {
  if (!text || typeof text !== 'string') return;
  if (remoteJid !== GROUP_JID) return;
  // Hanya pesan pendek (perintah). Laporan bot yang panjang tidak boleh
  // memicu sinkronisasi ulang.
  const trimmed = text.trim();
  if (trimmed.length > 60) return;
  if (!COMMAND_RE.test(trimmed)) return;

  const now = Date.now();
  if (messageId) {
    if (seen.has(messageId)) return;
    seen.set(messageId, now);
    pruneSeen(now);
  }
  if (running) return;
  if (now - lastRun < 60_000) return;

  running = true;
  lastRun = now;
  console.log(`[tristan] Perintah "sync RL" terdeteksi pada ${nowIso()} (perangkat ${deviceId})`);
  runSyncReport({ deviceId })
    .catch((error) => console.error('[tristan] Sinkron RLRadius gagal:', error.message))
    .finally(() => {
      running = false;
    });
}

/**
 * Panggil endpoint dashboard. Diekspor agar bisa diuji manual.
 */
export async function runSyncReport({ deviceId } = {}) {
  if (!SYNC_KEY) {
    throw new Error('DASHBOARD_SYNC_KEY belum diisi di .env gateway');
  }
  const testTo = String(process.env.RLSYNC_TEST_TO || '').trim();
  const url =
    `${DASHBOARD_URL}/sync.php?source=whatsapp` +
    (testTo ? `&to=${encodeURIComponent(testTo)}` : '');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'X-Sync-Key': SYNC_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ device_id: deviceId || null }),
    signal: AbortSignal.timeout(240_000),
  });

  const raw = await res.text();
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // biarkan null; log teks mentah di bawah
  }
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `HTTP ${res.status}: ${raw.slice(0, 200)}`);
  }
  const d = json.data || {};
  console.log(
    `[tristan] Sinkron selesai: siklus ${d.cycle}, dicatat ${d.applied || 0} ` +
      `(Rp ${Number(d.applied_total || 0).toLocaleString('id-ID')}), ` +
      `tunggakan ${d.unpaid || 0}, laporan ${d.sent ? 'terkirim' : 'gagal dikirim'}`,
  );
  return d;
}
