import express from 'express';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { db, claimWebhookEvent, releaseWebhookEvent } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  applyProviderUpdate,
  createOrderId,
  mapProviderStatus,
  presentPayment,
  providerFromWebhook,
  syncPayment,
  tristanpayFromQuery,
  tristanpayFromWebhook,
} from '../billing.js';
import {
  CURRENCY,
  MIN_PAYMENT_AMOUNT,
  PAY_METHODS,
  PLAN_MONTHS,
  getPayMethod,
  getPlan,
  planRank,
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
  createPayment as createTristanpayPayment,
  tristanpayConfigured,
  tristanpayWebhookConfigured,
  verifyWebhookSignature as verifyTristanpayWebhook,
  verifyTristanSignatureV1,
} from '../tristanpay.js';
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

function providerConfigured(provider) {
  return String(provider || 'suipay') === 'tristanpay' ? tristanpayConfigured() : suipayConfigured();
}

// TristanPay saat ini baru mengaktifkan QRIS untuk merchant Tristan.
const TRISTANPAY_METHODS = new Set(['ID_QRIS']);

function methodsForProvider(provider) {
  return provider === 'tristanpay'
    ? PAY_METHODS.filter((method) => TRISTANPAY_METHODS.has(method.id))
    : PAY_METHODS;
}

function providerWebhookPath(provider) {
  return String(provider || 'suipay') === 'tristanpay'
    ? '/api/billing/webhook/tristanpay'
    : '/api/billing/webhook';
}

/**
 * Pilih gateway bayar. TristanPay didahulukan bila sudah dikonfigurasi;
 * SUIPAY tetap dipakai sebagai cadangan untuk pemasangan lama.
 */
function selectProvider(requested) {
  const wanted = String(requested || '').trim().toLowerCase();
  if (wanted === 'tristanpay' && tristanpayConfigured()) return 'tristanpay';
  if (wanted === 'suipay' && suipayConfigured()) return 'suipay';
  if (tristanpayConfigured()) return 'tristanpay';
  if (suipayConfigured()) return 'suipay';
  return null;
}

