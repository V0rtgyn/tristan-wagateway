import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { downloadMediaMessage, getContentType } from '@whiskeysockets/baileys';
import { nowIso } from './utils.js';

const execFileAsync = promisify(execFile);

/**
 * Penyimpanan media masuk + OCR bukti transfer.
 *
 * Gambar yang dikirim ke grup (mis. bukti transfer) diunduh dengan token
 * sesi perangkat, disimpan ke disk, lalu teksnya dibaca dengan tesseract.
 * Nominal Rupiah terbesar yang ditemukan diekstrak sebagai tebakan; dashboard
 * tetap menyimpan teks mentah OCR agar bisa diverifikasi operator.
 *
 * Semua operasi bersifat best-effort: bila unduhan/OCR gagal, pesan tetap
 * tersimpan sebagai teks biasa dan tidak menghalangi pemrosesan pesan lain.
 */

const MEDIA_ROOT = path.resolve(process.env.MEDIA_DIR || './media/inbox');
const OCR_TIMEOUT_MS = Number(process.env.OCR_TIMEOUT_MS) || 25000;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

/** Tipe media WhatsApp yang kita dukung untuk unduhan. */
const DOWNLOADABLE = {
  imageMessage: 'image',
  videoMessage: 'video',
  documentMessage: 'document',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
};

export function mediaKindFromMessage(message) {
  if (!message) return null;
  // Lewati wrapper (view-once, ephemeral, dokumen dengan caption).
  let node = message;
  for (let i = 0; i < 6; i += 1) {
    const next =
      node.ephemeralMessage?.message ||
      node.viewOnceMessage?.message ||
      node.viewOnceMessageV2?.message ||
      node.viewOnceMessageV2Extension?.message ||
      node.documentWithCaptionMessage?.message ||
      node.editedMessage?.message;
    if (!next) break;
    node = next;
  }
  const type = getContentType(node);
  if (!type || !DOWNLOADABLE[type]) return null;
  return { type, kind: DOWNLOADABLE[type], node };
}

function extensionFor(kind, mimetype) {
  const mime = String(mimetype || '');
  if (mime.includes('jpeg')) return '.jpg';
  if (mime.includes('png')) return '.png';
  if (mime.includes('webp')) return '.webp';
  if (mime.includes('gif')) return '.gif';
  if (mime.includes('pdf')) return '.pdf';
  if (mime.startsWith('video/')) return '.mp4';
  if (mime.startsWith('audio/')) return '.ogg';
  const map = { image: '.jpg', video: '.mp4', document: '.bin', audio: '.ogg', sticker: '.webp' };
  return map[kind] || '.bin';
}

/**
 * Unduh media dari pesan masuk. Mengembalikan metadata yang siap disimpan
 * (`media_url` berupa path relatif yang dilayani lewat /media/inbox/...).
 */
