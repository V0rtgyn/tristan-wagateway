import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { db, hitRateLimit } from './db.js';
import { deviceTokenAuth, requireAdmin, requireAuth } from './auth.js';
import { publicTurnstileConfig } from './turnstile.js';
import { httpError } from './utils.js';
import { expireDuePlans } from './billing.js';
import { restoreSessions, shutdownSessions } from './devices.js';
import { startScheduler, stopScheduler } from './scheduler.js';
import authRouter from './routes/auth.js';
import devicesRouter from './routes/devices.js';
import messagesRouter from './routes/messages.js';
import campaignsRouter from './routes/campaigns.js';
import templatesRouter from './routes/templates.js';
import contactsRouter from './routes/contacts.js';
import pelangganRouter from './routes/pelanggan.js';
import pengeluaranRouter from './routes/pengeluaran.js';
import autorepliesRouter from './routes/autoreplies.js';
import statsRouter from './routes/stats.js';
import adminRouter from './routes/admin.js';
import billingRouter from './routes/billing.js';
import sendRouter, { deviceInfoHandler, deviceInboxHandler } from './routes/public.js';
import internalRouter from './routes/internal.js';
import { attachRlRadiusWebSocket, rlRadiusRouter } from './rlradius.js';

const app = express();
const PORT = Number(process.env.PORT) || 3210;
// Default hanya loopback: akses publik lewat nginx/cloudflared di host yang sama.
const HOST = process.env.HOST || '127.0.0.1';
const DIST_DIR = path.resolve(process.env.DIST_DIR || './dist');
const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || './media/inbox');
const LEGAL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'legal');

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  'frame-src https://challenges.cloudflare.com',
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

app.disable('x-powered-by');
// Hanya percaya X-Forwarded-For dari proxy lokal (nginx), bukan dari klien LAN.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 'loopback');

const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((v) => v.trim()).filter(Boolean)
  : process.env.NODE_ENV === 'production'
    ? []
    : true;
// Preflight vendor RLRADIUS harus dijawab sebelum CORS global (yang membatasi origin
// panel admin) agar RLRADIUS_CORS_ORIGIN berlaku juga untuk permintaan browser.
app.options(['/send-message', '/send-message/'], (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', String(process.env.RLRADIUS_CORS_ORIGIN || '*').trim() || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Rl-Trace, X-Rl-Token');
  res.sendStatus(204);
});
app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  }),
);
app.use(express.json({
  limit: '15mb',
  verify: (req, res, buf) => {
    // Webhook TristanPay menandatangani body mentah.
    req.rawBody = buf.toString('utf8');
  },
}));
app.use(express.urlencoded({
  extended: true,
  limit: '1mb',
  verify: (req, res, buf) => {
    // RLRADIUS dapat mengirim form-urlencoded; simpan body mentah untuk tanda tangan.
    if (typeof req.rawBody === 'undefined') req.rawBody = buf.toString('utf8');
  },
}));
app.use(cookieParser());
// Pertahanan CSRF: permintaan pengubah data yang membawa cookie sesi wajib
// berasal dari origin yang diizinkan (atau same-origin).
const explicitOrigins = Array.isArray(corsOrigins) ? new Set(corsOrigins) : new Set();
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (!req.cookies?.twg_token) return next();
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') return res.status(403).json({ ok: false, error: 'Permintaan lintas situs ditolak.' });
  const origin = req.headers.origin;
  if (!origin) {
    if (process.env.NODE_ENV === 'production') return res.status(403).json({ ok: false, error: 'Origin wajib untuk permintaan ber-sesi.' });
    return next();
  }
  let hostOk = false;
  try { hostOk = new URL(origin).host === req.get('host'); } catch { hostOk = false; }
  if (!hostOk && !explicitOrigins.has(origin)) return res.status(403).json({ ok: false, error: 'Origin tidak diizinkan.' });
  return next();
});
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Turnstile butuh challenges.cloudflare.com; font dari Google Fonts.
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

const publicLimiter = (req, res, next) => {
  if (hitRateLimit(`public:${req.ip || 'local'}`, 120, 60_000).allowed) return next();
  return res.status(429).json({ status: false, reason: 'Batas permintaan API tercapai. Coba lagi sebentar lagi.' });
};

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    data: {
      status: 'ok',
      service: 'Tristan Whatsapp Gateway',
      time: new Date().toISOString(),
    },
  });
});

app.get('/api/config', (req, res) => {
  res.json({
    ok: true,
    data: {
      turnstile: publicTurnstileConfig(),
    },
  });
});

// API publik — kompatibel dengan pola Fonnte: Authorization: <token perangkat>
app.use('/send', publicLimiter, sendRouter);
app.use('/api/v1/send', publicLimiter, sendRouter);
// Endpoint internal standar lintas lini bisnis (kunci internal / token perangkat).
app.use('/api/internal', publicLimiter, internalRouter);
app.get('/api/v1/device', publicLimiter, deviceTokenAuth, deviceInfoHandler);
app.get('/api/v1/inbox', publicLimiter, deviceTokenAuth, deviceInboxHandler);

// Integrasi vendor ON-PREMISE RLRADIUS (header X-Rl-Trace + X-Rl-Token).
app.use('/send-message', publicLimiter, rlRadiusRouter);

