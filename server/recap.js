import { db } from './db.js';
import { getSocket } from './devices.js';
import { noteOutgoingId } from './outgoing.js';

/**
 * Rekap pembayaran dari grup billing.
 *
 * Siklus rekap: bulan kalender penuh (tanggal 1 s/d akhir bulan). Pembayaran
 * pada bulan tertentu masuk rekap bulan itu, sehingga rekap "Desember"
 * mencakup 1 Desember 00:00 WIB – 31 Desember 23:59 WIB.
 *
 * Nominal diambil dari dua sumber:
 *  1. Pesan teks yang mengandung kata pembayaran + nominal ("bayar 150rb").
 *  2. Gambar bukti transfer: nominal dari hasil OCR (kolom ocr_amount),
 *     nama dari pesan teks pengirim yang sama dalam 45 menit sebelumnya.
 *
 * Setiap transaksi dicocokkan dengan data pelanggan (tabel `pelanggan`)
 * berdasarkan nama lengkap, sehingga paket dan harga dapat divalidasi
 * (terutama pembayaran tunai/cash yang tanpa bukti transfer).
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
  CREATE TABLE IF NOT EXISTS recap_cursor (
    period TEXT PRIMARY KEY,
    last_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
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

/**
 * Siklus rekap bulan kalender yang memuat `date`. Mengembalikan batas UTC
 * dari tanggal 1 00:00 WIB s/d akhir bulan 23:59:59 WIB.
 */