router.get('/config', requireAuth, (req, res) => {
  const baseUrl = publicBaseUrl(req);
  const defaultProvider = selectProvider(req.query.provider);
  const providers = [
    {
      id: 'tristanpay',
      label: 'TristanPay',
      configured: tristanpayConfigured(),
      webhook_ready: tristanpayWebhookConfigured(),
      webhook_url: `${baseUrl}/api/billing/webhook/tristanpay`,
    },
    {
      id: 'suipay',
      label: 'SUIPAY',
      configured: suipayConfigured(),
      webhook_ready: suipayWebhookConfigured(),
      webhook_url: `${baseUrl}/api/billing/webhook`,
    },
  ];
  res.json({
    ok: true,
    data: {
      plans: publicPlans(),
      methods: methodsForProvider(defaultProvider),
      currency: CURRENCY,
      min_amount: MIN_PAYMENT_AMOUNT,
      months: PLAN_MONTHS,
      checkout_enabled: Boolean(defaultProvider),
      webhook_ready: defaultProvider === 'tristanpay'
        ? tristanpayWebhookConfigured()
        : suipayWebhookConfigured(),
      webhook_url: `${baseUrl}${providerWebhookPath(defaultProvider || 'tristanpay')}`,
      default_provider: defaultProvider,
      providers,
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
  if (req.query.sync === '1' && payment.status !== 'success' && providerConfigured(payment.provider)) {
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
  if (!providerConfigured(payment.provider)) {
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
  const provider = selectProvider(req.body?.provider);
  if (!provider) {
    throw exposeError(
      httpError(503, 'Pembayaran online belum diaktifkan. Hubungi admin platform.'),
    );
  }

  const plan = getPlan(req.body?.plan);
  assert(plan && plan.purchasable, 400, 'Paket tidak valid.', {
    plan: 'Pilih salah satu paket berbayar yang tersedia.',
  });

  assert(
    planRank(plan.id) >= planRank(req.user.plan),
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
  assert(
    methodsForProvider(provider).some((item) => item.id === method.id),
    400,
    `Metode ${method.label} belum tersedia untuk ${
      provider === 'tristanpay' ? 'TristanPay' : 'SUIPAY'
    }.`,
    { pay_method: 'Pilih metode pembayaran lain.' },
  );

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
      status, provider, customer_name, customer_email, customer_phone, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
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
    provider,
    customerName,
    customerEmail,
    customerPhone,
    createdAt,
    createdAt,
  );

  const baseUrl = publicBaseUrl(req);
  const description = `Langganan ${plan.name} ${months} bulan - ${req.user.email}`;
  const customer = {
    name: customerName,
    email: customerEmail,
    ...(customerPhone ? { phone: customerPhone } : {}),
  };

  let providerResponse;
  let providerUpdate;
  try {
    if (provider === 'tristanpay') {
      providerResponse = await createTristanpayPayment({
        order_id: orderId,
        amount,
        pay_method: method.id,
        ...(bankCode ? { bank_code: bankCode } : {}),
        // Aditif: tandai transaksi milik Wagateway agar laporan omzet/pajak
        // tidak jatuh ke UNKNOWN. Pay harus menerima kode WAGATEWAY lebih dulu
        // (payments.business-guard.patch) agar tidak ditolak 400.
        business_code: 'WAGATEWAY',
        customer,
        callback_url: `${baseUrl}/api/billing/webhook/tristanpay`,
        return_url: `${baseUrl}/app/billing?order=${encodeURIComponent(orderId)}`,
        description,
        metadata: { user_id: req.user.id, plan: plan.id, months, business_code: 'WAGATEWAY', source: 'wagateway' },
      });
      providerUpdate = tristanpayFromQuery(providerResponse);
    } else {
      providerResponse = await createPayin({
        order_id: orderId,
        amount,
        currency: CURRENCY,
        pay_method: method.id,
        bank_code: bankCode,
        customer,
        callback_url: `${baseUrl}/api/billing/webhook`,
        return_url: `${baseUrl}/app/billing?order=${encodeURIComponent(orderId)}`,
        description,
      });
      providerUpdate = {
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
      };
    }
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

  const { payment } = applyProviderUpdate(orderId, providerUpdate);

  res.status(201).json({ ok: true, data: { payment: presentPayment(payment) } });
});

/**
 * Callback TristanPay. Endpoint publik; keabsahan dicek dengan HMAC-SHA256
 * atas body mentah (X-TristanPay-Signature), bukan API key.
 */
router.post('/webhook/tristanpay', (req, res) => {
  res.type('application/json');

  if (!tristanpayWebhookConfigured()) {
    res.status(503).json({ ok: false, error: 'webhook secret not configured' });
    return;
  }

  const raw = typeof req.rawBody === 'string' ? req.rawBody : '';
  const signature = req.get('x-tristanpay-signature') || '';
  const timestamp = req.get('x-tristanpay-timestamp') || '';
  const v1Header = req.get('x-tristan-signature');
  // Utamakan format internal baru; header v1 yang ada tetapi salah = tolak.
  const valid = v1Header
    ? verifyTristanSignatureV1(raw, v1Header)
    : verifyTristanpayWebhook(raw, signature, undefined, timestamp);
  if (!valid) {
    console.warn('[tristanpay] Webhook dengan signature tidak valid ditolak.');
    res.status(401).json({ ok: false, error: 'invalid signature' });
    return;
  }

  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  if (payload.event && !String(payload.event).startsWith('payment.')) {
    res.json({ ok: true, ignored: true });
    return;
  }

  const orderId = String(payload.data?.order_id || '').trim();
  if (!orderId) {
    res.json({ ok: true, ignored: true });
    return;
  }

  const rawHash = crypto.createHash('sha256').update(raw).digest('hex');
  const eventId = req.get('x-tristan-delivery') || `tristanpay:${rawHash}`;
  if (!claimWebhookEvent(eventId, 'tristanpay', rawHash)) {
    res.json({ ok: true, duplicate: true });
    return;
  }

  try {
    const result = applyProviderUpdate(orderId, tristanpayFromWebhook(payload));
    if (!result.payment) {
      console.warn(`[tristanpay] Webhook untuk order tidak dikenal: ${orderId}`);
    }
    res.json({ ok: true });
  } catch (error) {
    releaseWebhookEvent(eventId);
    console.error('[tristanpay] Gagal memproses webhook:', error);
    res.status(500).json({ ok: false, error: 'error' });
  }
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

  // Dedupe/replay: notifikasi identik tidak diproses ulang.
  const suipayHash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const suipayEventId = `suipay:${payload.tradeNo || payload.transactionId || payload.orderId || orderId}:${payload.orderStatus ?? ''}:${suipayHash.slice(0, 16)}`;
  if (!claimWebhookEvent(suipayEventId, 'suipay', suipayHash)) {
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
    releaseWebhookEvent(suipayEventId);
    console.error('[suipay] Gagal memproses webhook:', error);
    res.status(500).send('error');
  }
});

export default router;