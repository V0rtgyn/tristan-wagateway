import { db } from './db.js';
import { getSocket } from './devices.js';

/**
 * Rekap pembayaran dari grup billing.
 *
 * Siklus rekap: 16 <bulan sebelumnya> s/d 15 <bulan ini>. Pembayaran setelah
 * tanggal 15 dimasukkan ke rekap bulan berikutnya, sehingga rekap "Desember"
 * mencakup 16 November 00:00 WIB – 15 Desember 23:59 WIB.
 *
 * Nominal diambil dari dua sumber:
 *  1. Pesan teks yang mengandung kata pembayaran + nominal ("bayar 150rb").
 *  2. Gambar bukti transfer: nominal dari hasil OCR (kolom ocr_amount),
 *     nama dari pesan teks pengirim yang sama dalam 45 menit sebelumnya.
 */

const GROUP_JID = process.env.RECAP_GROUP_JID || '120363427216996986@g.us';
const DEVICE_ID = process.env.RECAP_DEVICE_ID || 'dev_I1xXQTCWvnpdT3ON';
const MIN_AMOUNT = 1000;
const MAX_AMOUNT = 50_000_000;
const PAIR_WINDOW_MS = 45 * 60 * 1000;
const WIB_OFFSET_MIN = 7 * 60;

const PAY_WORDS = (
  process.env.RECAP_PAY_WORDS ||
  'bayar,transfer,tf,sudah,lunas,pembayaran,iuran,setor,langganan,wifi,internet,trisatel,pulsa'
)
  .split(',')
  .map((w) => w.trim().toLowerCase())
  .filter(Boolean);

db.exec(`
  CREATE TABLE IF NOT EXISTS recap_log (
    period TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    sent_at TEXT NOT NULL
  );
`);

/* ------------------------------- waktu WIB ------------------------------- */

function wibParts(date) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const out = {};
  for (const part of fmt.formatToParts(date)) if (part.type !== 'literal') out[part.type] = part.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
  };
}

/** Waktu WIB → ISO UTC. */
function wibToUtcIso(y, m, d, h = 0, mi = 0, s = 0) {
  return new Date(Date.UTC(y, m - 1, d, h, mi, s) - WIB_OFFSET_MIN * 60 * 1000).toISOString();
}

function shiftMonth(y, m, delta) {
  const base = new Date(Date.UTC(y, m - 1 + delta, 1));
  return { year: base.getUTCFullYear(), month: base.getUTCMonth() + 1 };
}

/**
 * Siklus rekap yang berakhir pada `date` (acuan: tanggal 15). Mengembalikan
 * batas UTC dari 16 bulan lalu s/d 15 bulan ini.
 */
export function cycleFor(date = new Date()) {
  const p = wibParts(date);
  const endY = p.year;
  const endM = p.month;
  const prev = shiftMonth(endY, endM, -1);
  return {
    label: `${endY}-${String(endM).padStart(2, '0')}`,
    startIso: wibToUtcIso(prev.year, prev.month, 16, 0, 0, 0),
    endIso: wibToUtcIso(endY, endM, 15, 23, 59, 59),
    startText: `${prev.year}-${String(prev.month).padStart(2, '0')}-16`,
    endText: `${endY}-${String(endM).padStart(2, '0')}-15`,
  };
}

/** Rentang satu hari WIB (untuk rekap harian). */
export function dayRange(date = new Date()) {
  const p = wibParts(date);
  return {
    label: `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`,
    startIso: wibToUtcIso(p.year, p.month, p.day, 0, 0, 0),
    endIso: wibToUtcIso(p.year, p.month, p.day, 23, 59, 59),
  };
}

/* ----------------------------- parsing nominal ---------------------------- */

function parseTextAmount(text) {
  const s = String(text || '');
  let m;
  if ((m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/i))) return Math.round(Number(m[1].replace(',', '.')) * 1000);
  if ((m = s.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/i))) return Math.round(Number(m[1].replace(',', '.')) * 1_000_000);
  if ((m = s.match(/(?:rp\.?\s*)?(\d{1,3}(?:[.\s]\d{3})+)(?:[.,]\d{1,2})?/i))) return Number(m[1].replace(/[.\s]/g, ''));
  if ((m = s.match(/\b(\d{4,9})(?:[.,]\d{1,2})?\b/))) return Number(m[1]);
  return null;
}