// Media masuk (bukti transfer dll.). Dilayani dari direktori privat dengan
// autentikasi token perangkat agar tidak dapat diakses publik sembarangan.
app.get('/media/inbox/:device/:day/:file', publicLimiter, deviceTokenAuth, (req, res, next) => {
  const { device, day, file } = req.params;
  for (const part of [device, day, file]) {
    if (!/^[a-zA-Z0-9_.-]+$/.test(part)) return next(httpError(400, 'Path media tidak valid.'));
  }
  // Media boleh diakses perangkat lain milik akun yang sama (mis. pesan dari
  // nomor sendiri yang echo-nya hanya diterima sebagian perangkat tertaut).
  if (device !== req.device.id) {
    const owner = db.prepare('SELECT user_id FROM devices WHERE id = ?').get(device);
    if (!owner || owner.user_id !== req.device.user_id) {
      return next(httpError(403, 'Media milik perangkat lain.'));
    }
  }
  const abs = path.resolve(MEDIA_DIR, device, day, file);
  if (!abs.startsWith(path.resolve(MEDIA_DIR))) return next(httpError(400, 'Path media tidak valid.'));
  if (!fs.existsSync(abs)) return next(httpError(404, 'Media tidak ditemukan.'));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.sendFile(abs);
});

app.use('/api/auth', authRouter);
app.use('/api/stats', requireAuth, statsRouter);
app.use('/api/devices', requireAuth, devicesRouter);
app.use('/api/messages', requireAuth, messagesRouter);
app.use('/api/campaigns', requireAuth, campaignsRouter);
app.use('/api/templates', requireAuth, templatesRouter);
app.use('/api/contacts', requireAuth, contactsRouter);
app.use('/api/pelanggan', pelangganRouter);
app.use('/api/pengeluaran', pengeluaranRouter);
app.use('/api/autoreplies', requireAuth, autorepliesRouter);
app.use('/api/billing', billingRouter);
app.use('/api/admin', requireAuth, requireAdmin, adminRouter);

// Dokumen hukum publik (tanpa autentikasi): /kebijakan-privasi, /ketentuan-layanan,
// alias .html, dan alias /legal/*. Didaftarkan sebelum SPA fallback agar tidak
// tertutup halaman landing.
const LEGAL_PAGES = [
  ['/kebijakan-privasi', 'kebijakan-privasi.html'],
  ['/ketentuan-layanan', 'ketentuan-layanan.html'],
];
// Dokumen legal memuat skrip tema/daftar isi inline; longgar khusus rute ini.
const LEGAL_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
for (const [route, file] of LEGAL_PAGES) {
  for (const prefix of ['', '/legal', '/legal/wagateway']) {
    for (const suffix of ['', '.html']) {
      app.get(prefix + route + suffix, (req, res, next) => {
        res.setHeader('Content-Security-Policy', LEGAL_CSP);
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(LEGAL_DIR, file), (error) => {
          if (error) next(error);
        });
      });
    }
  }
}

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { index: false, maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0 }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/send')) return next();
    if (path.extname(req.path)) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((req, res, next) => {
  next(httpError(404, 'Endpoint tidak ditemukan.'));
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const isParseError = error?.type === 'entity.parse.failed';
  const status = isParseError ? 400 : error?.status || 500;
  const message = isParseError
    ? 'Body permintaan bukan JSON yang valid.'
    : status >= 500 && !error?.expose
      ? 'Terjadi kesalahan pada server.'
      : error.message;

  if (status >= 500) {
    if (error?.expose) {
      console.warn(`[tristan] ${req.method} ${req.originalUrl} gagal: ${error.message}`);
    } else {
      console.error('[tristan] Kesalahan server:', error);
    }
  }

  const isPublicApi = req.path === '/send' || req.path.startsWith('/send/') || req.path.startsWith('/api/v1');
  if (isPublicApi) {
    res.status(status).json({ status: false, reason: message });
    return;
  }

  res.status(status).json({
    ok: false,
    error: message,
    ...(error?.fields ? { fields: error.fields } : {}),
  });
});

const server = app.listen(PORT, HOST, () => {
  console.log('');
  console.log('  █ Tristan Whatsapp Gateway');
  console.log(`  ▸ API & dashboard : http://${HOST}:${PORT}`);
  console.log(`  ▸ Database        : ${path.resolve(process.env.DATA_DIR || './data')}/tristan.db`);
  console.log('');
  try {
    const expired = expireDuePlans();
    if (expired) console.log(`[tristan] ${expired} paket kedaluwarsa diturunkan ke gratis.`);
  } catch (error) {
    console.error('[tristan] Gagal menyapu paket kedaluwarsa:', error);
  }
  restoreSessions();
  startScheduler();
});

attachRlRadiusWebSocket(server);

const planExpiryTimer = setInterval(() => {
  try {
    const expired = expireDuePlans();
    if (expired) console.log(`[tristan] ${expired} paket kedaluwarsa diturunkan ke gratis.`);
  } catch (error) {
    console.error('[tristan] Gagal menyapu paket kedaluwarsa:', error);
  }
}, 60 * 60 * 1000);
planExpiryTimer.unref();

async function shutdown(signal) {
  console.log(`\n[tristan] Menerima ${signal}, menutup dengan rapi...`);
  clearInterval(planExpiryTimer);
  stopScheduler();
  server.close();
  await shutdownSessions();
  try {
    db.close();
  } catch {
    // abaikan
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[tristan] Unhandled rejection:', reason);
});