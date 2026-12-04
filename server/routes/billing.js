import express from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  applyProviderUpdate,
  createOrderId,
  mapProviderStatus,
  presentPayment,
  providerFromWebhook,
  syncPayment,
} from '../billing.js';
import {
  CURRENCY,
  MIN_PAYMENT_AMOUNT,
  PAY_METHODS,
  PLAN_MONTHS,
  getPayMethod,
  getPlan,
  publicPlans,
  resolveBankCode,
} from '../plans.js';
import {
  createPayin,
  suipayConfigured,
  suipayWebhookConfigured,
  verifyWebhookSignature,
} from '../suipay.js';
import {
  assert,
  clampInt,
  exposeError,
  httpError,
  isValidEmail,
  normalizePhone,
  nowIso,
  uid,
} from '../utils.js';

const router = express.Router();

const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, error: 'Terlalu banyak percobaan pembayaran. Coba lagi beberapa menit lagi.' },
});

const syncLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { ok: false, error: 'Terlalu banyak permintaan cek status. Tunggu sebentar.' },
});

// Polling status dari halaman pembayaran hanya boleh memicu query ke SUIPAY
// saat parameter sync=1 dipakai.
const syncPollLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: (req) => req.query.sync !== '1',
  message: { ok: false, error: 'Terlalu banyak permintaan cek status. Tunggu sebentar.' },
});

function publicBaseUrl(req) {
  const configured = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const proto = forwardedProto || req.protocol || 'https';
  return `${proto}://${req.get('host')}`;
}

function findOwnedPayment(userId, key) {
  return db
    .prepare('SELECT * FROM payments WHERE user_id = ? AND (id = ? OR order_id = ?)')
    .get(userId, String(key), String(key));
}

function normalizeCustomerPhone(raw) {
  const value = String(raw || '').trim();
  if (!value) return null;
  const normalized = normalizePhone(value);
  if (!normalized) return null;
  // SUIPAY mendokumentasikan nomor pelanggan dalam format lokal 08xxx.
  return normalized.startsWith('62') ? `0${normalized.slice(2)}` : normalized;
}

router.get('/config', requireAuth, (req, res) => {
  res.json({
    ok: true,
    data: {
      plans: publicPlans(),
      methods: PAY_METHODS,
      currency: CURRENCY,
      min_amount: MIN_PAYMENT_AMOUNT,
      months: PLAN_MONTHS,
      checkout_enabled: suipayConfigured(),
      webhook_ready: suipayWebhookConfigured(),
      webhook_url: `${publicBaseUrl(req)}/api/billing/webhook`,
    },
  });
});

