/**
 * Provisioning akun integrasi WhatsApp Gateway untuk layanan internal Tristan.
 *
 * Membuat satu pengguna + satu perangkat per layanan sehingga token, kredensial,
 * webhook, dan laporan pesan terpisah antar layanan:
 *   - Tristan Billing   (billing.tristan.center)
 *   - Tristan Hosting   (www.tristan.web.id)
 *   - Tristan Hydro     (hydro.tristan.center)
 *   - TristanPay        (pay.tristan.center)
 *
 * Skrip aman dijalankan berulang: pengguna dan perangkat dicari berdasarkan
 * email/nama, token lama dipakai ulang. Webhook masuk hanya disetel bila
 * perangkat belum punya URL (nilai yang sudah diatur dari dashboard menang).
 *
 * Jalankan di server gateway:
 *   node --env-file=.env scripts/provision-integrations.mjs
 *
 * Hasil:
 *   data/integration-env/<layanan>.env  — potongan .env siap tempel (0600)
 *   data/integration-credentials.txt    — email, kata sandi, token (0600)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const dirname = path.dirname(fileURLToPath(import.meta.url));
process.env.DATA_DIR = process.env.DATA_DIR || path.join(dirname, '..', 'data');

const { db } = await import('../server/db.js');
const { randomToken, nowIso } = await import('../server/utils.js');

const DATA_DIR = path.resolve(process.env.DATA_DIR);
// Kredensial hasil provisioning TIDAK ditulis ke dalam folder aplikasi (B-11).
// Default ke direktori rahasia di luar repo; dapat dialihkan lewat env.
const SECRETS_DIR = path.resolve(
  process.env.TRISTAN_SECRETS_DIR || '/root/.tristan-secrets/wagateway',
);
const ENV_DIR = path.join(SECRETS_DIR, 'integration-env');
const CREDENTIALS = path.join(SECRETS_DIR, 'integration-credentials.txt');

const PUBLIC_BASE = String(process.env.PUBLIC_URL || 'https://wagateway.tristan.center').replace(/\/+$/, '');
const OWNER_NOTES = 'Hubungkan perangkat lewat dashboard (QR/pairing code) sebelum mengirim pesan.';

const SERVICES = [
  {
    key: 'billing',
    email: 'billing@tristan.center',
    name: 'Tristan Billing',
    device: 'Notifikasi Billing',
    // Balasan pelanggan masuk ke webhook tiket Billing.
    webhookUrl: 'https://billing.tristan.center/webhook/tristan',
  },
  {
    key: 'hosting',
    email: 'hosting@tristan.center',
    name: 'Tristan Hosting',
    device: 'Notifikasi Hosting',
    webhookUrl: 'https://www.tristan.web.id/api/webhooks/tristan',
  },
  {
    key: 'hydro',
    email: 'hydro@tristan.center',
    name: 'Tristan Hydro',
    device: 'Notifikasi Hydro',
    webhookUrl: null,
  },
  {
    key: 'pay',
    email: 'pay@tristan.center',
    name: 'TristanPay',
    device: 'Notifikasi Pay',
    webhookUrl: null,
  },
];

function findUser(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
}

function createUser(service) {
  const id = `usr_${randomToken('').replace(/[_-]/g, '').slice(0, 16)}`;
  const password = randomToken('twg');
  const passwordHash = bcrypt.hashSync(password, 10);
  // Paket enterprise + masa aktif 10 tahun: layanan internal, bukan pelanggan
  // berbayar, dan tidak boleh diturunkan oleh penyapu kedaluwarsa paket.
  const expires = new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString();
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, plan, plan_expires_at, is_admin, is_demo, created_at)
    VALUES (?, ?, ?, ?, 'enterprise', ?, 0, 0, ?)
  `).run(id, service.name, service.email, passwordHash, expires, nowIso());
  return findUser(service.email);
}

function findDevice(userId, name) {
  return db.prepare('SELECT * FROM devices WHERE user_id = ? AND name = ?').get(userId, name);
}

function createDevice(userId, service) {
  const id = `dev_${randomToken('').replace(/[_-]/g, '').slice(0, 16)}`;
  const token = randomToken('twg');
  const webhookSecret = randomToken('whsec');
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO devices (id, user_id, name, status, token, webhook_url, webhook_secret, created_at, last_seen)
    VALUES (?, ?, ?, 'disconnected', ?, ?, ?, ?, ?)
  `).run(id, userId, service.device, token, service.webhookUrl, webhookSecret, createdAt, createdAt);
  return findDevice(userId, service.device);
}

const results = [];

for (const service of SERVICES) {
  let user = findUser(service.email);
  const created = !user;
  if (!user) user = createUser(service);

  let device = findDevice(user.id, service.device);
  const deviceCreated = !device;
  if (!device) {
    device = createDevice(user.id, service);
  } else if (service.webhookUrl && !device.webhook_url) {
    // Setel webhook hanya bila belum diatur dari dashboard.
    db.prepare('UPDATE devices SET webhook_url = ? WHERE id = ?').run(service.webhookUrl, device.id);
    device = findDevice(user.id, service.device);
  }

  results.push({
    service: service.key,
    name: service.name,
    email: service.email,
    userId: user.id,
    created,
    device: {
      id: device.id,
      name: device.name,
      status: device.status,
      token: device.token,
      webhookUrl: device.webhook_url || null,
      webhookSecret: device.webhook_secret,
      created: deviceCreated,
    },
  });
}

fs.mkdirSync(SECRETS_DIR, { recursive: true, mode: 0o700 });
try { fs.chmodSync(SECRETS_DIR, 0o700); } catch { /* sudah benar */ }
fs.mkdirSync(ENV_DIR, { recursive: true, mode: 0o700 });

const envFor = (service, device) => `# Tristan WhatsApp Gateway (${service.name})
WAGATEWAY_BASE_URL=${PUBLIC_BASE}
WAGATEWAY_DEVICE_TOKEN=${device.token}
${device.webhookSecret ? `# Verifikasi webhook masuk (X-Tristan-Signature, HMAC-SHA256 body mentah)\nWAGATEWAY_WEBHOOK_SECRET=${device.webhookSecret}\n` : ''}`;

function writeSecret(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

for (const row of results) {
  writeSecret(path.join(ENV_DIR, `${row.service}.env`), envFor(row, row.device) + '\n');
}

const report = [
  'Kredensial WhatsApp Gateway untuk layanan Tristan',
  `Dibuat: ${new Date().toISOString()}`,
  `Gateway: ${PUBLIC_BASE}`,
  '',
  ...results.map((row) => [
    `[${row.name}]`,
    `email     : ${row.email}`,
    `perangkat : ${row.device.name} (${row.device.status})`,
    `device id : ${row.device.id}`,
    `token     : ${row.device.token}`,
    `webhook   : ${row.device.webhookUrl || '(tidak ada)'}`,
    `secret    : ${row.device.webhookSecret}`,
    '',
  ].join('\n')),
  OWNER_NOTES,
].join('\n');

writeSecret(CREDENTIALS, report);

console.log(JSON.stringify({
  ok: true,
  gateway: PUBLIC_BASE,
  envDir: ENV_DIR,
  credentials: CREDENTIALS,
  services: results.map((row) => ({
    service: row.service,
    email: row.email,
    userCreated: row.created,
    deviceId: row.device.id,
    deviceStatus: row.device.status,
    tokenPreview: `${row.device.token.slice(0, 8)}...`,
    webhookUrl: row.device.webhookUrl,
    deviceCreated: row.device.created,
  })),
  note: OWNER_NOTES,
}, null, 2));
