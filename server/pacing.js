/**
 * Pengatur ritme pengiriman per perangkat.
 *
 * WhatsApp meninjau nomor dengan pola mesin: kirim beruntun dengan jeda tetap,
 * lonjakan mendadak, isi identik ke banyak orang, dan aktivitas di jam sepi.
 * Modul ini menjaga agar pengiriman volume tinggi tetap berbentuk lalu-lintas
 * percakapan manusiawi, bukan siaran mesin — tanpa menggagalkan pesan:
 *
 * - jeda acak (bukan tetap) antar pesan per perangkat
 * - pemanasan (warm-up) setelah lama menganggur: jeda ganda di awal sesi
 * - jeda panjang singkat (cooldown) setelah sejumlah pesan beruntun
 * - kuota bergulir per jam & per hari; lebih dari itu pesan ditunda, bukan gagal
 * - jeda minimal antar pesan ke penerima yang sama
 * - mundur eksponensial saat WhatsApp membalas batas laju (429/flood)
 * - jam tenang untuk kampanye siaran (default 22:00–06:00) diperlambat
 * - pencegah duplikat: isi identik ke penerima yang sama dalam jendela waktu dilewati
 *
 * Semua ambang dapat ditim lewat env WA_PACE_* (lihat pacingConfig).
 */

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export const pacingConfig = {
  minGapMs: Math.max(250, num(process.env.WA_PACE_MIN_MS, 1800)),
  maxGapMs: Math.max(500, num(process.env.WA_PACE_MAX_MS, 5500)),
  warmupCount: int(process.env.WA_PACE_WARMUP_COUNT, 25),
  warmupMultiplier: Math.max(1, num(process.env.WA_PACE_WARMUP_MULT, 2)),
  burstSize: Math.max(1, int(process.env.WA_PACE_BURST_SIZE, 30)),
  burstCooldownMs: Math.max(1000, num(process.env.WA_PACE_BURST_COOLDOWN_MS, 35000)),
  hourlyLimit: Math.max(1, int(process.env.WA_PACE_HOURLY_LIMIT, 500)),
  dailyLimit: Math.max(1, int(process.env.WA_PACE_DAILY_LIMIT, 5000)),
  recipientGapMs: Math.max(1000, num(process.env.WA_PACE_RECIPIENT_GAP_MS, 90000)),
  backoffBaseMs: Math.max(5000, num(process.env.WA_PACE_BACKOFF_BASE_MS, 30000)),
  backoffMaxMs: Math.max(60000, num(process.env.WA_PACE_BACKOFF_MAX_MS, 1800000)),
  backoffMaxStrikes: int(process.env.WA_PACE_BACKOFF_MAX_STRIKES, 6),
  dedupeWindowMs: Math.max(0, num(process.env.WA_PACE_DEDUPE_WINDOW_MS, 600000)),
  quietStart: Math.min(23, Math.max(0, int(process.env.WA_PACE_QUIET_START, 22))),
  quietEnd: Math.min(24, Math.max(0, int(process.env.WA_PACE_QUIET_END, 6))),
  quietMultiplier: Math.max(1, num(process.env.WA_PACE_QUIET_MULT, 2.5)),
  idleResetMs: 30 * 60_000,
  maxDeferMs: 3600_000,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Perangkat -> { lastAt, burst, warm, pauseUntil, strikes }
const devState = new Map();
// `${deviceId}` -> [timestamps] (terurut naik)
const hourly = new Map();
const daily = new Map();
// `${deviceId}:${jid}` -> ts terakhir kirim
const recipientAt = new Map();
// `${deviceId}:${jid}:${hash}` -> ts (pemesanan duplikat saat diantrekan)
const recent = new Map();
// Antrean kunci per perangkat agar acquireSlot berjalan berurutan.
const chains = new Map();

function stateOf(deviceId) {
  let s = devState.get(deviceId);
  if (!s) {
    s = { lastAt: 0, burst: 0, warm: 0, pauseUntil: 0, strikes: 0 };
    devState.set(deviceId, s);
  }
  return s;
}

function pruneList(list, windowMs) {
  const cut = Date.now() - windowMs;
  while (list.length && list[0] < cut) list.shift();
  return list;
}

function isQuietHours() {
  const h = new Date().getHours();
  const { quietStart, quietEnd } = pacingConfig;
  return quietStart === quietEnd
    ? false
    : quietStart < quietEnd
      ? h >= quietStart && h < quietEnd
      : h >= quietStart || h < quietEnd;
}

function dedupeKey(deviceId, jid, body) {
  return `${deviceId}:${jid}:${body.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 500)}`;
}

function errorText(error) {
  const parts = [
    String(error?.message || ''),
    String(error?.output?.payload?.message || ''),
    String(error?.data?.message || ''),
    typeof error === 'string' ? error : '',
    error?.statusCode ? String(error.statusCode) : '',
  ];
  return parts.join(' ').toLowerCase();
}

const RATE_HINTS = [
  'rate-overlimit',
  'rate limit',
  'ratelimit',
  'too many',
  'flood',
  '429',
  'resource-limit',
  'overlimit',
  'not-acceptable',
  'precondition required',
];

export function isRateLimitError(error) {
  const text = errorText(error);
  const code = error?.output?.statusCode || error?.data?.statusCode || 0;
  return code === 429 || RATE_HINTS.some((hint) => text.includes(hint));
}

const TRANSIENT_HINTS = [
  'connection closed',
  'connection terminated',
  'timed out',
  'timeout',
  'socket hang up',
  'econn',
  'network',
  'stream errored',
  'restart required',
  'unavailable',
  'disconnected',
];

export function isTransientError(error) {
  if (isRateLimitError(error)) return true;
  return TRANSIENT_HINTS.some((hint) => errorText(error).includes(hint));
}

/**
 * Hitung dan tunggu jeda sebelum pesan boleh dikirim. Mengembalikan { ok }
 * bila slot terpakai, atau { deferMs, reason } bila pesan perlu ditunda
 * (kuota/batas laju/jeda penerima) — pemanggil menangguhkan dengan menjadwal
 * ulang, bukan menandai gagal.
 */
export async function acquireSlot(deviceId, options = {}) {
  // Serialkan per perangkat: dua pesan untuk perangkat yang sama tidak boleh
  // menghitung jeda dari titik yang sama lalu terkirim bersamaan.
  const prev = chains.get(deviceId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  chains.set(deviceId, prev.then(() => current));
  await prev.catch(() => {});
  try {
    return await acquireLocked(deviceId, options);
  } finally {
    release();
    if (chains.get(deviceId) === current) chains.delete(deviceId);
  }
}

async function acquireLocked(deviceId, { jid = '', campaign = false } = {}) {
  const s = stateOf(deviceId);
  const now = Date.now();

  // 1. Perangkat sedang mundur karena dibatasi WhatsApp.
  if (s.pauseUntil > now) {
    return { deferMs: s.pauseUntil - now, reason: 'mundur-batas-laju' };
  }

  // 2. Kuota bergulir per jam.
  const hour = pruneList(hourly.get(deviceId) || [], 3600_000);
  hourly.set(deviceId, hour);
  if (hour.length >= pacingConfig.hourlyLimit) {
    const wait = hour[0] + 3600_000 - now;
    return { deferMs: Math.min(Math.max(wait, 30_000), pacingConfig.maxDeferMs), reason: 'kuota-jam' };
  }

  // 3. Kuota bergulir per hari.
  const day = pruneList(daily.get(deviceId) || [], 86_400_000);
  daily.set(deviceId, day);
  if (day.length >= pacingConfig.dailyLimit) {
    const wait = day[0] + 86_400_000 - now;
    return { deferMs: Math.min(Math.max(wait, 120_000), pacingConfig.maxDeferMs), reason: 'kuota-hari' };
  }

  // 4. Jeda minimal antar pesan ke penerima yang sama.
  if (jid) {
    const at = recipientAt.get(`${deviceId}:${jid}`) || 0;
    const wait = at + pacingConfig.recipientGapMs - now;
    if (wait > 0) return { deferMs: wait, reason: 'jeda-penerima' };
  }

  // 5. Pemanasan: sesi baru setelah lama menganggur.
  if (s.lastAt && now - s.lastAt > pacingConfig.idleResetMs) s.warm = 0;

  // 6. Jeda acak (bukan tetap) + pengali sesuai kondisi.
  let gap =
    pacingConfig.minGapMs +
    Math.random() * (pacingConfig.maxGapMs - pacingConfig.minGapMs);
  if (s.warm < pacingConfig.warmupCount) gap *= pacingConfig.warmupMultiplier;
  if (campaign && isQuietHours()) gap *= pacingConfig.quietMultiplier;

  // 7. Cooldown singkat setelah rentetan pesan.
  if (s.burst >= pacingConfig.burstSize) {
    s.burst = 0;
    gap = Math.max(gap, pacingConfig.burstCooldownMs);
  }

  const wait = Math.max(0, s.lastAt + gap - now);
  if (wait > 0) await sleep(wait);

  s.lastAt = Date.now();
  s.burst += 1;
  if (s.warm < pacingConfig.warmupCount) s.warm += 1;
  if (jid) recipientAt.set(`${deviceId}:${jid}`, Date.now());

  return { ok: true, waitedMs: wait };
}

/** Catat pengiriman berhasil: perbarui kuota, pencegah duplikat, reset mundur. */
export function noteSent(deviceId, jid, body) {
  const now = Date.now();
  const h = hourly.get(deviceId) || [];
  h.push(now);
  hourly.set(deviceId, h);
  const d = daily.get(deviceId) || [];
  d.push(now);
  daily.set(deviceId, d);

  const s = stateOf(deviceId);
  s.strikes = 0;
  s.pauseUntil = 0;

  if (jid && body && pacingConfig.dedupeWindowMs > 0) {
    recent.set(dedupeKey(deviceId, jid, body), now);
    if (recent.size > 8000) {
      const cut = now - pacingConfig.dedupeWindowMs;
      for (const [k, t] of recent) if (t < cut) recent.delete(k);
    }
  }
}

/** Hitung dan terapkan mundur eksponensial saat WhatsApp membatasi laju. */
export function noteRateLimited(deviceId) {
  const s = stateOf(deviceId);
  s.strikes = Math.min(s.strikes + 1, pacingConfig.backoffMaxStrikes);
  const backoff = Math.min(
    pacingConfig.backoffBaseMs * 2 ** (s.strikes - 1),
    pacingConfig.backoffMaxMs,
  );
  s.pauseUntil = Date.now() + backoff;
  return backoff;
}

/** Hapus status mundur (mis. saat perangkat baru saja dipulihkan). */
export function resetDevice(deviceId) {
  devState.delete(deviceId);
  hourly.delete(deviceId);
  daily.delete(deviceId);
  for (const key of recipientAt.keys()) if (key.startsWith(`${deviceId}:`)) recipientAt.delete(key);
}

/**
 * Periksa apakah isi identik ke penerima yang sama dalam jendela waktu sudah
 * pernah diantrekan/dikirim. Mencatat pemesanan agar panggilan berurutan dalam
 * hitungan detik tetap dianggap duplikat.
 */
export function isDuplicate(deviceId, jid, body) {
  if (!jid || !body || pacingConfig.dedupeWindowMs <= 0) return false;
  const key = dedupeKey(deviceId, jid, body);
  const at = recent.get(key);
  if (!at) {
    recent.set(key, Date.now());
    return false;
  }
  if (Date.now() - at > pacingConfig.dedupeWindowMs) {
    recent.set(key, Date.now());
    return false;
  }
  return true;
}

/** Ringkasan ritme untuk pelaporan/dashboard. */
export function pacingStatus(deviceId) {
  const s = stateOf(deviceId);
  const now = Date.now();
  const hour = pruneList(hourly.get(deviceId) || [], 3600_000);
  const day = pruneList(daily.get(deviceId) || [], 86_400_000);
  return {
    hourlySent: hour.length,
    hourlyLimit: pacingConfig.hourlyLimit,
    dailySent: day.length,
    dailyLimit: pacingConfig.dailyLimit,
    paused: s.pauseUntil > now,
    pauseUntil: s.pauseUntil > now ? new Date(s.pauseUntil).toISOString() : null,
    warmupRemaining: Math.max(0, pacingConfig.warmupCount - s.warm),
    quietHours: isQuietHours(),
    strikes: s.strikes,
  };
}

export { pacingConfig as pacing };
