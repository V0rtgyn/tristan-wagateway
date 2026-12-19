/**
 * Template pesan internal lintas lini bisnis.
 *
 * Template resmi: INVOICE_NEW, PAYMENT_PAID, SERVICE_SUSPENDED, SYSTEM_ALERT.
 * Placeholder memakai format `{{nama}}`; nilai diambil dari `vars`, lalu
 * `business_code`, `brand`, dan tanggal/waktu server.
 */

const BRAND = () => process.env.WA_BRAND_NAME || 'Tristan';

function rupiah(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  return `Rp${n.toLocaleString('id-ID')}`;
}

const TEMPLATES = {
  INVOICE_NEW: [
    '*{{brand}}*',
    '',
    'Tagihan baru telah diterbitkan.',
    'Nomor: {{invoice_no}}',
    'Layanan: {{service_name}}',
    'Jumlah: {{amount}}',
    'Jatuh tempo: {{due_date}}',
    '',
    'Bayar: {{pay_url}}',
  ],
  PAYMENT_PAID: [
    '*{{brand}}*',
    '',
    'Pembayaran diterima. Terima kasih!',
    'Nomor: {{invoice_no}}',
    'Jumlah: {{amount}}',
    'Waktu: {{paid_at}}',
    'Metode: {{pay_method}}',
    '',
    'Simpan pesan ini sebagai bukti pembayaran.',
  ],
  SERVICE_SUSPENDED: [
    '*{{brand}}*',
    '',
    'Layanan Anda ditangguhkan sementara.',
    'Layanan: {{service_name}}',
    'Alasan: {{reason}}',
    'Jatuh tempo: {{due_date}}',
    '',
    'Aktifkan kembali: {{pay_url}}',
  ],
  SYSTEM_ALERT: [
    '*{{brand}}*',
    '',
    'Peringatan sistem ({{severity}}).',
    'Sumber: {{source}}',
    'Pesan: {{message}}',
    'Waktu: {{at}}',
  ],
};

const ALIASES = {
  invoice_new: 'INVOICE_NEW',
  payment_paid: 'PAYMENT_PAID',
  service_suspended: 'SERVICE_SUSPENDED',
  system_alert: 'SYSTEM_ALERT',
};

export function templateNames() {
  return Object.keys(TEMPLATES);
}

export function renderTemplate(name, vars = {}) {
  const key = ALIASES[String(name || '').trim().toLowerCase()] || String(name || '').trim().toUpperCase();
  const lines = TEMPLATES[key];
  if (!lines) return null;
  const context = {
    brand: BRAND(),
    at: new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }),
    paid_at: new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }),
    severity: 'INFO',
    ...vars,
    amount: vars.amount != null ? rupiah(vars.amount) : (vars.amount_text || '-'),
  };
  context.business_code = vars.business_code || '';
  return lines
    .join('\n')
    .replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, keyName) => {
      const value = context[keyName];
      return value == null || value === '' ? '-' : String(value);
    })
    .trim();
}