export async function saveIncomingMedia(deviceId, incoming, waMessageId) {
  const found = mediaKindFromMessage(incoming?.message);
  if (!found) return null;

  let buffer;
  try {
    buffer = await downloadMediaMessage(incoming, 'buffer', {}, { logger: undefined, reuploadRequest: undefined });
  } catch (error) {
    console.error('[tristan] Gagal mengunduh media masuk:', error.message);
    return null;
  }
  if (!buffer || !buffer.length) return null;

  const node = found.node[found.type] || {};
  const ext = extensionFor(found.kind, node.mimetype);
  const stamp = nowIso().slice(0, 10).replace(/-/g, '');
  const dir = path.join(MEDIA_ROOT, String(deviceId).replace(/[^a-zA-Z0-9_-]/g, '_'), stamp);
  ensureDir(dir);

  const safeId = String(waMessageId || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${safeId}${ext}`;
  const abs = path.join(dir, fileName);
  fs.writeFileSync(abs, buffer);

  const rel = path
    .relative(MEDIA_ROOT, abs)
    .split(path.sep)
    .map(encodeURIComponent)
    .join('/');

  return {
    kind: found.kind,
    mimetype: node.mimetype || null,
    bytes: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    absPath: abs,
    // URL relatif yang dipakai dashboard; host diisi oleh pemanggil bila perlu.
    media_path: `/media/inbox/${rel}`,
    media_url: `/media/inbox/${rel}`,
  };
}

/** Bersihkan teks OCR agar nominal mudah di-parse. */
function normalizeOcr(text) {
  return String(text || '')
    .replace(/[Oo](?=\d)/g, '0')
    .replace(/(?<=\d)[Oo]/g, '0')
    // Pertahankan struktur baris agar konteks label (saldo/biaya) terbaca.
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line !== '')
    .join('\n');
}

/**
 * Ekstrak kandidat nominal Rupiah dari teks OCR. Mengembalikan semua nominal
 * yang masuk akal, terbesar lebih dulu.
 */
// Label yang menandai angka lain (saldo, biaya) — nominalnya diturunkan agar
// struk dengan "Saldo Rp 5.000.000" tidak terbaca sebagai pembayaran 5 juta.
const SECONDARY_LABELS = /(saldo|balance|biaya|admin|fee|denda|total tagihan)/i;

export function extractAmountsFromOcr(rawText) {
  const text = normalizeOcr(rawText);
  const scored = []; // { n, score, order }
  const order = { v: 0 };
  const push = (n, score) => {
    if (!n) return;
    const existing = scored.find((s) => s.n === n);
    if (existing) {
      existing.score = Math.min(existing.score, score);
      return;
    }
    scored.push({ n, score, order: order.v++ });
  };

  let m;
  // 1) Nominal dengan label pembayaran eksplisit.
  const labeled = /(?:total|nominal|jumlah|transfer|bayar|dibayar|pembayaran|sebesar|amount)\s*[:=]?\s*(?:rp\.?\s*)?([\d.,]{4,})/gi;
  while ((m = labeled.exec(text)) !== null) push(toNumber(m[1]), 0);

  // 2) Angka berawalan "Rp"/"IDR", dengan penalti bila di baris saldo/biaya.
  //    Charclass tanpa \s agar tidak melompat antar baris.
  const explicit = /(?:rp|idr)\.?\s*((?:\d[\d.,]{2,}))/gi;
  while ((m = explicit.exec(text)) !== null) {
    const line = lineAround(text, m.index);
    push(toNumber(m[1]), SECONDARY_LABELS.test(line) ? 3 : 1);
  }

  // 3) Angka ribuan tanpa label (terakhir).
  const grouped = /\b(\d{1,3}(?:[.,]\d{3})+)\b/g;
  while ((m = grouped.exec(text)) !== null) {
    const n = toNumber(m[1]);
    const line = lineAround(text, m.index);
    if (n && n >= 1000 && n <= 50_000_000) push(n, SECONDARY_LABELS.test(line) ? 4 : 2);
  }

  return scored
    .filter((s) => s.n >= 1000 && s.n <= 50_000_000)
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map((s) => s.n);
}

/** Teks satu baris di sekitar posisi tertentu (untuk konteks label). */
function lineAround(text, index) {
  const start = text.lastIndexOf('\n', index) + 1;
  let end = text.indexOf('\n', index);
  if (end === -1) end = text.length;
  return text.slice(start, end);
}

function toNumber(chunk) {
  const cleaned = String(chunk)
    .replace(/[^\d.,]/g, '')
    .trim();
  if (!cleaned) return null;
  // Hilangkan pemisah ribuan (titik atau koma) dan desimal sen.
  let normalized;
  if (/[.,]\d{3}(?:[.,]\d{3})*$/.test(cleaned) && !/[.,]\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/[.,]/g, '');
  } else {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
    if (normalized.includes('.')) {
      const [intPart] = normalized.split('.');
      normalized = intPart;
    }
  }
  const value = Number.parseInt(normalized, 10);
  if (!Number.isFinite(value)) return null;
  if (value < 1000 || value > 50_000_000) return null;
  return value;
}

/**
 * Jalankan OCR pada gambar. Mengembalikan { text, amounts } atau null bila
 * tesseract tidak tersedia / gagal.
 */
export async function ocrImage(absPath) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        process.env.TESSERACT_BIN || 'tesseract',
        [absPath, 'stdout', '-l', process.env.OCR_LANG || 'eng', '--psm', '6'],
        { timeout: OCR_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      );
      const text = String(stdout || '').trim();
      return { text, amounts: extractAmountsFromOcr(text) };
    } catch (error) {
      if (error?.code === 'ENOENT') {
        console.warn('[tristan] tesseract tidak ditemukan; OCR dilewati.');
        return null;
      }
      console.error(`[tristan] OCR gagal (percobaan ${attempt}):`, error.message);
      if (attempt >= 2) return null;
      // Beberapa gambar dijalankan bersamaan; beri jeda lalu coba sekali lagi.
      await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1500));
    }
  }
  return null;
}