router.get('/payments', requireAuth, (req, res) => {
  const page = clampInt(req.query.page, 1, 100000, 1);
  const limit = clampInt(req.query.limit, 1, 50, 10);
  const offset = (page - 1) * limit;

  const total = db
    .prepare('SELECT COUNT(*) AS count FROM payments WHERE user_id = ?')
    .get(req.user.id).count;
  const items = db
    .prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?')
    .all(req.user.id, limit, offset)
    .map(presentPayment);

  res.json({
    ok: true,
    data: {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

router.get('/payments/:id', syncPollLimiter, requireAuth, async (req, res) => {
  let payment = findOwnedPayment(req.user.id, req.params.id);
  if (!payment) throw httpError(404, 'Pembayaran tidak ditemukan.');

  let syncError = null;
  if (req.query.sync === '1' && payment.status !== 'success' && suipayConfigured()) {
    try {
      payment = (await syncPayment(payment)) || payment;
    } catch (error) {
      syncError = error.message;
    }
  }

  res.json({ ok: true, data: { payment: presentPayment(payment), sync_error: syncError } });
});

router.post('/payments/:id/sync', syncLimiter, requireAuth, async (req, res) => {
  const payment = findOwnedPayment(req.user.id, req.params.id);
  if (!payment) throw httpError(404, 'Pembayaran tidak ditemukan.');
  if (payment.status === 'success') {
    res.json({ ok: true, data: { payment: presentPayment(payment) } });
    return;
  }
  if (!suipayConfigured()) {
    throw exposeError(httpError(503, 'Pembayaran online belum dikonfigurasi.'));
  }

  const updated = await syncPayment(payment);
  res.json({ ok: true, data: { payment: presentPayment(updated || payment) } });
});

router.get('/payments/:id/qr', requireAuth, async (req, res) => {
  const payment = findOwnedPayment(req.user.id, req.params.id);
  if (!payment) throw httpError(404, 'Pembayaran tidak ditemukan.');
  if (!payment.qris_content) throw httpError(404, 'Pembayaran ini tidak memiliki kode QR.');

  const svg = await QRCode.toString(payment.qris_content, {
    type: 'svg',
    margin: 1,
    width: 320,
    errorCorrectionLevel: 'M',
    color: { dark: '#0a111d', light: '#ffffff' },
  });
  res.setHeader('Cache-Control', 'no-store');
  res.type('image/svg+xml').send(svg);
});

router.post('/checkout', checkoutLimiter, requireAuth, async (req, res) => {
  if (!suipayConfigured()) {
    throw exposeError(
      httpError(503, 'Pembayaran online belum diaktifkan. Hubungi admin platform.'),
    );
  }

  const plan = getPlan(req.body?.plan);
  assert(plan && plan.purchasable, 400, 'Paket tidak valid.', { plan: 'Pilih paket Pro atau Bisnis.' });

  const PLAN_RANK = { free: 0, pro: 1, business: 2 };
  assert(
    (PLAN_RANK[plan.id] ?? 0) >= (PLAN_RANK[req.user.plan] ?? 0),
    400,
    'Paket yang dipilih lebih rendah dari paket aktif Anda.',
    { plan: 'Pilih paket yang setara atau lebih tinggi.' },
  );

  const months = Number(req.body?.months ?? 1);
  assert(PLAN_MONTHS.includes(months), 400, 'Durasi langganan tidak valid.', {
    months: 'Pilih 1, 3, 6, atau 12 bulan.',
  });
  const method = getPayMethod(req.body?.pay_method);
  assert(method, 400, 'Metode pembayaran tidak valid.', { pay_method: 'Pilih metode pembayaran.' });

  const bankCode = resolveBankCode(method, req.body?.bank_code);
  if (method.kind === 'va' && !bankCode) {
    throw httpError(400, 'Pilih bank untuk Virtual Account.', { bank_code: 'Bank tidak valid.' });
  }

  const customerName = String(req.body?.customer_name || req.user.name || '').trim();
  const customerEmail = String(req.body?.customer_email || req.user.email || '').trim().toLowerCase();
  const customerPhoneRaw = String(req.body?.customer_phone || '').trim();
  const customerPhone = normalizeCustomerPhone(customerPhoneRaw);

  assert(customerName.length >= 2, 400, 'Nama pelanggan minimal 2 karakter.', {
    customer_name: 'Minimal 2 karakter.',
  });
  assert(isValidEmail(customerEmail), 400, 'Email pelanggan tidak valid.', {
    customer_email: 'Format email tidak valid.',
  });
  if (customerPhoneRaw) {
    assert(customerPhone, 400, 'Nomor HP pelanggan tidak valid.', {
      customer_phone: 'Contoh: 08123456789.',
    });
  }

  const amount = plan.price * months;
  assert(amount >= MIN_PAYMENT_AMOUNT, 400, `Minimum pembayaran ${MIN_PAYMENT_AMOUNT} IDR.`);

  let orderId = createOrderId(plan.id);
  while (db.prepare('SELECT 1 FROM payments WHERE order_id = ?').get(orderId)) {
    orderId = createOrderId(plan.id);
  }

  const id = uid('pay');
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO payments (
      id, user_id, order_id, plan, months, amount, currency, pay_method, bank_code,
      status, customer_name, customer_email, customer_phone, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user.id,
    orderId,
    plan.id,
    months,
    amount,
    CURRENCY,
    method.id,
    bankCode,
    customerName,
    customerEmail,
    customerPhone,
    createdAt,
    createdAt,
  );

  const baseUrl = publicBaseUrl(req);
  const description = `Langganan ${plan.name} ${months} bulan - ${req.user.email}`;

  let providerResponse;
  try {
    providerResponse = await createPayin({
      order_id: orderId,
      amount,
      currency: CURRENCY,
      pay_method: method.id,
      bank_code: bankCode,
      customer: {
        name: customerName,
        email: customerEmail,
        ...(customerPhone ? { phone: customerPhone } : {}),
      },
      callback_url: `${baseUrl}/api/billing/webhook`,
      return_url: `${baseUrl}/app/billing?order=${encodeURIComponent(orderId)}`,
      description,
    });
  } catch (error) {
    db.prepare(
      'UPDATE payments SET status = ?, notes = ?, updated_at = ? WHERE order_id = ? AND status != ?',
    ).run(
      'failed',
      String(error.message || 'Gagal membuat pembayaran.').slice(0, 500),
      nowIso(),
      orderId,
      'success',
    );
    throw error;
  }

  const { payment } = applyProviderUpdate(orderId, {
    status: mapProviderStatus({
      orderStatus: providerResponse.order_status,
      transactionStatus: providerResponse.transaction_status,
    }),
    orderStatus: providerResponse.order_status,
    transactionStatus: providerResponse.transaction_status,
    transactionId: providerResponse.transaction_id,
    merchantOrderId: providerResponse.merchant_order_id,
    fee: providerResponse.fee,
    netAmount: providerResponse.net_amount,
    paidAmount: providerResponse.real_amount ?? providerResponse.gross_amount,
    qrisContent: providerResponse.qris_content,
    paymentLink: providerResponse.payment_link,
    actions: providerResponse.actions,
    raw: providerResponse,
  });

  res.status(201).json({ ok: true, data: { payment: presentPayment(payment) } });
});

/**
 * Callback SUIPAY. Endpoint ini publik dan diverifikasi dengan Webhook Signing
 * Secret, bukan API key. Balas `ok` agar SUIPAY tidak mengulang notifikasi.
 */
router.post('/webhook', (req, res) => {
  res.type('text/plain');

  if (!suipayWebhookConfigured()) {
    res.status(503).send('webhook secret not configured');
    return;
  }

  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  if (!verifyWebhookSignature(payload)) {
    console.warn('[suipay] Webhook dengan signature tidak valid ditolak.');
    res.status(401).send('invalid signature');
    return;
  }

  if (payload.type && payload.type !== 'payin') {
    res.send('ok');
    return;
  }

  const orderId = String(payload.merOrderNo || '').trim();
  if (!orderId) {
    res.send('ok');
    return;
  }

  try {
    const result = applyProviderUpdate(orderId, providerFromWebhook(payload));
    if (!result.payment) {
      console.warn(`[suipay] Webhook untuk order tidak dikenal: ${orderId}`);
    }
    res.send('ok');
  } catch (error) {
    console.error('[suipay] Gagal memproses webhook:', error);
    res.status(500).send('error');
  }
});

export default router;