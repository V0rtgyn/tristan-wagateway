import express from 'express';
import bcrypt from 'bcryptjs';
import { db, hitRateLimit, recordPlanHistory } from '../db.js';
import {
  clearAuthCookie,
  publicUser,
  readSessionUserId,
  requireAuth,
  revokeSessions,
  setAuthCookie,
  signToken,
} from '../auth.js';
import { requireTurnstile } from '../turnstile.js';
import QRCode from 'qrcode';
import { generateSecret, otpauthUrl, verifyTotp } from '../totp.js';
import { assert, httpError, isValidEmail, nowIso, uid } from '../utils.js';

function twofaRow(userId) {
  return db.prepare('SELECT * FROM user_twofa WHERE user_id = ?').get(userId) || null;
}

const router = express.Router();

function persistentLimiter(name, max, windowMs, keyOf) {
  return (req, res, next) => {
    const key = `${name}:${keyOf ? keyOf(req) : (req.ip || 'local')}`;
    if (hitRateLimit(key, max, windowMs).allowed) return next();
    return res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
  };
}
const loginLimiter = persistentLimiter('login:ip', 30, 15 * 60 * 1000);
const loginAccountLimiter = persistentLimiter('login:acct', 10, 15 * 60 * 1000,
  (req) => String(req.body?.email || '').trim().toLowerCase());
const registerLimiter = persistentLimiter('register:ip', 15, 60 * 60 * 1000);

router.post('/register', registerLimiter, async (req, res) => {
  await requireTurnstile(req);

  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  assert(name.length >= 2, 400, 'Nama minimal 2 karakter.', { name: 'Nama minimal 2 karakter.' });
  assert(name.length <= 80, 400, 'Nama terlalu panjang.', { name: 'Maksimal 80 karakter.' });
  assert(isValidEmail(email), 400, 'Format email tidak valid.', { email: 'Format email tidak valid.' });
  assert(password.length >= 8, 400, 'Kata sandi minimal 8 karakter.', {
    password: 'Kata sandi minimal 8 karakter.',
  });

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) throw httpError(409, 'Email sudah terdaftar. Silakan masuk.', { email: 'Email sudah terdaftar.' });

  const id = uid('usr');
  const createdAt = nowIso();
  const hash = await bcrypt.hash(password, 10);

  // Tidak ada promosi admin saat daftar: email belum terverifikasi.
  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, plan, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, name, email, hash, 'free', 0, createdAt);

  db.prepare(
    'INSERT INTO templates (id, user_id, name, body, category, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    uid('tpl'),
    id,
    'Sapaan Pelanggan',
    'Halo Kak {{nama}}! Terima kasih sudah menghubungi kami. Ada yang bisa dibantu?',
    'sapaan',
    createdAt,
  );

  recordPlanHistory(id, null, 'free', { source: 'signup', createdAt });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  setAuthCookie(res, signToken(user));
  res.status(201).json({ ok: true, data: { user: publicUser(user) } });
});

router.post('/login', loginLimiter, loginAccountLimiter, async (req, res) => {
  await requireTurnstile(req);

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  assert(email && password, 400, 'Email dan kata sandi wajib diisi.');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) throw httpError(401, 'Email atau kata sandi salah.');

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw httpError(401, 'Email atau kata sandi salah.');

  const tfa = twofaRow(user.id);
  if (tfa?.secret) {
    const code = String(req.body?.twofa_code || '').replace(/\s+/g, '');
    if (!code) {
      throw httpError(401, 'Masukkan kode 6 digit dari aplikasi authenticator.', {
        twofa_code: 'Kode 2FA diperlukan.',
      });
    }
    if (!verifyTotp(tfa.secret, code)) {
      throw httpError(401, 'Kode 2FA salah atau kedaluwarsa.', {
        twofa_code: 'Kode tidak valid. Coba kode terbaru.',
      });
    }
  }

  setAuthCookie(res, signToken(user));
  res.json({ ok: true, data: { user: publicUser(user) } });
});

router.post('/logout', (req, res) => {
  const userId = readSessionUserId(req);
  if (userId) revokeSessions(userId);
  clearAuthCookie(res);
  res.json({ ok: true, data: { message: 'Berhasil keluar.' } });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ ok: true, data: { user: publicUser(req.user) } });
});

