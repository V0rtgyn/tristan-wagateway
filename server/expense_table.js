import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Pembacaan tabel pengeluaran dari foto.
 *
 * Tesseract tidak cukup andal untuk foto tabel berkolom (KETERANGAN/DEBET/
 * KREDIT), terutama bila gambar dikirim lewat WhatsApp. Karena itu foto table
 * dibaca dengan model visi (OpenAI-compatible) yang diminta mengembalikan
 * baris kredit dalam bentuk JSON. Bila model visi tidak dikonfigurasi atau
 * gagal, pemanggil tetap memakai hasil tesseract seperti sebelumnya.
 */

const MEDIA_ROOT = path.resolve(process.env.MEDIA_DIR || './media/inbox');
const VISION_URL = process.env.EXPENSE_VISION_URL || 'https://api.tokenomixai.com/v1/chat/completions';
const VISION_KEY = process.env.EXPENSE_VISION_KEY || '';
const VISION_MODELS = (process.env.EXPENSE_VISION_MODEL || 'deepseek-v4.1-flash-1214')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const VISION_TIMEOUT_MS = Number(process.env.EXPENSE_VISION_TIMEOUT_MS) || 60000;
const MIN_NOMINAL = 1000;
const MAX_NOMINAL = 50_000_000;

const PROMPT = [
  'Foto ini berisi tabel pengeluaran dengan kolom KETERANGAN, DEBET, dan KREDIT.',
  'Tugas: baca SETIAP baris tabel lalu ambil baris yang kolom KREDIT-nya berisi angka.',
  'Balas HANYA satu JSON array tanpa penjelasan dan tanpa code fence:',
  '[{"keterangan":"<isi kolom keterangan>","nominal":<angka rupiah>}]',
  'Aturan:',
  '- nominal ditulis penuh tanpa titik/koma: 203.500 -> 203500, 1.448.000 -> 1448000.',
  '- hanya kolom KREDIT; angka pada kolom DEBET diabaikan.',
  '- lewati baris judul, baris JUMLAH/TOTAL, dan baris kasbon (kasbon/pinjaman/hutang).',
  '- lewati baris yang angka kreditnya tidak terbaca jelas; jangan menebak.',
  '- jika tidak ada baris kredit, balas [].',
].join('\n');

export function visionEnabled() {
  return Boolean(VISION_KEY && VISION_URL);
}

/** Hash isi file (untuk dedup foto yang dikirim ulang). */
export function fileHash(absPath) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
  } catch {
    return null;
  }
}

/** Ubah media_url (/media/inbox/...) menjadi path absolut di disk. */
export function absoluteMediaPath(mediaUrl) {
  const rel = String(mediaUrl || '').replace(/^\/?media\/inbox\//, '');
  if (!rel) return null;
  return path.join(MEDIA_ROOT, ...rel.split('/').map((part) => decodeURIComponent(part)));
}

/** Ambil JSON array dari jawaban model yang mungkin berisi teks/fence lain. */
export function parseRowsJson(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const rows = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const nominal = Number(String(item.nominal ?? '').replace(/[^0-9]/g, ''));
    const keterangan = String(item.keterangan ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!Number.isFinite(nominal) || nominal < MIN_NOMINAL || nominal > MAX_NOMINAL) continue;
    if (!keterangan || !/[a-z]{2,}/i.test(keterangan)) continue;
    if (/kasbon|kas bon|pinjam|hutang|utang|^jumlah$|^total$/i.test(keterangan)) continue;
    rows.push({ keterangan, nominal: Math.round(nominal) });
    if (rows.length >= 40) break;
  }
  return rows;
}

async function callVision(model, base64) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
  try {
    const res = await fetch(VISION_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${VISION_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'tristan-wagateway/1.0',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROMPT },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64}` } },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? '';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Baca baris kredit dari foto tabel pengeluaran.
 * Mengembalikan array [{ keterangan, nominal }] (boleh kosong) atau null bila
 * visi tidak tersedia/gagal total.
 */
export async function extractExpenseRows(absPath, { log = console } = {}) {
  if (!visionEnabled() || !absPath) return null;
  let base64;
  try {
    base64 = fs.readFileSync(absPath).toString('base64');
  } catch (error) {
    log.error('[tristan] Foto pengeluaran tidak terbaca:', error.message);
    return null;
  }
  for (const model of VISION_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const content = await callVision(model, base64);
        const rows = parseRowsJson(content);
        if (rows) return rows;
        log.error(`[tristan] Jawaban visi ${model} bukan JSON tabel; dicoba ulang.`);
        if (attempt >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 800 + Math.random() * 1200));
      } catch (error) {
        log.error(`[tristan] Visi ${model} gagal (percobaan ${attempt}):`, error.message);
        if (attempt >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 1500));
      }
    }
  }
  return null;
}
