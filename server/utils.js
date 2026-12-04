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

export function parseContactCsv(text, countryCode = DEFAULT_COUNTRY_CODE) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const contacts = [];
  const seen = new Set();

  for (const line of lines) {
    if (/^(name|nama|phone|telepon|nomor)\s*[,;\t]/i.test(line)) continue;
    const parts = line.split(/[,;\t]/).map((part) => part.trim()).filter(Boolean);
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
    const phone = normalizePhone(phoneRaw, countryCode);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    contacts.push({ name: name || displayPhone(phone), phone });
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