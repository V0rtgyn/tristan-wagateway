import express from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { db, recordPlanHistory } from '../db.js';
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
import { assert, httpError, isValidEmail, nowIso, uid } from '../utils.js';

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.' },
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, error: 'Terlalu banyak pendaftaran dari jaringan ini. Coba lagi nanti.' },
});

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
  const ownerEmail = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const isOwner = Boolean(ownerEmail) && email === ownerEmail;

  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, plan, is_admin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, name, email, hash, isOwner ? 'business' : 'free', isOwner ? 1 : 0, createdAt);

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

  recordPlanHistory(id, null, isOwner ? 'business' : 'free', {
    source: isOwner ? 'owner' : 'signup',
    createdAt,
  });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  setAuthCookie(res, signToken(user));
  res.status(201).json({ ok: true, data: { user: publicUser(user) } });
});

router.post('/login', loginLimiter, async (req, res) => {
  await requireTurnstile(req);

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  assert(email && password, 400, 'Email dan kata sandi wajib diisi.');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) throw httpError(401, 'Email atau kata sandi salah.');

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) throw httpError(401, 'Email atau kata sandi salah.');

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

export default router;