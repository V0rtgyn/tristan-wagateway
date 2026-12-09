import crypto from 'node:crypto';

export const DEFAULT_COUNTRY_CODE = '62';

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(9).toString('hex')}`;
}

export function randomToken(prefix = 'twg') {
  return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export class HttpError extends Error {
  constructor(status, message, fields = undefined) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export function httpError(status, message, fields) {
  return new HttpError(status, message, fields);
}

/**
 * Tandai error agar pesannya tetap dikirim ke klien meskipun status 5xx.
 * Dipakai untuk kegagalan pihak ketiga yang aman ditampilkan (mis. SUIPAY).
 */
export function exposeError(error) {
  if (error && typeof error === 'object') error.expose = true;
  return error;
}

export function assert(condition, status, message, fields) {
  if (!condition) throw httpError(status, message, fields);
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
}

export function normalizePhone(raw, countryCode = DEFAULT_COUNTRY_CODE) {
  if (raw === null || raw === undefined) return null;
  let digits = String(raw).replace(/[^\d]/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = countryCode + digits.slice(1);
  else if (digits.startsWith('8') && countryCode === '62') digits = countryCode + digits;
  if (digits.length < 8 || digits.length > 18) return null;
  return digits;
}

export function displayPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/[^\d]/g, '');
  if (digits.startsWith('62')) {
    const rest = digits.slice(2);
    return `+62 ${rest.replace(/(\d{3})(?=\d)/g, '$1 ').trim()}`;
  }
  return `+${digits}`;
}

export function jidToPhone(jid) {
  if (!jid) return null;
  const user = String(jid).split('@')[0].split(':')[0];
  return normalizePhone(user);
}

export function normalizeJid(raw, countryCode = DEFAULT_COUNTRY_CODE) {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (value.includes('@')) return value;
  const phone = normalizePhone(value, countryCode);
  return phone ? `${phone}@s.whatsapp.net` : null;
}

export function parseTargets(input) {
  const source = Array.isArray(input) ? input : String(input || '').split(/[\s,;\n]+/);
  const seen = new Set();
  const targets = [];
  for (const item of source) {
    const raw = typeof item === 'string' ? item.trim() : '';
    if (!raw) continue;
    const jid = normalizeJid(raw);
    if (!jid || seen.has(jid)) continue;
    seen.add(jid);
    targets.push(jid);
  }
  return targets;
}

export function isValidHttpUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function unwrapMessage(message) {
  if (!message) return null;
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
  return node;
}

export function extractMessageContent(message) {
  const node = unwrapMessage(message);
  if (!node) return { text: '', type: 'text' };

  const text =
    node.conversation ||
    node.extendedTextMessage?.text ||
    node.imageMessage?.caption ||
    node.videoMessage?.caption ||
    node.documentMessage?.caption ||
    node.buttonsResponseMessage?.selectedDisplayText ||
    node.buttonsResponseMessage?.selectedButtonId ||
    node.listResponseMessage?.title ||
    node.templateButtonReplyMessage?.selectedDisplayText ||
    '';

  if (node.imageMessage) return { text: text || '[Gambar]', type: 'image' };
  if (node.videoMessage) return { text: text || '[Video]', type: 'video' };
  if (node.audioMessage) return { text: text || '[Pesan suara]', type: 'audio' };
  if (node.documentMessage) return { text: text || '[Dokumen]', type: 'document' };
  if (node.stickerMessage) return { text: text || '[Stiker]', type: 'sticker' };
  if (node.locationMessage) return { text: text || '[Lokasi]', type: 'location' };
  if (node.contactMessage) return { text: text || '[Kontak]', type: 'contact' };
  return { text, type: 'text' };
}

const CSV_DELIMITERS = [',', ';', '\t'];

function detectCsvDelimiter(source) {
  const firstLine = source.split(/\r?\n/, 1)[0] || '';
  let inQuotes = false;
  const counts = { ',': 0, ';': 0, '\t': 0 };
  for (const char of firstLine) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char in counts) counts[char] += 1;
  }
  let best = ',';
  for (const delimiter of CSV_DELIMITERS) {
    if (counts[delimiter] > counts[best]) best = delimiter;
  }
  return best;
}

/**
 * Tokenizer CSV yang mendukung field ber-quote, koma di dalam quote,
 * baris baru di dalam quote, escaped quote ("") dan BOM.
 */
function parseCsvRows(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const delimiter = detectCsvDelimiter(source);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (char === '\r') continue;
    if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += char;
  }
  row.push(field);
  rows.push(row);

  return rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ''));
}

const NAME_HEADERS = new Set([
  'name',
  'nama',
  'full name',
  'fullname',
  'display name',
  'nama lengkap',
  'kontak',
  'contact',
  'nama kontak',
]);
const GIVEN_NAME_HEADERS = new Set(['given name', 'first name', 'nama depan']);
const FAMILY_NAME_HEADERS = new Set(['family name', 'last name', 'surname', 'nama belakang']);
const EMAIL_HEADERS = new Set(['email', 'e-mail', 'email address', 'alamat email', 'surel']);
const CITY_HEADERS = new Set(['city', 'kota', 'kabupaten', 'kota/kabupaten', 'alamat kota']);
const PHONE_HEADERS = new Set([
  'phone',
  'phone number',
  'telepon',
  'nomor',
  'nomor telepon',
  'nomor hp',
  'no hp',
  'mobile',
  'mobile phone',
  'whatsapp',
  'wa',
  'handphone',
  'hp',
]);

/**
 * Deteksi pemetaan kolom dari baris header, termasuk format ekspor
 * Google Contacts (mis. "Given Name", "Family Name", "Phone 1 - Value").
 * Mengembalikan null bila baris header tidak dikenali.
 */
function detectContactColumns(headerCells) {
  const keys = headerCells.map((cell) => String(cell).trim().toLowerCase());
  const indexesWhere = (predicate) => keys.reduce((acc, key, index) => (predicate(key) ? [...acc, index] : acc), []);

  const phoneIndexes = indexesWhere(
    (key) => PHONE_HEADERS.has(key) || /^phone(\s+\d+)?(\s*-\s*value)?$/.test(key),
  );
  if (!phoneIndexes.length) return null;

  const primaryNameIndexes = indexesWhere((key) => NAME_HEADERS.has(key));
  const fallbackNameIndexes = [
    ...indexesWhere((key) => GIVEN_NAME_HEADERS.has(key)),
    ...indexesWhere((key) => FAMILY_NAME_HEADERS.has(key)),
  ];
  const nameIndexes = primaryNameIndexes.length ? primaryNameIndexes : fallbackNameIndexes;
  const emailIndexes = indexesWhere((key) => EMAIL_HEADERS.has(key) || key.startsWith('e-mail'));
  const cityIndexes = indexesWhere((key) => CITY_HEADERS.has(key));

  return { nameIndexes, fallbackNameIndexes, phoneIndexes, emailIndexes, cityIndexes };
}

export function parseContactCsv(text, countryCode = DEFAULT_COUNTRY_CODE) {
  const rows = parseCsvRows(text);
  if (!rows.length) return [];

  const mapping = detectContactColumns(rows[0]);
  const body = mapping ? rows.slice(1) : rows;
  const contacts = [];
  const seen = new Set();

  const push = (name, phoneRaw, extra = null) => {
    // Abaikan angka dalam notasi ilmiah (mis. 8.12346E+10) dari spreadsheet.
    if (/[0-9]\s*[eE]\s*\+/.test(String(phoneRaw))) return;
    const phone = normalizePhone(phoneRaw, countryCode);
    if (!phone || seen.has(phone)) return;
    seen.add(phone);
    const cleanName = String(name || '')
      .replace(/\s+/g, ' ')
      .trim();
    contacts.push({
      name: cleanName || displayPhone(phone),
      phone,
      email: extra?.email ? String(extra.email).trim().slice(0, 160) : null,
      city: extra?.city ? String(extra.city).trim().slice(0, 120) : null,
    });
  };

  if (mapping) {
    for (const cells of body) {
      if (contacts.length >= 5000) break;
      const readName = (indexes) =>
        indexes
          .map((index) => String(cells[index] ?? '').trim())
          .filter(Boolean)
          .join(' ');
      let name = readName(mapping.nameIndexes);
      if (!name) name = readName(mapping.fallbackNameIndexes);
      for (const index of mapping.phoneIndexes) {
        const value = String(cells[index] ?? '').trim();
        if (!value) continue;
        // Google Contacts memisah beberapa nomor dalam satu sel dengan " ::: ".
        const extra = {
          email: mapping.emailIndexes.map((index) => String(cells[index] ?? '').trim()).find(Boolean),
          city: mapping.cityIndexes.map((index) => String(cells[index] ?? '').trim()).find(Boolean),
        };
        for (const chunk of value.split(/:::+|\s*\|\s*|\n/)) {
          if (chunk.trim()) push(name, chunk, extra);
        }
      }
    }
    return contacts;
  }

  // Fallback lama: baris tanpa header, deteksi kolom nomor lewat jumlah digit.
  for (const cells of body) {
    const parts = cells.map((part) => String(part).trim()).filter(Boolean);
    if (!parts.length) continue;

    let name = '';
    let phoneRaw = '';
    for (const part of parts) {
      const digits = part.replace(/[^\d]/g, '');
      if (!phoneRaw && digits.length >= 8) phoneRaw = part;
      else if (!name) name = part;
    }
    if (!phoneRaw) {
      const token = parts.find((part) => part.replace(/[^\d]/g, '').length >= 8);
      if (token) phoneRaw = token;
    }
    if (!phoneRaw) continue;
    push(name, phoneRaw);
    if (contacts.length >= 5000) break;
  }
  return contacts;
}

export function safeJson(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function clampInt(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  if (Number.isNaN(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}