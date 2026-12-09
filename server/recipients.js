import { db } from './db.js';
import { normalizeJid, normalizePhone } from './utils.js';

export function resolveRecipients(userId, input, countryCode = '62') {
  const rawList = Array.isArray(input)
    ? input
    : String(input || '').split(/[\s,;\n]+/);

  const byJid = new Map();
  for (const item of rawList) {
    if (!item) continue;
    const isObject = typeof item === 'object';
    const rawTarget = isObject ? item.phone || item.target || item.jid : item;
    const jid = normalizeJid(rawTarget, countryCode);
    if (!jid) continue;
    const phone = normalizePhone(rawTarget, countryCode);
    const name = isObject && typeof item.name === 'string' ? item.name.trim() : '';
    if (!byJid.has(jid)) {
      byJid.set(jid, { jid, phone, name: name || null });
    } else if (name && !byJid.get(jid).name) {
      byJid.get(jid).name = name;
    }
  }

  if (!byJid.size) return [];

  const phones = [...byJid.values()].map((item) => item.phone).filter(Boolean);
  if (phones.length) {
    const placeholders = phones.map(() => '?').join(',');
    const contacts = db
      .prepare(`SELECT name, phone, email, city, tags FROM contacts WHERE user_id = ? AND phone IN (${placeholders})`)
      .all(userId, ...phones);
    const byPhone = new Map(contacts.map((contact) => [contact.phone, contact]));
    for (const recipient of byJid.values()) {
      const contact = recipient.phone ? byPhone.get(recipient.phone) : null;
      if (!contact) continue;
      if (!recipient.name) recipient.name = contact.name;
      if (!recipient.email && contact.email) recipient.email = contact.email;
      if (!recipient.city && contact.city) recipient.city = contact.city;
      if (!recipient.tags && contact.tags) recipient.tags = contact.tags;
    }
  }

  return [...byJid.values()].map((recipient) => ({
    ...recipient,
    name: recipient.name || (recipient.jid.endsWith('@g.us') ? 'Grup WhatsApp' : null),
  }));
}

const TIME_ZONE = String(process.env.WA_TIMEZONE || 'Asia/Jakarta').trim() || 'Asia/Jakarta';

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const weekdayFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  weekday: 'long',
});
const monthFormatter = new Intl.DateTimeFormat('id-ID', { timeZone: TIME_ZONE, month: 'long' });
const yearFormatter = new Intl.DateTimeFormat('id-ID', { timeZone: TIME_ZONE, year: 'numeric' });
const timeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});

/**
 * Pemetaan alias placeholder -> kunci nilai kanonik.
 *
 * Mendukung tiga gaya penulisan: {{nama}}, {nama}, dan %nama%. Gaya kurung
 * tunggal dan persen hanya mengganti token yang dikenal agar teks biasa
 * (mis. kode, "100%") tidak ikut berubah.
 */
const TOKEN_ALIASES = {
  // Pelanggan
  nama: 'first_name',
  name: 'first_name',
  first_name: 'first_name',
  nama_depan: 'first_name',
  nama_lengkap: 'full_name',
  full_name: 'full_name',
  email: 'email',
  kota: 'city',
  city: 'city',
  tag: 'tags',
  tags: 'tags',
  phone: 'phone',
  nomor: 'phone',
  number: 'phone',
  // Waktu & tanggal
  tanggal: 'date',
  date: 'date',
  waktu: 'time',
  time: 'time',
  hari: 'day',
  day: 'day',
  bulan: 'month',
  tahun: 'year',
  salam: 'greeting',
  greeting: 'greeting',
  // Transaksi / paket (dari variabel pengiriman)
  order_id: 'order_id',
  nomor_pesanan: 'order_id',
  total_amount: 'total_amount',
  total: 'total_amount',
  jumlah: 'total_amount',
  tracking_number: 'tracking_number',
  resi: 'tracking_number',
  paket: 'plan',
  plan: 'plan',
  harga: 'price',
  price: 'price',
  jatuh_tempo: 'due_date',
  due_date: 'due_date',
  invoice: 'invoice',
  produk: 'product',
  product: 'product',
  // Pengirim
  pengirim: 'sender_name',
  sender_name: 'sender_name',
  perangkat: 'sender_name',
  nomor_pengirim: 'sender_phone',
  sender: 'sender_phone',
  sender_phone: 'sender_phone',
  email_pengirim: 'sender_email',
  sender_email: 'sender_email',
};

/** Salam otomatis berdasarkan jam lokal (WIB). */
function greetingFor(hour) {
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 18) return 'Sore';
  return 'Malam';
}

/** Nama "Grup WhatsApp" hasil normalisasi tujuan grup bukan nama orang. */
function resolveName(recipient) {
  const name = String(recipient?.name || '').trim();
  return name === 'Grup WhatsApp' ? '' : name;
}

function cleanValue(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/**
 * Ganti placeholder pesan dengan nilai penerima, pengirim, waktu, dan variabel
 * transaksi saat pengiriman.
 *
 * Gaya didukung: {{token}}, {token}, %token% (kurung tunggal dan persen hanya
 * untuk token yang dikenal). Placeholder tak dikenal dibiarkan apa adanya;
 * token dikenal yang datanya kosong diganti string kosong (kecuali nama ->
 * "Kak"). Variabel transaksi diambil dari `vars` (global) dan `vars` per
 * penerima yang dioper melalui API.
 */
export function renderTemplate(text, context = {}) {
  const source = String(text ?? '');
  if (!source.includes('{') && !source.includes('%')) return source;

  const recipient = context.recipient || {};
  const device = context.device || null;
  const sender = context.sender || null;
  const vars = { ...(context.vars || {}), ...(recipient.vars || {}) };
  const now = context.now ? new Date(context.now) : new Date();

  const fullName = resolveName(recipient);
  const firstName = fullName ? fullName.split(/\s+/)[0] : 'Kak';
  const phone = cleanValue(recipient.phone).replace(/@.*$/, '');

  const localHour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hour12: false }).format(now),
  );

  const values = {
    first_name: firstName,
    full_name: fullName || 'Kak',
    email: cleanValue(recipient.email),
    city: cleanValue(recipient.city),
    tags: cleanValue(recipient.tags),
    phone,
    date: dateFormatter.format(now),
    time: timeFormatter.format(now),
    day: weekdayFormatter.format(now),
    month: monthFormatter.format(now),
    year: yearFormatter.format(now),
    greeting: greetingFor(Number.isFinite(localHour) ? localHour : 9),
    order_id: cleanValue(vars.order_id ?? vars.nomor_pesanan),
    total_amount: cleanValue(vars.total_amount ?? vars.total),
    tracking_number: cleanValue(vars.tracking_number ?? vars.resi),
    plan: cleanValue(vars.paket ?? vars.plan),
    price: cleanValue(vars.harga ?? vars.price),
    due_date: cleanValue(vars.jatuh_tempo ?? vars.due_date),
    invoice: cleanValue(vars.invoice),
    product: cleanValue(vars.produk ?? vars.product),
    sender_name: cleanValue(device?.name ?? sender?.name),
    sender_phone: cleanValue(device?.phone ?? sender?.phone),
    sender_email: cleanValue(sender?.email ?? context.senderEmail),
  };

  const replaceToken = (match, rawKey) => {
    const canonical = TOKEN_ALIASES[String(rawKey).toLowerCase()];
    if (!canonical) return match;
    return values[canonical];
  };

  return source
    .replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, replaceToken)
    .replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, replaceToken)
    .replace(/%([a-zA-Z_][a-zA-Z0-9_]*)%/g, replaceToken);
}

export { TOKEN_ALIASES };
