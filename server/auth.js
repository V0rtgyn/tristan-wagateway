import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { expireUserPlan } from './billing.js';
import { httpError } from './utils.js';

const JWT_SECRET = process.env.JWT_SECRET || 'tristan-whatsapp-gateway-dev-secret-change-me';
const COOKIE_NAME = 'twg_token';
const TOKEN_TTL = '7d';

export function signToken(user) {
  return jwt.sign({ sub: user.id }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    plan: user.plan,
    plan_expires_at: user.plan_expires_at || null,
    is_admin: Boolean(user.is_admin),
    created_at: user.created_at,
  };
}

function readJwt(req) {
  const cookieToken = req.cookies?.[COOKIE_NAME];
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

export function requireAuth(req, res, next) {
  const token = readJwt(req);
  if (!token) throw httpError(401, 'Silakan masuk terlebih dahulu.');
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const found = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!found) throw new Error('user not found');
    const user = expireUserPlan(found);
    req.user = user;
    next();
  } catch {
    throw httpError(401, 'Sesi Anda sudah berakhir. Silakan masuk kembali.');
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) {
    throw httpError(403, 'Halaman ini khusus pemilik platform.');
  }
  next();
}

function readDeviceToken(req) {
  const header = req.headers.authorization || '';
  let token = header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim();
  // Token di query string tidak diterima: ikut tercatat di log nginx/Cloudflare.
  if (!token) token = req.body?.token || '';
  return token;
}

export function deviceTokenAuth(req, res, next) {
  const token = readDeviceToken(req);
  if (!token) {
    throw httpError(
      401,
      'Token perangkat tidak ditemukan. Sertakan header Authorization: <token>.',
    );
  }
  const device = db.prepare('SELECT * FROM devices WHERE token = ?').get(token);
  if (!device) throw httpError(401, 'Token perangkat tidak valid.');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(device.user_id);
  if (!user) throw httpError(401, 'Pemilik perangkat tidak ditemukan.');
  req.device = device;
  req.user = user;
  next();
}

export { JWT_SECRET, COOKIE_NAME };