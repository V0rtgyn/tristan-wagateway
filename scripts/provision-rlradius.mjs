/**
 * Provisioning akun + perangkat WhatsApp Gateway untuk integrasi RLRADIUS.
 *
 * Membuat (atau memakai ulang) akun "Alinea Network" beserta satu perangkat,
 * lalu menuliskan kredensial ke data/integration-env/rlradius-alinea.env dan
 * data/rlradius-credentials.txt.
 *
 * Jalankan:
 *   node --env-file=.env scripts/provision-rlradius.mjs
 *
 * Variabel opsional:
 *   ALINEA_EMAIL        email login akun (default alinea@alineanetwork.id)
 *   ALINEA_PASSWORD     kata sandi tetap; bila diisi, akun yang sudah ada ikut direset
 *   ALINEA_NAME         nama akun (default "Alinea Network")
 *   ALINEA_DEVICE_NAME  nama perangkat (default "WhatsApp Alinea Network")
 *   PUBLIC_URL          URL publik gateway (default https://wagateway.tristan.center)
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
const CREDENTIALS = path.join(SECRETS_DIR, 'rlradius-credentials.txt');

const PUBLIC_BASE = String(process.env.PUBLIC_URL || 'https://wagateway.tristan.center').replace(/\/+$/, '');
const EMAIL = process.env.ALINEA_EMAIL || 'alinea@alineanetwork.id';
const USER_NAME = process.env.ALINEA_NAME || 'Alinea Network';
const DEVICE_NAME = process.env.ALINEA_DEVICE_NAME || 'WhatsApp Alinea Network';
const FIXED_PASSWORD = process.env.ALINEA_PASSWORD || null;

function findUser(email) {
  return db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
}

function createUser() {
  const id = `usr_${randomToken('').replace(/[_-]/g, '').slice(0, 16)}`;
  const password = FIXED_PASSWORD || randomToken('alinea');
  const passwordHash = bcrypt.hashSync(password, 10);
  // Akun layanan internal: enterprise + masa aktif 10 tahun.
  const expires = new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000).toISOString();
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, plan, plan_expires_at, is_admin, is_demo, created_at)
    VALUES (?, ?, ?, ?, 'enterprise', ?, 0, 0, ?)
  `).run(id, USER_NAME, EMAIL, passwordHash, expires, nowIso());
  return { user: findUser(EMAIL), password };
}

function findDevice(userId, name) {
  return db.prepare('SELECT * FROM devices WHERE user_id = ? AND name = ?').get(userId, name);
}

function createDevice(userId) {
  const id = `dev_${randomToken('').replace(/[_-]/g, '').slice(0, 16)}`;
  const token = randomToken('twg');
  const webhookSecret = randomToken('whsec');
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO devices (id, user_id, name, status, token, webhook_secret, created_at, last_seen)
    VALUES (?, ?, ?, 'disconnected', ?, ?, ?, ?)
  `).run(id, userId, DEVICE_NAME, token, webhookSecret, createdAt, createdAt);
  return findDevice(userId, DEVICE_NAME);
}

let user = findUser(EMAIL);
let password = null;
let userCreated = false;
if (!user) {
  const created = createUser();
  user = created.user;
  password = created.password;
  userCreated = true;
} else if (FIXED_PASSWORD) {
  // Akun sudah ada: reset kata sandi agar sesuai permintaan.
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    bcrypt.hashSync(FIXED_PASSWORD, 10),
    user.id,
  );
  password = FIXED_PASSWORD;
}

let device = findDevice(user.id, DEVICE_NAME);
let deviceCreated = false;
if (!device) {
  device = createDevice(user.id);
  deviceCreated = true;
}

fs.mkdirSync(SECRETS_DIR, { recursive: true, mode: 0o700 });
try { fs.chmodSync(SECRETS_DIR, 0o700); } catch { /* sudah benar */ }
fs.mkdirSync(ENV_DIR, { recursive: true, mode: 0o700 });

const envContent = `# RLRADIUS — Alinea Network (${PUBLIC_BASE})
RLRADIUS_GATEWAY_URL=${PUBLIC_BASE}
RLRADIUS_USER_EMAIL=${EMAIL}
RLRADIUS_DEVICE_ID=${device.id}
WAGATEWAY_BASE_URL=${PUBLIC_BASE}
WAGATEWAY_DEVICE_TOKEN=${device.token}
`;

function writeSecret(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content, { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

writeSecret(path.join(ENV_DIR, 'rlradius-alinea.env'), envContent);

const report = [
  'Kredensial RLRADIUS — Alinea Network',
  `Dibuat: ${new Date().toISOString()}`,
  `Gateway: ${PUBLIC_BASE}`,
  '',
  `[Akun]`,
  `email       : ${EMAIL}`,
  `password    : ${password || '(akun sudah ada — gunakan kata sandi lama)'}`,
  `nama        : ${user.name}`,
  `paket       : ${user.plan}`,
  '',
  `[Perangkat]`,
  `nama        : ${device.name}`,
  `device id   : ${device.id}`,
  `token API   : ${device.token}`,
  `webhook     : ${device.webhook_url || '(tidak ada)'}`,
  `secret      : ${device.webhook_secret}`,
  `status      : ${device.status}`,
  '',
  'Langkah berikutnya:',
  '1. Masuk dashboard gateway lalu hubungkan perangkat lewat QR/pairing code.',
  '2. Di panel RLRADIUS → WhatsApp → Setting → Vendor ON-PREMISE, isi:',
  `   - No. WhatsApp : <nomor yang akan dihubungkan>`,
  `   - Domain       : ${PUBLIC_BASE}`,
  `   - PORT HTTPS   : 443`,
  '3. Setelah perangkat terhubung, kirim pesan uji dari panel RLRADIUS.',
].join('\n');

writeSecret(CREDENTIALS, report + '\n');

console.log(JSON.stringify({
  ok: true,
  gateway: PUBLIC_BASE,
  envFile: path.join(ENV_DIR, 'rlradius-alinea.env'),
  credentials: CREDENTIALS,
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    plan: user.plan,
    created: userCreated,
    password: password || null,
  },
  device: {
    id: device.id,
    name: device.name,
    status: device.status,
    token: device.token,
    created: deviceCreated,
  },
  rlradiusPanel: {
    whatsappNumber: '(nomor yang dihubungkan)',
    domain: PUBLIC_BASE,
    httpsPort: 443,
  },
}, null, 2));
