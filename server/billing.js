import crypto from 'node:crypto';
import { db, recordPlanHistory } from './db.js';
import { PAID_PLAN_IDS, getPlan, isPaidPlan, paymentMethodLabel } from './plans.js';
import { queryOrder } from './suipay.js';
import { getPayment as getTristanpayPayment } from './tristanpay.js';
import { nowIso, safeJson } from './utils.js';

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** Satu bulan langganan dihitung 30 hari agar tanggal berakhir mudah diprediksi. */
export function createOrderId(planId) {
  const stamp = Date.now().toString(36).toUpperCase();
  const random = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TWG-${String(planId).toUpperCase()}-${stamp}-${random}`;
}

export function presentPayment(row) {
  if (!row) return null;
  const plan = getPlan(row.plan);
  return {
    id: row.id,
    order_id: row.order_id,
    plan: row.plan,
    plan_name: plan?.name || row.plan,
    months: row.months,
    amount: row.amount,
    fee: row.fee,
    net_amount: row.net_amount,
    currency: row.currency,
    pay_method: row.pay_method,
    pay_method_label: paymentMethodLabel(row.pay_method, row.bank_code),
    bank_code: row.bank_code,
    status: row.status,
    provider: row.provider || 'suipay',
    suipay_status: row.suipay_status,
    tristanpay_status: row.tristanpay_status,
    transaction_id: row.transaction_id,
    qris_content: row.qris_content,
    payment_link: row.payment_link,
    actions: safeJson(row.actions, []) ?? [],
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    customer_phone: row.customer_phone,
    paid_at: row.paid_at,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function mapProviderStatus({ orderStatus, transactionStatus } = {}) {
  const numeric = Number(orderStatus);
  if (numeric === 2 || numeric === 3) return 'success';
  if ([-1, -2, -3].includes(numeric)) return 'failed';
  if (transactionStatus === 'success') return 'success';
  if (transactionStatus === 'failed') return 'failed';
  if (transactionStatus === 'processing') return 'processing';
  return 'pending';
}

export function providerFromQuery(result) {
  return {
    status: mapProviderStatus({
      orderStatus: result?.order_status,
      transactionStatus: result?.transaction_status,
    }),
    orderStatus: result?.order_status,
    transactionStatus: result?.transaction_status,
    transactionId: result?.transaction_id,
    merchantOrderId: result?.merchant_order_id,
    fee: result?.fee,
    netAmount: result?.net_amount,
    paidAmount: result?.real_amount ?? result?.gross_amount,
    qrisContent: result?.qris_content,
    paymentLink: result?.payment_link,
    raw: result,
  };
}

export function providerFromWebhook(payload) {
  const updateTime = Number(payload?.updateTime);
  const paidAmount = payload?.paidAmount ?? payload?.realAmount ?? payload?.amount;
  const fee = payload?.fee ?? payload?.tradeCharge;
  const numericPaid = paidAmount === undefined || paidAmount === null ? null : Number(paidAmount);
  const numericFee = fee === undefined || fee === null ? null : Number(fee);
  const netAmount =
    payload?.netAmount ??
    payload?.net_amount ??
    (Number.isFinite(numericPaid) && Number.isFinite(numericFee)
      ? numericPaid - numericFee
      : paidAmount);
  return {
    status: mapProviderStatus({
      orderStatus: payload?.orderStatus,
      transactionStatus:
        payload?.type === 'payout' ? (payload?.orderStatus === 2 ? 'success' : undefined) : undefined,
    }),
    orderStatus: payload?.orderStatus,
    transactionStatus: null,
    transactionId: null,
    merchantOrderId: payload?.orderNo,
    fee,
    netAmount,
    paidAmount,
    paidAt: Number.isFinite(updateTime) && updateTime > 0 ? new Date(updateTime).toISOString() : nowIso(),
    raw: payload,
  };
}

/** Status internal Transaksi TristanPay → status pembayaran lokal. */
export function mapTristanpayStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'paid') return 'success';
  if (value === 'pending' || value === 'initializing') return 'pending';
  if (value === 'expired') return 'expired';
  if (value === 'refunded' || value === 'refund') return 'refunded';
  return 'failed';
}

export function tristanpayFromQuery(result) {
  const data = result?.data || result || {};
  const mapped = mapTristanpayStatus(data.status);
  return {
    provider: 'tristanpay',
    providerStatus: data.status,
    status: mapped === 'success' ? 'success' : mapped === 'pending' ? 'pending' : 'failed',
    transactionStatus: mapped,
    transactionId: data.id || null,
    merchantOrderId: data.order_id || null,
    fee: data.fee ?? null,
    netAmount: data.net_amount ?? null,
    paidAmount: mapped === 'success' ? data.amount : null,
    paidAt: data.paid_at ? new Date(data.paid_at).toISOString() : null,
    qrisContent: data.qris_content || null,
    paymentLink: data.payment_link || null,
    raw: data,
  };
}

export function tristanpayFromWebhook(payload) {
  return tristanpayFromQuery({ data: payload?.data || payload });
}

function normalizeUserId(userId) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
}

function activateSubscription(payment, provider, paidAt) {
  const user = normalizeUserId(payment.user_id);
  if (!user) return;

  const now = Date.now();
  const currentExpiry = user.plan_expires_at ? Date.parse(user.plan_expires_at) : 0;
  const samePlan = user.plan === payment.plan;
  const base = samePlan && Number.isFinite(currentExpiry) && currentExpiry > now ? currentExpiry : now;
  const expiresAt = new Date(base + Number(payment.months) * MONTH_MS).toISOString();

  db.prepare('UPDATE users SET plan = ?, plan_expires_at = ? WHERE id = ?').run(
    payment.plan,
    expiresAt,
    payment.user_id,
  );
  recordPlanHistory(payment.user_id, user.plan, payment.plan, {
    source: 'payment',
    createdAt: paidAt,
  });
}

/**
 * Menerapkan status dari SUIPAY (webhook maupun query manual). Idempoten:
 * pembayaran yang sudah sukses tidak akan mengaktifkan paket dua kali.
 */
export function applyProviderUpdate(orderId, provider = {}) {
  const existing = db.prepare('SELECT * FROM payments WHERE order_id = ?').get(String(orderId || ''));
  if (!existing) return { payment: null, applied: false };

  if (existing.status === 'success') {
    return { payment: existing, applied: false };
  }

  const now = nowIso();
  const status = provider.status || mapProviderStatus(provider);
  const paidAmount = provider.paidAmount === undefined || provider.paidAmount === null
    ? null
    : Number(provider.paidAmount);

  let finalStatus = status;
  let notes = existing.notes;
  if (status === 'success' && (paidAmount === null || !Number.isFinite(paidAmount))) {
    // Sukses tanpa nominal tidak mengaktifkan paket; tetap pending untuk ditinjau.
    finalStatus = 'pending';
    notes = 'Status sukses diterima tanpa nominal pembayaran; perlu ditinjau.';
  } else if (status === 'success' && paidAmount + 0.5 < existing.amount) {
    finalStatus = 'failed';
    notes = `Nominal dibayar (${paidAmount}) lebih kecil dari tagihan (${existing.amount}).`;
  }

  const paidAt = finalStatus === 'success' ? provider.paidAt || now : existing.paid_at;

  const apply = db.transaction(() => {
    db.prepare(`
      UPDATE payments SET
        status = ?,
        provider = COALESCE(?, provider),
        suipay_status = COALESCE(?, suipay_status),
        tristanpay_status = COALESCE(?, tristanpay_status),
        order_status = COALESCE(?, order_status),
        transaction_id = COALESCE(?, transaction_id),
        merchant_order_id = COALESCE(?, merchant_order_id),
        fee = COALESCE(?, fee),
        net_amount = COALESCE(?, net_amount),
        qris_content = COALESCE(?, qris_content),
        payment_link = COALESCE(?, payment_link),
        actions = COALESCE(?, actions),
        paid_at = ?,
        notes = ?,
        raw_response = COALESCE(?, raw_response),
        updated_at = ?
      WHERE order_id = ?
    `).run(
      finalStatus,
      provider.provider || null,
      provider.provider === 'tristanpay' ? null : (provider.transactionStatus || null),
      provider.provider === 'tristanpay' ? (provider.providerStatus || provider.transactionStatus || null) : null,
      provider.orderStatus === undefined || provider.orderStatus === null ? null : Number(provider.orderStatus),
      provider.transactionId || null,
      provider.merchantOrderId || null,
      provider.fee === undefined || provider.fee === null ? null : Number(provider.fee),
      provider.netAmount === undefined || provider.netAmount === null ? null : Number(provider.netAmount),
      provider.qrisContent || null,
      provider.paymentLink || null,
      provider.actions ? JSON.stringify(provider.actions) : null,
      paidAt,
      notes,
      provider.raw ? JSON.stringify(provider.raw) : null,
      now,
      existing.order_id,
    );

    if (finalStatus === 'success') {
      activateSubscription(existing, provider, paidAt);
    }

    return db.prepare('SELECT * FROM payments WHERE order_id = ?').get(existing.order_id);
  });

  const payment = apply();
  return { payment, applied: finalStatus !== existing.status };
}

export async function syncPayment(payment) {
  if (!payment) return null;
  if (payment.status === 'success') return payment;
  const provider = payment.provider || 'suipay';
  const result = provider === 'tristanpay'
    ? await getTristanpayPayment(payment.order_id)
    : await queryOrder(payment.order_id, 'payin');
  const update = provider === 'tristanpay' ? tristanpayFromQuery(result) : providerFromQuery(result);
  const updated = applyProviderUpdate(payment.order_id, update);
  return updated.payment || payment;
}

/**
 * Menurunkan paket berbayar yang sudah melewati tanggal berakhir. Dipanggil
 * saat server start dan secara berkala oleh index.js.
 */
export function expireDuePlans(now = new Date()) {
  const cutoff = now.toISOString();
  const paidPlanFilter = PAID_PLAN_IDS.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT id, plan FROM users
      WHERE plan IN (${paidPlanFilter})
        AND plan_expires_at IS NOT NULL
        AND plan_expires_at < ?
    `)
    .all(...PAID_PLAN_IDS, cutoff);

  if (!rows.length) return 0;

  db.transaction(() => {
    for (const user of rows) {
      db.prepare("UPDATE users SET plan = 'free', plan_expires_at = NULL WHERE id = ?").run(user.id);
      recordPlanHistory(user.id, user.plan, 'free', {
        source: 'expired',
        createdAt: cutoff,
      });
    }
  })();

  return rows.length;
}

export function expireUserPlan(user) {
  if (!user || !isPaidPlan(user.plan) || !user.plan_expires_at) return user;
  if (Date.parse(user.plan_expires_at) > Date.now()) return user;

  db.prepare("UPDATE users SET plan = 'free', plan_expires_at = NULL WHERE id = ?").run(user.id);
  recordPlanHistory(user.id, user.plan, 'free', { source: 'expired' });
  return { ...user, plan: 'free', plan_expires_at: null };
}