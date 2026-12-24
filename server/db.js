import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { uid, randomToken, displayPhone } from './utils.js';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'tristan.db'));
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    window_start INTEGER NOT NULL,
    count INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS webhook_events (
    event_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    payload_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT NOT NULL,
    scope TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    state TEXT NOT NULL,
    response_status INTEGER,
    response_body TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (key, scope)
  );
  CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys(expires_at);
  CREATE TABLE IF NOT EXISTS wa_send_stats (
    day TEXT NOT NULL,
    signature_mode TEXT NOT NULL,
    status_class TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (day, signature_mode, status_class)
  );
  CREATE TABLE IF NOT EXISTS wa_send_policy_stats (
    day TEXT NOT NULL,
    policy TEXT NOT NULL,
    policy_source TEXT NOT NULL,
    signature_mode TEXT NOT NULL,
    status_class TEXT NOT NULL,
    count INTEGER NOT NULL,
    PRIMARY KEY (day, policy, policy_source, signature_mode, status_class)
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS user_twofa (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    pending_secret TEXT,
    pending_at INTEGER,
    secret TEXT,
    enabled_at TEXT
  );

  CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT,
    status TEXT NOT NULL DEFAULT 'disconnected',
    token TEXT NOT NULL UNIQUE,
    webhook_url TEXT,
    webhook_secret TEXT,
    connected_at TEXT,
    last_seen TEXT,
    signature_mode TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled',
    total INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    delay INTEGER NOT NULL DEFAULT 5,
    scheduled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT,
    campaign_id TEXT,
    direction TEXT NOT NULL DEFAULT 'out',
    type TEXT NOT NULL DEFAULT 'text',
    to_jid TEXT NOT NULL,
    to_name TEXT,
    body TEXT,
    media_url TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled',
    error TEXT,
    wa_message_id TEXT,
    scheduled_at TEXT,
    sent_at TEXT,
    attempts INTEGER NOT NULL DEFAULT 0,
    ocr_text TEXT,
    ocr_amount INTEGER,
    sender_jid TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    body TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'umum',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    city TEXT,
    tags TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    UNIQUE (user_id, phone)
  );

  CREATE TABLE IF NOT EXISTS auto_replies (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    keyword TEXT NOT NULL,
    match_type TEXT NOT NULL DEFAULT 'contains',
    response TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS plan_history (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_plan TEXT,
    to_plan TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'system',
    changed_by TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id TEXT NOT NULL UNIQUE,
    plan TEXT NOT NULL,
    months INTEGER NOT NULL DEFAULT 1,
    amount INTEGER NOT NULL,
    fee INTEGER NOT NULL DEFAULT 0,
    net_amount INTEGER,
    currency TEXT NOT NULL DEFAULT 'IDR',
    pay_method TEXT NOT NULL,
    bank_code TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    provider TEXT NOT NULL DEFAULT 'suipay',
    suipay_status TEXT,
    tristanpay_status TEXT,
    order_status INTEGER,
    transaction_id TEXT,
    merchant_order_id TEXT,
    qris_content TEXT,
    payment_link TEXT,
    actions TEXT,
    customer_name TEXT,
    customer_email TEXT,
    customer_phone TEXT,
    paid_at TEXT,
    notes TEXT,
    raw_response TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE TABLE IF NOT EXISTS pelanggan (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    nama_lengkap TEXT NOT NULL,
    nomor_whatsapp TEXT NOT NULL,
    paket TEXT NOT NULL,
    harga INTEGER NOT NULL,
    alamat TEXT,
    status TEXT NOT NULL DEFAULT 'aktif',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE INDEX IF NOT EXISTS idx_pelanggan_user ON pelanggan(user_id);
  CREATE INDEX IF NOT EXISTS idx_pelanggan_phone ON pelanggan(nomor_whatsapp);
  CREATE INDEX IF NOT EXISTS idx_pelanggan_status ON pelanggan(status);

  CREATE TABLE IF NOT EXISTS pengeluaran (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id TEXT,
    message_id TEXT UNIQUE,
    tanggal TEXT NOT NULL,
    bulan TEXT NOT NULL,
    keterangan TEXT,
    nominal INTEGER NOT NULL DEFAULT 0,
    sumber TEXT NOT NULL DEFAULT 'ocr',
    media_url TEXT,
    ocr_text TEXT,
    wa_id TEXT,
    media_key TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
  );

  CREATE INDEX IF NOT EXISTS idx_pengeluaran_user_bulan ON pengeluaran(user_id, bulan);
  CREATE INDEX IF NOT EXISTS idx_pengeluaran_message ON pengeluaran(message_id);

  CREATE INDEX IF NOT EXISTS idx_messages_user_created ON messages(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_device_created ON messages(device_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_messages_status_schedule ON messages(status, scheduled_at);
  CREATE INDEX IF NOT EXISTS idx_messages_campaign ON messages(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
  CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id, name);
  CREATE INDEX IF NOT EXISTS idx_autoreplies_device ON auto_replies(device_id);
  CREATE INDEX IF NOT EXISTS idx_plan_history_user ON plan_history(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_plan_history_created ON plan_history(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at DESC);
`);

// Migrasi ringan untuk database lama yang belum memiliki kolom admin.
const userColumns = db.prepare('PRAGMA table_info(users)').all();
if (!userColumns.some((column) => column.name === 'is_admin')) {
  db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
}
if (!userColumns.some((column) => column.name === 'token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}
if (!userColumns.some((column) => column.name === 'is_demo')) {
  db.exec('ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
}
db.prepare("UPDATE users SET is_demo = 1 WHERE id = 'usr_demo_tristan'").run();
if (!userColumns.some((column) => column.name === 'plan_expires_at')) {
  db.exec('ALTER TABLE users ADD COLUMN plan_expires_at TEXT');
}

// Saklar bertahap signature /send (B-29/W-01) per perangkat:
// NULL = ikut kebijakan global, atau off | warn | enforce.
const deviceColumns = db.prepare('PRAGMA table_info(devices)').all();
if (!deviceColumns.some((column) => column.name === 'signature_mode')) {
  db.exec('ALTER TABLE devices ADD COLUMN signature_mode TEXT');
}

// Migrasi kolom attempts di tabel messages untuk penundaan berulang saat
// WhatsApp membatasi laju (429/flood); pesan ditunda, bukan digagalkan.
const messageColumns = db.prepare('PRAGMA table_info(messages)').all();
if (!messageColumns.some((column) => column.name === 'attempts')) {
  db.exec('ALTER TABLE messages ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0');
}
// Kolom OCR untuk bukti transfer: teks mentah hasil OCR dan nominal tebakan.
if (!messageColumns.some((column) => column.name === 'ocr_text')) {
  db.exec('ALTER TABLE messages ADD COLUMN ocr_text TEXT');
}
if (!messageColumns.some((column) => column.name === 'ocr_amount')) {
  db.exec('ALTER TABLE messages ADD COLUMN ocr_amount INTEGER');
}
// Baris tabel pengeluaran (JSON) hasil pembacaan foto berbentuk tabel: satu
// foto bisa memuat banyak baris kredit.
if (!messageColumns.some((column) => column.name === 'ocr_rows')) {
  db.exec('ALTER TABLE messages ADD COLUMN ocr_rows TEXT');
}
// JID pengirim di grup (peserta), agar nama pembayar bisa dipasangkan walau
// push name berubah. Untuk obrolan pribadi nilainya sama dengan JID lawan.
if (!messageColumns.some((column) => column.name === 'sender_jid')) {
  db.exec('ALTER TABLE messages ADD COLUMN sender_jid TEXT');
}

// Dedup lintas perangkat: satu media WhatsApp punya wa_id sama walau diterima
// beberapa perangkat, sehingga pengeluaran tidak tercatat dua kali.
const expenseColumns = db.prepare('PRAGMA table_info(pengeluaran)').all();
if (!expenseColumns.some((column) => column.name === 'wa_id')) {
  db.exec('ALTER TABLE pengeluaran ADD COLUMN wa_id TEXT');
}
// Kunci dedup isi media (hash file): foto yang sama bisa dikirim ulang atau
// diterima perangkat lain dengan ID media berbeda.
if (!expenseColumns.some((column) => column.name === 'media_key')) {
  db.exec('ALTER TABLE pengeluaran ADD COLUMN media_key TEXT');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_pengeluaran_wa ON pengeluaran(wa_id) WHERE wa_id IS NOT NULL');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_pengeluaran_media ON pengeluaran(media_key) WHERE media_key IS NOT NULL');

// Migrasi kolom kontak untuk placeholder email/kota (data pelanggan).
const contactColumns = db.prepare('PRAGMA table_info(contacts)').all();
if (!contactColumns.some((column) => column.name === 'email')) {
  db.exec('ALTER TABLE contacts ADD COLUMN email TEXT');
}
if (!contactColumns.some((column) => column.name === 'city')) {
  db.exec('ALTER TABLE contacts ADD COLUMN city TEXT');
}

// Migrasi kolom provider dan status gateway baru.
const paymentColumns = db.prepare('PRAGMA table_info(payments)').all();
if (!paymentColumns.some((column) => column.name === 'provider')) {
  db.exec("ALTER TABLE payments ADD COLUMN provider TEXT NOT NULL DEFAULT 'suipay'");
}
if (!paymentColumns.some((column) => column.name === 'tristanpay_status')) {
  db.exec('ALTER TABLE payments ADD COLUMN tristanpay_status TEXT');
}

// Bootstrap pemilik platform: OWNER_EMAIL hanya dipromosikan selama belum ada
// admin sama sekali. Email bisa diganti tanpa verifikasi, jadi setelah owner
// ada, admin tambahan hanya lewat aksi DB eksplisit.
const ownerEmail = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
if (ownerEmail && !db.prepare('SELECT 1 FROM users WHERE is_admin = 1').get()) {
  db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run(ownerEmail);
}

// Pesan yang sedang dikirim saat server mati akan diulang setelah restart.
db.prepare("UPDATE messages SET status = 'scheduled' WHERE status = 'sending'").run();

const demoSeeded = db.prepare('SELECT COUNT(*) AS count FROM users').get().count > 0;

// Data demo hanya untuk pengembangan lokal: harus diaktifkan eksplisit dan
// tidak pernah dibuat di produksi. Sejak Fase 3.3 server menolak start.
if (process.env.SEED_DEMO === 'true' && process.env.NODE_ENV === 'production') {
  throw new Error('[tristan] SEED_DEMO=true ditolak saat NODE_ENV=production; matikan SEED_DEMO.');
}
if (!demoSeeded && process.env.SEED_DEMO === 'true') {
  seedDemo();
}

// Akun demo bawaan tidak dihitung sebagai pelanggan pada laporan keuangan.
db.prepare("UPDATE users SET is_demo = 1 WHERE id = 'usr_demo_tristan'").run();

// Riwayat paket dipakai untuk laporan keuangan owner. Database lama belum
// memiliki catatan perubahan, jadi paket saat ini dicatat sebagai titik awal.
function ensurePlanHistory() {
  const users = db
    .prepare(`
      SELECT u.id, u.plan, u.is_admin, u.created_at
      FROM users u
      WHERE NOT EXISTS (SELECT 1 FROM plan_history ph WHERE ph.user_id = u.id)
    `)
    .all();
  if (!users.length) return;

  const insert = db.prepare(`
    INSERT INTO plan_history (id, user_id, from_plan, to_plan, source, changed_by, created_at)
    VALUES (?, ?, NULL, ?, ?, NULL, ?)
  `);
  db.transaction(() => {
    for (const user of users) {
      insert.run(
        uid('plh'),
        user.id,
        user.plan,
        user.is_admin ? 'owner' : 'awal',
        user.created_at,
      );
    }
  })();
}

ensurePlanHistory();

export function recordPlanHistory(
  userId,
  fromPlan,
  toPlan,
  { source = 'system', changedBy = null, createdAt = null } = {},
) {
  db.prepare(`
    INSERT INTO plan_history (id, user_id, from_plan, to_plan, source, changed_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid('plh'),
    userId,
    fromPlan || null,
    toPlan,
    source,
    changedBy,
    createdAt || new Date().toISOString(),
  );
}

function seedDemo() {
  const now = Date.now();
  const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString();
  const daysAgo = (days, hour = 10, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const demoUserId = 'usr_demo_tristan';
  const csDeviceId = 'dev_demo_cs';
  const mktDeviceId = 'dev_demo_marketing';
  const promoCampaignId = 'cmp_demo_promo';
  const followUpCampaignId = 'cmp_demo_followup';
  // Kata sandi dan token acak tiap seed; tidak ada kredensial tetap di kode.
  const demoPassword = randomToken('demo');

  const templates = [
    {
      id: 'tpl_demo_welcome',
      name: 'Sambutan Pelanggan Baru',
      category: 'sapaan',
      body: 'Halo Kak {{nama}}! Terima kasih sudah menghubungi *Tristan Store*. Ada yang bisa kami bantu hari ini?',
    },
    {
      id: 'tpl_demo_otp',
      name: 'Kode Verifikasi OTP',
      category: 'transaksi',
      body: 'Kode verifikasi Anda adalah *{{otp}}*. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.',
    },
    {
      id: 'tpl_demo_promo',
      name: 'Promo Akhir Tahun',
      category: 'promo',
      body: 'Kak {{nama}}, promo akhir tahun sudah dimulai! Diskon 25% untuk semua produk, hanya sampai 31 Desember. Balas *PROMO* untuk katalog lengkap.',
    },
  ];

  const contacts = [
    ['Budi Santoso', '6281211112222', 'pelanggan,vip'],
    ['Siti Rahmawati', '6281333334444', 'pelanggan'],
    ['Andi Pratama', '6281555556666', 'leads'],
    ['Dewi Lestari', '6281777778888', 'pelanggan,vip'],
    ['Rizky Maulana', '6281999990000', 'leads'],
    ['Nadia Putri', '6282212345678', 'pelanggan'],
    ['Fajar Nugroho', '6285712345678', 'leads'],
    ['Maya Anggraini', '6287812345678', 'pelanggan'],
  ].map(([name, phone, tags]) => ({
    id: uid('con'),
    name,
    phone,
    tags,
  }));

  const textSamples = [
    'Halo Kak, pesanan Anda sudah kami kemas dan siap dikirim hari ini. Terima kasih sudah berbelanja!',
    'Pengingat: pembayaran invoice INV-2026-0117 jatuh tempo besok ya Kak.',
    'Hai! Produk yang Kakak tanyakan sudah restock. Mau kami bantu proses pesanannya?',
    'Terima kasih sudah menghubungi Tristan Store. Ada lagi yang bisa kami bantu?',
    'Kak, ongkir ke alamat tersebut Rp18.000 dengan estimasi 2-3 hari kerja.',
    'Selamat! Kakak terpilih mendapatkan voucher belanja Rp50.000. Berlaku sampai akhir bulan ini.',
    'Pesanan dengan nomor TRX-88213 sudah diterima. Terima kasih atas kepercayaan Kakak.',
  ];

  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertDevice = db.prepare(`
    INSERT INTO devices (id, user_id, name, phone, status, token, webhook_url, webhook_secret, connected_at, last_seen, created_at)
    VALUES (@id, @user_id, @name, @phone, @status, @token, @webhook_url, @webhook_secret, @connected_at, @last_seen, @created_at)
  `);
  const insertCampaign = db.prepare(`
    INSERT INTO campaigns (id, user_id, device_id, name, message, status, total, sent, failed, delay, scheduled_at, created_at)
    VALUES (@id, @user_id, @device_id, @name, @message, @status, @total, @sent, @failed, @delay, @scheduled_at, @created_at)
  `);
  const insertMessage = db.prepare(`
    INSERT INTO messages (id, user_id, device_id, campaign_id, direction, type, to_jid, to_name, body, media_url, status, error, wa_message_id, scheduled_at, sent_at, created_at)
    VALUES (@id, @user_id, @device_id, @campaign_id, @direction, @type, @to_jid, @to_name, @body, @media_url, @status, @error, @wa_message_id, @scheduled_at, @sent_at, @created_at)
  `);
  const insertTemplate = db.prepare(
    'INSERT INTO templates (id, user_id, name, body, category, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertContact = db.prepare(
    'INSERT INTO contacts (id, user_id, name, phone, tags, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertAutoReply = db.prepare(`
    INSERT INTO auto_replies (id, user_id, device_id, keyword, match_type, response, enabled, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const seed = db.transaction(() => {
    insertUser.run(
      demoUserId,
      'Tristan Demo',
      'demo@tristan.id',
      bcrypt.hashSync(demoPassword, 10),
      'pro',
      daysAgo(24),
    );

    insertDevice.run({
      id: csDeviceId,
      user_id: demoUserId,
      name: 'CS Utama',
      phone: '6281234567890',
      status: 'disconnected',
      token: randomToken(),
      webhook_url: '',
      webhook_secret: randomToken('whsec'),
      connected_at: null,
      last_seen: daysAgo(0, 9, 12),
      created_at: daysAgo(21),
    });

    insertDevice.run({
      id: mktDeviceId,
      user_id: demoUserId,
      name: 'Marketing',
      phone: '6289876543210',
      status: 'disconnected',
      token: randomToken(),
      webhook_url: '',
      webhook_secret: randomToken('whsec'),
      connected_at: null,
      last_seen: daysAgo(2, 16, 40),
      created_at: daysAgo(14),
    });

    for (const contact of contacts) {
      insertContact.run(contact.id, demoUserId, contact.name, contact.phone, contact.tags, daysAgo(10));
    }

    for (const template of templates) {
      insertTemplate.run(uid('tpl'), demoUserId, template.name, template.body, template.category, daysAgo(8));
    }

    for (const contact of contacts.slice(0, 4)) {
      insertMessage.run({
        id: uid('msg'),
        user_id: demoUserId,
        device_id: csDeviceId,
        campaign_id: promoCampaignId,
        direction: 'out',
        type: 'text',
        to_jid: `${contact.phone}@s.whatsapp.net`,
        to_name: contact.name,
        body: `Kak ${contact.name.split(' ')[0]}, promo akhir tahun sudah dimulai! Diskon 25% untuk semua produk.`,
        media_url: null,
        status: 'sent',
        error: null,
        wa_message_id: `WA_DEMO_${uid('x')}`,
        scheduled_at: daysAgo(2, 10, 0),
        sent_at: daysAgo(2, 10, 1),
        created_at: daysAgo(2, 10, 0),
      });
    }

    const promoBodies = [
      'Halo Kak, promo akhir tahun sudah dimulai! Diskon 25% untuk semua produk, hanya sampai 31 Desember.',
      'Kak, stok terbatas untuk seri terbaru. Mau kami reservasi kan satu untuk Kakak?',
      'Terima kasih sudah berbelanja! Pesanan Kakak kami proses hari ini.',
    ];
    for (let i = 0; i < 12; i += 1) {
      const contact = contacts[i % contacts.length];
      const failed = i === 4 || i === 9;
      const time = daysAgo(2, 10, 1 + i * 2);
      insertMessage.run({
        id: uid('msg'),
        user_id: demoUserId,
        device_id: csDeviceId,
        campaign_id: promoCampaignId,
        direction: 'out',
        type: 'text',
        to_jid: `${contact.phone}@s.whatsapp.net`,
        to_name: contact.name,
        body: promoBodies[i % promoBodies.length],
        media_url: null,
        status: failed ? 'failed' : 'sent',
        error: failed ? 'Nomor tujuan tidak terdaftar di WhatsApp' : null,
        wa_message_id: failed ? null : `WA_DEMO_${uid('x')}`,
        scheduled_at: time,
        sent_at: failed ? null : time,
        created_at: time,
      });
    }
    insertCampaign.run({
      id: promoCampaignId,
      user_id: demoUserId,
      device_id: csDeviceId,
      name: 'Promo Akhir Tahun',
      message: promoBodies[0],
      status: 'done',
      total: 16,
      sent: 14,
      failed: 2,
      delay: 8,
      scheduled_at: daysAgo(2, 10, 0),
      created_at: daysAgo(3, 15, 20),
    });

    const futureBase = now + 2 * 24 * 60 * 60 * 1000;
    for (let i = 0; i < 12; i += 1) {
      const contact = contacts[i % contacts.length];
      const time = new Date(futureBase + i * 5 * 1000).toISOString();
      insertMessage.run({
        id: uid('msg'),
        user_id: demoUserId,
        device_id: mktDeviceId,
        campaign_id: followUpCampaignId,
        direction: 'out',
        type: 'text',
        to_jid: `${contact.phone}@s.whatsapp.net`,
        to_name: contact.name,
        body: `Halo Kak ${contact.name.split(' ')[0]}, apakah masih tertarik dengan produk yang Kakak lihat kemarin?`,
        media_url: null,
        status: 'scheduled',
        error: null,
        wa_message_id: null,
        scheduled_at: time,
        sent_at: null,
        created_at: iso(-60 * 60 * 1000),
      });
    }
    insertCampaign.run({
      id: followUpCampaignId,
      user_id: demoUserId,
      device_id: mktDeviceId,
      name: 'Follow-up Leads Desember',
      message: 'Halo Kak {{nama}}, apakah masih tertarik dengan produk yang Kakak lihat kemarin?',
      status: 'scheduled',
      total: 12,
      sent: 0,
      failed: 0,
      delay: 5,
      scheduled_at: new Date(futureBase).toISOString(),
      created_at: iso(-60 * 60 * 1000),
    });

    let counter = 0;
    for (let day = 0; day < 7; day += 1) {
      const messageCount = day === 0 ? 6 : 4 + (day % 3);
      for (let i = 0; i < messageCount; i += 1) {
        const contact = contacts[(day * 3 + i) % contacts.length];
        const failed = counter % 11 === 0 && counter !== 0;
        const time = daysAgo(day, 8 + i, (i * 7) % 60);
        insertMessage.run({
          id: uid('msg'),
          user_id: demoUserId,
          device_id: day % 2 === 0 ? csDeviceId : mktDeviceId,
          campaign_id: null,
          direction: 'out',
          type: 'text',
          to_jid: `${contact.phone}@s.whatsapp.net`,
          to_name: contact.name,
          body: textSamples[counter % textSamples.length],
          media_url: null,
          status: failed ? 'failed' : 'sent',
          error: failed ? 'Perangkat terputus saat pengiriman' : null,
          wa_message_id: failed ? null : `WA_DEMO_${uid('x')}`,
          scheduled_at: time,
          sent_at: failed ? null : time,
          created_at: time,
        });
        counter += 1;
      }
    }

    insertMessage.run({
      id: uid('msg'),
      user_id: demoUserId,
      device_id: csDeviceId,
      campaign_id: null,
      direction: 'in',
      type: 'text',
      to_jid: '6281211112222@s.whatsapp.net',
      to_name: 'Budi Santoso',
      body: 'Halo, produk yang saya pesan kemarin sudah dikirim belum ya?',
      media_url: null,
      status: 'received',
      error: null,
      wa_message_id: `WA_DEMO_${uid('x')}`,
      scheduled_at: null,
      sent_at: null,
      created_at: iso(-52 * 60 * 1000),
    });

    insertMessage.run({
      id: uid('msg'),
      user_id: demoUserId,
      device_id: csDeviceId,
      campaign_id: null,
      direction: 'in',
      type: 'text',
      to_jid: '6281333334444@s.whatsapp.net',
      to_name: 'Siti Rahmawati',
      body: 'Kak, mau tanya harga yang varian warna biru dong.',
      media_url: null,
      status: 'received',
      error: null,
      wa_message_id: `WA_DEMO_${uid('x')}`,
      scheduled_at: null,
      sent_at: null,
      created_at: iso(-2 * 60 * 60 * 1000),
    });

    insertAutoReply.run(
      `ar_${uid('x')}`,
      demoUserId,
      csDeviceId,
      'harga',
      'contains',
      'Halo Kak! Untuk daftar harga terbaru, silakan cek katalog kami di https://tristan.id/katalog. Ada yang bisa kami bantu?',
      1,
      daysAgo(6),
    );
    insertAutoReply.run(
      `ar_${uid('x')}`,
      demoUserId,
      csDeviceId,
      'jam buka',
      'contains',
      'Kami buka setiap Senin–Sabtu, pukul 09.00–18.00 WIB. Terima kasih sudah menghubungi Tristan Store!',
      1,
      daysAgo(6),
    );
    insertAutoReply.run(
      `ar_${uid('x')}`,
      demoUserId,
      mktDeviceId,
      'promo',
      'starts_with',
      'Promo aktif bulan ini: diskon 25% + gratis ongkir min. belanja Rp150.000. Balas *PROMO* untuk info lengkap.',
      1,
      daysAgo(4),
    );
  });

  seed();
  console.log(`[tristan] Data demo dibuat → login: demo@tristan.id / ${demoPassword}`);
}

/** Pembatas laju persisten di SQLite (fixed window). */
export function hitRateLimit(key, max, windowMs) {
  const t = Date.now();
  const row = db.prepare(`
    INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN window_start <= ? THEN 1 ELSE count + 1 END,
      window_start = CASE WHEN window_start <= ? THEN ? ELSE window_start END
    RETURNING window_start, count`).get(key, t, t - windowMs, t - windowMs, t);
  if (row.count === 1 && Math.random() < 0.01) {
    db.prepare('DELETE FROM rate_limits WHERE window_start < ?').run(t - 24 * 3600_000);
  }
  const reset = row.window_start + windowMs;
  return { allowed: row.count <= max, remaining: Math.max(0, max - row.count), retryAfter: Math.max(0, Math.ceil((reset - t) / 1000)), reset };
}

/** Klaim event webhook; false bila sudah pernah diproses (replay). */
export function claimWebhookEvent(eventId, provider, payloadHash) {
  const t = Date.now();
  const res = db.prepare(
    `INSERT INTO webhook_events (event_id, provider, received_at, payload_hash)
     VALUES (?, ?, ?, ?) ON CONFLICT(event_id) DO NOTHING`,
  ).run(String(eventId), String(provider), t, String(payloadHash));
  if (Math.random() < 0.01) {
    db.prepare('DELETE FROM webhook_events WHERE received_at < ?').run(t - 7 * 86400_000);
  }
  return res.changes === 1;
}

export function releaseWebhookEvent(eventId) {
  db.prepare('DELETE FROM webhook_events WHERE event_id = ?').run(String(eventId));
}

export { db, displayPhone };