export function cycleFor(date = new Date()) {
  const p = wibParts(date);
  const y = p.year;
  const m = p.month;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    label: `${y}-${String(m).padStart(2, '0')}`,
    startIso: wibToUtcIso(y, m, 1, 0, 0, 0),
    endIso: wibToUtcIso(y, m, last, 23, 59, 59),
    startText: `${y}-${String(m).padStart(2, '0')}-01`,
    endText: `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}`,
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

/** Pembayaran tunai/cash (biasanya tanpa nominal, nominal = harga paket). */
function isCashWord(text) {
  return /\b(cash|tunai)\b/i.test(String(text || ''));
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

/**
 * Muat semua pelanggan untuk user tertentu.
 */
function loadPelangganList(userId) {
  return db.prepare('SELECT * FROM pelanggan WHERE user_id = ?').all(userId);
}

/**
 * Normalisasi nama: huruf kecil, tanda baca/spasi ganda diseragamkan.
 * Samakan dengan normName() di dashboard (app/api.php).
 */
function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Alias salah ketik nama (pesan grup) => nama pelanggan yang benar.
 * Samakan dengan NAME_ALIASES di app/config.php dashboard.
 */
const NAME_ALIASES = {
  'reza nughra': 'reza nugraha',
  'nella': 'nela',
};

function applyNameAliases(name) {
  let out = name;
  for (const [from, to] of Object.entries(NAME_ALIASES)) {
    const f = normName(from);
    const t = normName(to);
    if (!f || !t || f === t) continue;
    if (out === f) { out = t; continue; }
    if (out.includes(f)) out = out.split(f).join(t);
  }
  return out;
}

/** Jarak edit Levenshtein. */
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i += 1) {
    cur[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

/**
 * Jarak edit terkecil antara potongan teks (panjang ±max dari needle)
 * dengan needle, untuk toleransi salah ketik nama ("zahra asifa" vs
 * "ZAHRA ASSIFA").
 */
function fuzzyNameDistance(haystack, needle, max = 2) {
  const n = needle.length;
  const h = haystack.length;
  if (n < 8 || h < 1) return null;
  let best = null;
  const minLen = Math.max(1, n - max);
  const maxLen = Math.min(h, n + max);
  for (let len = minLen; len <= maxLen; len += 1) {
    for (let i = 0; i + len <= h; i += 1) {
      const d = levenshtein(haystack.slice(i, i + len), needle);
      if (d <= max && (best === null || d < best)) {
        best = d;
        if (best === 0) return 0;
      }
    }
  }
  return best;
}

/**
 * Cocokkan nama teks dengan data pelanggan berdasarkan nama_lengkap.
 * Urutan: alias -> exact (ternormalisasi) -> contains -> toleransi typo.
 * Mengembalikan objek pelanggan atau null.
 */
function matchPelangganByName(pelangganList, nameText) {
  if (!pelangganList.length || !nameText) return null;
  let name = normName(nameText);
  if (!name) return null;
  name = applyNameAliases(name);

  // 1. Exact match (nama dinormalisasi)
  for (const p of pelangganList) {
    if (normName(p.nama_lengkap) === name) return p;
  }

  // 2. Pelanggan nama ada di dalam teks, atau teks ada di dalam nama pelanggan
  for (const p of pelangganList) {
    const pname = normName(p.nama_lengkap);
    if (pname && (name.includes(pname) || pname.includes(name))) return p;
  }

  // 3. Toleransi salah ketik ringan (jarak edit <= 2) untuk nama >= 8 huruf
  let best = null;
  let bestDist = Infinity;
  for (const p of pelangganList) {
    const pname = normName(p.nama_lengkap);
    if (pname.length < 8) continue;
    const d = fuzzyNameDistance(name, pname, 2);
    if (d !== null && d < bestDist) { bestDist = d; best = p; }
  }
  return best;
}

/* ---------------------------- bangun transaksi ---------------------------- */

function buildTransactions(rows, userId) {
  const ordered = [...rows].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const lastAmount = new Map(); // sender → { ts, amount }
  const txs = [];

  // Muat daftar pelanggan untuk pencocokan nama.
  const pelangganList = loadPelangganList(userId);

  // Kumpulkan dulu seluruh teks calon nama per pengirim. Teks nama dan gambar
  // bukti transfer sering berdetik sama (bahkan tersortir sesudah gambar),
  // jadi pencarian tidak boleh bergantung urutan baca.
  // Karena sender_jid bisa sama (Linked Device), gunakan to_name + body sebagai kunci.
  const nameCandidates = new Map(); // sender → [{ ts, text }]
  for (const row of ordered) {
    if (row.type !== 'text') continue;
    const body = String(row.body || '');
    if (!body || /^\[/.test(body)) continue;
    // "Kompensasi"/diskon bukan uang masuk — jangan dihitung sebagai pembayaran.
    if (/\bkompensasi\b/i.test(body)) continue;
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
      // "Kompensasi"/diskon bukan uang masuk — abaikan.
      if (/\bkompensasi\b/i.test(body)) continue;
      const amt = parseTextAmount(body);
      const plausible = amt && amt >= MIN_AMOUNT && amt <= MAX_AMOUNT;
      const nameish = /[a-zA-Z]{3,}/.test(body);
      if (plausible && (hasPayWord(body) || nameish)) {
        const name = cleanName(body) || String(row.to_name || 'Tanpa nama').trim();
        const pel = matchPelangganByName(pelangganList, name);
        txs.push({
          name,
          amount: amt,
          at: row.created_at,
          source: isCashWord(body) ? 'cash' : 'text',
          pelanggan: pel ? {
            id: pel.id,
            nama_lengkap: pel.nama_lengkap,
            nomor_whatsapp: pel.nomor_whatsapp,
            paket: pel.paket,
            harga: pel.harga,
            alamat: pel.alamat,
            status: pel.status,
            selisih: amt - pel.harga,
            cocok: amt === pel.harga,
          } : null,
        });
        lastAmount.set(sender, { ts, amount: amt });
      } else if (!amt && isCashWord(body) && nameish) {
        // "Dana Derajat (cash)" / "tini kartini bayar cash" — tanpa nominal.
        // Nominal: histori pembayaran terakhir → harga paket → tidak diketahui.
        // Satu pesan bisa berisi beberapa baris nama.
        for (const line of String(body).split(/\r?\n+/)) {
          const textLine = line.trim();
          if (!textLine || !isCashWord(textLine) || !/[a-zA-Z]{3,}/.test(textLine)) continue;
          const name = cleanName(textLine) || String(row.to_name || '').trim();
          if (!name) continue;
          const pel = matchPelangganByName(pelangganList, name);
          const cashAmount = pel ? Number(pel.harga || 0) : 0;
          txs.push({
            name,
            amount: cashAmount,
            at: row.created_at,
            source: 'cash',
            nominal_sumber: pel ? 'paket' : 'tidak diketahui',
            pelanggan: pel ? {
              id: pel.id,
              nama_lengkap: pel.nama_lengkap,
              nomor_whatsapp: pel.nomor_whatsapp,
              paket: pel.paket,
              harga: pel.harga,
              alamat: pel.alamat,
              status: pel.status,
              selisih: 0,
              cocok: true,
            } : null,
          });
        }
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
      const pel = matchPelangganByName(pelangganList, name);
      txs.push({
        name,
        amount: amt,
        at: row.created_at,
        source: 'gambar',
        pelanggan: pel ? {
          id: pel.id,
          nama_lengkap: pel.nama_lengkap,
          nomor_whatsapp: pel.nomor_whatsapp,
          paket: pel.paket,
          harga: pel.harga,
          alamat: pel.alamat,
          status: pel.status,
          selisih: amt - pel.harga,
          cocok: amt === pel.harga,
        } : null,
      });
    }
  }

  // --- Nominal cash dari histori pembayaran sebelumnya ----------------------
  // Prioritas: pembayaran terakhir user yang sama → harga paket → tidak diketahui.
  txs.forEach((t, i) => {
    if (t.source !== 'cash') return;
    const nameKey = String(t.name || '').toLowerCase().trim();
    const pelId = t.pelanggan ? t.pelanggan.id : null;
    let best = null;
    txs.forEach((o, j) => {
      if (j === i) return;
      if (!(Number(o.amount) > 0)) return;
      if (String(o.at) >= String(t.at)) return;
      const oPelId = o.pelanggan ? o.pelanggan.id : null;
      const oName = String((o.pelanggan && o.pelanggan.nama_lengkap) || o.name || '').toLowerCase().trim();
      const samePel = pelId && oPelId === pelId;
      const sameName = nameKey && (oName === nameKey || String(o.name || '').toLowerCase().trim() === nameKey);
      if (!samePel && !sameName) return;
      if (!best || String(o.at) > String(best.at)) best = o;
    });
    if (best) {
      t.amount = Number(best.amount);
      t.nominal_sumber = 'histori';
      if (t.pelanggan) {
        t.pelanggan.selisih = t.amount - Number(t.pelanggan.harga || 0);
        t.pelanggan.cocok = t.amount === Number(t.pelanggan.harga || 0);
      }
    }
  });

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

function formatTxLine(t, i) {
  const nominal = t.amount > 0 ? rupiah(t.amount) : 'nominal belum diketahui';
  const tag = t.source === 'gambar'
    ? ' (bukti transfer)'
    : t.source === 'cash'
      ? (t.nominal_sumber === 'histori' ? ' (cash, nominal historis)' : ' (cash)')
      : '';
  const pelInfo = t.pelanggan
    ? ` [${t.pelanggan.paket} ${rupiah(t.pelanggan.harga)}${t.pelanggan.cocok ? '' : ' ≠ ' + rupiah(t.amount)}]`
    : t.source === 'cash'
      ? ' [user belum terdaftar]'
      : '';
  return `${i + 1}. ${t.name} — ${nominal}${tag}${pelInfo}`;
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
  const lines = shown.map(formatTxLine);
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

function composeFollowUp(range, txs) {
  const total = txs.reduce((s, t) => s + t.amount, 0);
  const shown = txs.slice(-40);
  const more = txs.length > shown.length ? `\n… dan ${txs.length - shown.length} transaksi lainnya.` : '';
  return [
    '*REKAP SUSULAN BILLING*',
    `Periode ${range.startText} s/d ${range.endText}`,
    'Pembayaran tambahan setelah rekap bulanan terkirim:',
    '',
    ...shown.map(formatTxLine),
    more,
    '',
    `Total tambahan: *${rupiah(total)}*`,
    `Transaksi tambahan: ${txs.length}`,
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

/** Simpan batas pembayaran yang sudah tercakup rekap bulanan. */
function setCursor(period, atIso) {
  db.prepare('INSERT OR REPLACE INTO recap_cursor (period, last_at, updated_at) VALUES (?, ?, ?)').run(
    period,
    atIso,
    new Date().toISOString(),
  );
}

function getCursor(period) {
  return db.prepare('SELECT last_at FROM recap_cursor WHERE period = ?').get(period) || null;
}

export function buildRecap(kind, date = new Date()) {
  const range = kind === 'monthly' ? cycleFor(date) : dayRange(date);
  const rows = fetchRows(range.startIso, range.endIso);
  const device = db.prepare('SELECT user_id FROM devices WHERE id = ?').get(DEVICE_ID);
  const userId = device ? device.user_id : null;
  const txs = buildTransactions(rows, userId);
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

  const sentAt = new Date().toISOString();
  const sent = await sock.sendMessage(GROUP_JID, { text: recap.text });
  noteOutgoingId(sent?.key?.id);
  markSent(recap.period, kind);
  // Rekap bulanan menandai batas pembayaran yang sudah dilaporkan, agar
  // pembayaran yang masuk setelahnya bisa dikirim sebagai rekap susulan.
  if (kind === 'monthly') setCursor(recap.period, sentAt);
  return { ...recap, sent: true };
}

/**
 * Susun rekap susulan: pembayaran pada periode yang masuk SETELAH rekap
 * bulanan terkirim. Mengembalikan null bila rekap bulanan periode ini belum
 * pernah dikirim.
 */
export function buildMonthlyFollowUp(date = new Date()) {
  const range = cycleFor(date);
  const period = `monthly:${range.label}`;
  const cursor = getCursor(period);
  if (!cursor) return null;

  const rows = db
    .prepare(`
      SELECT id, type, to_jid, to_name, body, ocr_amount, sender_jid, created_at
      FROM messages
      WHERE device_id = ? AND to_jid = ? AND direction = 'in'
        AND created_at > ? AND created_at <= ?
      ORDER BY created_at ASC
    `)
    .all(DEVICE_ID, GROUP_JID, cursor.last_at, range.endIso);

  if (!rows.length) return { period, range, transactions: [], text: '', cursorAt: cursor.last_at };

  const device = db.prepare('SELECT user_id FROM devices WHERE id = ?').get(DEVICE_ID);
  const txs = buildTransactions(rows, device ? device.user_id : null);
  return {
    period,
    range,
    transactions: txs,
    text: txs.length ? composeFollowUp(range, txs) : '',
    cursorAt: cursor.last_at,
  };
}

/**
 * Kirim rekap susulan bila ada pembayaran baru setelah rekap bulanan. Tidak
 * melakukan apa pun bila rekap bulanan belum terkirim atau tidak ada
 * pembayaran tambahan, sehingga pengiriman berulang aman.
 */
export async function sendMonthlyFollowUp(date = new Date()) {
  const res = buildMonthlyFollowUp(date);
  if (!res) return { sent: false, reason: 'rekap bulanan belum dikirim' };
  if (!res.transactions.length) return { ...res, sent: false, reason: 'tidak ada pembayaran baru' };

  const sock = getSocket(DEVICE_ID);
  if (!sock) throw new Error(`Perangkat ${DEVICE_ID} tidak terhubung.`);

  await sock.sendMessage(GROUP_JID, { text: res.text }).then((sent) => noteOutgoingId(sent?.key?.id));
  const lastAt = res.transactions.reduce(
    (m, t) => (String(t.at) > m ? String(t.at) : m),
    res.cursorAt,
  );
  setCursor(res.period, lastAt);
  return { ...res, sent: true };
}

export const RECAP_CONFIG = { GROUP_JID, DEVICE_ID };