router.patch('/profile', requireAuth, (req, res) => {
  const name = String(req.body?.name ?? req.user.name).trim();
  const email = String(req.body?.email ?? req.user.email).trim().toLowerCase();

  assert(name.length >= 2, 400, 'Nama minimal 2 karakter.', { name: 'Nama minimal 2 karakter.' });
  assert(isValidEmail(email), 400, 'Format email tidak valid.', { email: 'Format email tidak valid.' });

  const duplicate = db
    .prepare('SELECT id FROM users WHERE email = ? AND id <> ?')
    .get(email, req.user.id);
  if (duplicate) throw httpError(409, 'Email sudah digunakan akun lain.', { email: 'Email sudah digunakan.' });

  db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(name, email, req.user.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, data: { user: publicUser(user) } });
});

router.post('/password', requireAuth, async (req, res) => {
  const current = String(req.body?.current_password || '');
  const next = String(req.body?.new_password || '');
  assert(current, 400, 'Kata sandi saat ini wajib diisi.');
  assert(next.length >= 8, 400, 'Kata sandi baru minimal 8 karakter.', {
    new_password: 'Minimal 8 karakter.',
  });

  const valid = await bcrypt.compare(current, req.user.password_hash);
  if (!valid) throw httpError(400, 'Kata sandi saat ini tidak sesuai.', {
    current_password: 'Kata sandi tidak sesuai.',
  });

  const hash = await bcrypt.hash(next, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id);
  // Sesi lain (mis. cookie yang dicuri) gugur; sesi ini diberi token baru.
  revokeSessions(req.user.id);
  setAuthCookie(res, signToken(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)));
  res.json({ ok: true, data: { message: 'Kata sandi berhasil diperbarui.' } });
});

// ---- 2FA (TOTP) ----
router.get('/2fa', requireAuth, (req, res) => {
  const row = twofaRow(req.user.id);
  res.json({
    ok: true,
    data: {
      enabled: Boolean(row?.secret),
      pending: Boolean(row?.pending_secret),
      enabled_at: row?.enabled_at || null,
    },
  });
});

router.post('/2fa/start', requireAuth, async (req, res) => {
  const row = twofaRow(req.user.id);
  if (row?.secret) throw httpError(409, '2FA sudah aktif. Nonaktifkan terlebih dahulu untuk mendaftar ulang.');
  const secret = generateSecret();
  db.prepare(
    `INSERT INTO user_twofa (user_id, pending_secret, pending_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET pending_secret = excluded.pending_secret, pending_at = excluded.pending_at`,
  ).run(req.user.id, secret, Date.now());
  const url = otpauthUrl(secret, req.user.email);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });
  res.json({ ok: true, data: { secret, otpauth_url: url, qr } });
});

router.post('/2fa/verify', requireAuth, (req, res) => {
  const row = twofaRow(req.user.id);
  if (row?.secret) throw httpError(409, '2FA sudah aktif.');
  if (!row?.pending_secret) throw httpError(400, 'Mulai pendaftaran 2FA terlebih dahulu.');
  const code = String(req.body?.code || '').replace(/\s+/g, '');
  if (!verifyTotp(row.pending_secret, code)) {
    throw httpError(400, 'Kode tidak valid. Periksa waktu perangkat lalu coba lagi.', {
      code: 'Kode tidak valid.',
    });
  }
  db.prepare(
    'UPDATE user_twofa SET secret = pending_secret, pending_secret = NULL, pending_at = NULL, enabled_at = ? WHERE user_id = ?',
  ).run(nowIso(), req.user.id);
  res.json({ ok: true, data: { enabled: true, message: '2FA berhasil diaktifkan.' } });
});

router.post('/2fa/disable', requireAuth, async (req, res) => {
  const row = twofaRow(req.user.id);
  if (!row?.secret) throw httpError(400, '2FA belum aktif.');
  const password = String(req.body?.password || '');
  assert(password, 400, 'Kata sandi wajib diisi untuk menonaktifkan 2FA.', { password: 'Wajib diisi.' });
  const valid = await bcrypt.compare(password, req.user.password_hash);
  if (!valid) throw httpError(400, 'Kata sandi tidak sesuai.', { password: 'Kata sandi tidak sesuai.' });
  if (req.user.is_admin) {
    throw httpError(403, 'Akun admin wajib memakai 2FA dan tidak dapat menonaktifkannya.');
  }
  db.prepare('DELETE FROM user_twofa WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true, data: { enabled: false, message: '2FA telah dinonaktifkan.' } });
});

export default router;