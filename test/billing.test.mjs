/**
 * Uji penerapan status pembayaran: sukses tanpa nominal tidak mengaktifkan paket.
 *
 * Jalankan: node --test test/billing.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-bill-'));
process.env.DATA_DIR = dir;

const { db } = await import('../server/db.js');
const { applyProviderUpdate, tristanpayFromWebhook } = await import('../server/billing.js');

db.prepare(
  "INSERT INTO users (id, name, email, password_hash, plan, created_at) VALUES ('usr_bayar', 'Bayar', 'bayar@contoh.id', 'x', 'free', '2026-12-01')",
).run();
const addPayment = (orderId) =>
  db.prepare(`
    INSERT INTO payments (id, user_id, order_id, plan, months, amount, pay_method, status, provider, created_at, updated_at)
    VALUES (?, 'usr_bayar', ?, 'pro', 1, 99000, 'qris', 'pending', 'tristanpay', '2026-12-01', '2026-12-01')
  `).run(`pay_${orderId}`, orderId);
const plan = () => db.prepare("SELECT plan FROM users WHERE id = 'usr_bayar'").get().plan;

test('status paid tanpa nominal tetap pending dan paket tidak aktif', () => {
  addPayment('ORD-TANPA-NOMINAL');
  const { payment } = applyProviderUpdate(
    'ORD-TANPA-NOMINAL',
    tristanpayFromWebhook({ data: { order_id: 'ORD-TANPA-NOMINAL', status: 'paid' } }),
  );
  assert.equal(payment.status, 'pending');
  assert.equal(plan(), 'free');
});

test('status paid dengan nominal kurang ditandai gagal', () => {
  addPayment('ORD-KURANG');
  const { payment } = applyProviderUpdate(
    'ORD-KURANG',
    tristanpayFromWebhook({ data: { order_id: 'ORD-KURANG', status: 'paid', amount: 1000 } }),
  );
  assert.equal(payment.status, 'failed');
  assert.equal(plan(), 'free');
});

test('status paid dengan nominal penuh mengaktifkan paket', () => {
  addPayment('ORD-PENUH');
  const { payment } = applyProviderUpdate(
    'ORD-PENUH',
    tristanpayFromWebhook({ data: { order_id: 'ORD-PENUH', status: 'paid', amount: 99000 } }),
  );
  assert.equal(payment.status, 'success');
  assert.equal(plan(), 'pro');
});
