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
      .prepare(`SELECT name, phone FROM contacts WHERE user_id = ? AND phone IN (${placeholders})`)
      .all(userId, ...phones);
    const namesByPhone = new Map(contacts.map((contact) => [contact.phone, contact.name]));
    for (const recipient of byJid.values()) {
      if (!recipient.name && recipient.phone && namesByPhone.has(recipient.phone)) {
        recipient.name = namesByPhone.get(recipient.phone);
      }
    }
  }

  return [...byJid.values()].map((recipient) => ({
    ...recipient,
    name: recipient.name || (recipient.jid.endsWith('@g.us') ? 'Grup WhatsApp' : null),
  }));
}

export function renderTemplate(text, recipient) {
  const firstName = recipient.name ? recipient.name.split(' ')[0] : 'Kak';
  return String(text)
    .replaceAll('{{nama}}', firstName)
    .replaceAll('{{name}}', firstName)
    .replaceAll('{{phone}}', recipient.phone || '');
}