function hasPayWord(text) {
  const low = String(text || '').toLowerCase();
  return PAY_WORDS.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(low));
}

/** Buang kata pembayaran, angka, dan tanda baca → perkiraan nama pelanggan. */
function cleanName(text) {
  let s = String(text || '')
    .replace(/[\u200e\u200f~]/g, '')
    .toLowerCase();
  for (const w of PAY_WORDS) s = s.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' ');
  s = s
    .replace(/\b(cash|tunai|lunas|sudah|done|ok|oke|ya|min|admin)\b/gi, ' ')
    .replace(/rp\.?\s*\d[\d.,]*/gi, ' ')
    .replace(/\d[\d.,]*\s*(rb|ribu|k|jt|juta)?/gi, ' ')
    .replace(/[^\p{L}\s'.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

/* ---------------------------- bangun transaksi ---------------------------- */

function buildTransactions(rows) {
  const ordered = [...rows].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const lastAmount = new Map(); // sender_jid → { ts, amount }
  const txs = [];

  // Kumpulkan dulu seluruh teks calon nama per pengirim. Teks nama dan gambar
  // bukti transfer sering berdetik sama (bahkan tersortir sesudah gambar),
  // jadi pencarian tidak boleh bergantung urutan baca.
  const nameCandidates = new Map(); // sender → [{ ts, text }]
  for (const row of ordered) {
    if (row.type !== 'text') continue;
    const body = String(row.body || '');
    if (!body || /^\[/.test(body)) continue;
    const amt = parseTextAmount(body);
    const isPaymentText =
      amt && amt >= MIN_AMOUNT && amt <= MAX_AMOUNT && (hasPayWord(body) || /[a-zA-Z]{3,}/.test(body));
    if (isPaymentText) continue; // teks ini sudah menjadi transaksi sendiri
    const sender = row.sender_jid || row.to_name || '';
    if (!nameCandidates.has(sender)) nameCandidates.set(sender, []);
    nameCandidates.get(sender).push({ ts: Date.parse(row.created_at) || 0, text: body });
  }

  for (const row of ordered) {
    const sender = row.sender_jid || row.to_name || '';
    const ts = Date.parse(row.created_at) || 0;
    const body = String(row.body || '');

    if (row.type === 'text') {
      const amt = parseTextAmount(body);
      const plausible = amt && amt >= MIN_AMOUNT && amt <= MAX_AMOUNT;
      // Hitung sebagai pembayaran bila ada kata bayar, atau bila teks memuat
      // nama (min. 3 huruf) berbarengan nominal — pola grup billing.
      const nameish = /[a-zA-Z]{3,}/.test(body);
      if (plausible && (hasPayWord(body) || nameish)) {
        const name = cleanName(body) || String(row.to_name || 'Tanpa nama').trim();
        txs.push({ name, amount: amt, at: row.created_at, source: 'text' });
        lastAmount.set(sender, { ts, amount: amt });
      }
      continue;
    }

    if (row.type === 'image') {
      const amt = Number(row.ocr_amount || 0);
      if (!amt || amt < MIN_AMOUNT || amt > MAX_AMOUNT) continue;

      // Hindari hitung ganda bila teks pengirim yang sama barusan mencatat
      // nominal yang sama.
      const prev = lastAmount.get(sender);
      if (prev && ts - prev.ts >= 0 && ts - prev.ts <= 10 * 60 * 1000) {
        const tol = Math.max(1, prev.amount * 0.02);
        if (Math.abs(prev.amount - amt) <= tol) continue;
      }

      // Pilih teks nama terdekat dari pengirim yang sama: utamakan teks
      // sebelum gambar, tetapi izinkan selisih ±2 detik untuk urutan yang
      // sama-detik.
      const cands = nameCandidates.get(sender) || [];
      let best = null;
      let bestScore = Infinity;
      for (const c of cands) {
        const delta = ts - c.ts;
        if (delta < -2000 || delta > PAIR_WINDOW_MS) continue;
        const score = delta >= 0 ? delta : 2_000_000 + -delta;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      const name =
        (best && cleanName(best.text)) ||
        cleanName(row.to_name) ||
        String(row.to_name || 'Tanpa nama').trim();
      txs.push({ name, amount: amt, at: row.created_at, source: 'gambar' });
    }
  }

  return txs;
}

function fetchRows(startIso, endIso) {
  return db
    .prepare(`
      SELECT id, type, to_jid, to_name, body, ocr_amount, sender_jid, created_at
      FROM messages
      WHERE device_id = ? AND to_jid = ? AND direction = 'in'
        AND created_at >= ? AND created_at <= ?
      ORDER BY created_at ASC
    `)
    .all(DEVICE_ID, GROUP_JID, startIso, endIso);
}

/* ------------------------------- format pesan ----------------------------- */

const rupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

function formatDateWib(iso) {
  const p = wibParts(new Date(iso));
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${p.day} ${bulan[p.month - 1]} ${p.year}`;
}

function composeRecap(kind, range, txs) {
  const total = txs.reduce((s, t) => s + t.amount, 0);
  const unique = new Set(txs.map((t) => t.name.toLowerCase())).size;
  const head =
    kind === 'monthly'
      ? `*REKAP BULANAN BILLING*\nPeriode ${range.startText} s/d ${range.endText}`
      : `*REKAP HARIAN BILLING*\n${formatDateWib(range.startIso)}`;

  if (!txs.length) {
    return `${head}\n\nBelum ada pembayaran tercatat pada periode ini.`;
  }

  const shown = txs.slice(-40);
  const lines = shown.map((t, i) => `${i + 1}. ${t.name} — ${rupiah(t.amount)}${t.source === 'gambar' ? ' (bukti transfer)' : ''}`);
  const more = txs.length > shown.length ? `\n… dan ${txs.length - shown.length} transaksi lainnya.` : '';

  return [
    head,
    '',
    `Total: *${rupiah(total)}*`,
    `Transaksi: ${txs.length} · Pelanggan: ${unique}`,
    '',
    ...lines,
    more,
    '',
    '_Dikirim otomatis oleh sistem billing._',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}

/* --------------------------------- kirim --------------------------------- */

function alreadySent(period) {
  return Boolean(db.prepare('SELECT 1 FROM recap_log WHERE period = ?').get(period));
}

function markSent(period, kind) {
  db.prepare('INSERT OR REPLACE INTO recap_log (period, kind, sent_at) VALUES (?, ?, ?)').run(
    period,
    kind,
    new Date().toISOString(),
  );
}

export function buildRecap(kind, date = new Date()) {
  const range = kind === 'monthly' ? cycleFor(date) : dayRange(date);
  const rows = fetchRows(range.startIso, range.endIso);
  const txs = buildTransactions(rows);
  const period = `${kind}:${range.label}`;
  return { kind, range, period, transactions: txs, text: composeRecap(kind, range, txs) };
}

/**
 * Kirim rekap. `dryRun` hanya menyusun teks tanpa mengirim (untuk uji).
 *
 * Rekap tanpa transaksi TIDAK dikirim ke grup (menghindari pesan "belum ada
 * pembayaran" tiap hari), tetapi periodenya tetap dicatat agar tidak dicoba
 * berulang kali. Set `RECAP_SEND_EMPTY=1` bila ingin rekap kosong tetap
 * dikirim.
 */
export async function sendRecap(kind, { dryRun = false, force = false, date = new Date() } = {}) {
  const recap = buildRecap(kind, date);
  if (!dryRun && alreadySent(recap.period)) {
    return { ...recap, skipped: true, reason: 'sudah dikirim' };
  }
  if (dryRun) return { ...recap, sent: false, dryRun: true };

  const sendEmpty = String(process.env.RECAP_SEND_EMPTY ?? '0') === '1';
  if (!recap.transactions.length && !force && !sendEmpty) {
    markSent(recap.period, kind);
    return { ...recap, sent: false, skipped: true, reason: 'tidak ada transaksi' };
  }

  const sock = getSocket(DEVICE_ID);
  if (!sock) throw new Error(`Perangkat ${DEVICE_ID} tidak terhubung.`);

  await sock.sendMessage(GROUP_JID, { text: recap.text });
  markSent(recap.period, kind);
  return { ...recap, sent: true };
}

export const RECAP_CONFIG = { GROUP_JID, DEVICE_ID };
