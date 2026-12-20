/**
 * Uji penjaga jalur internal: rate limit per lini bisnis + dedupe X-Tristan-Delivery.
 *   node --test test/internal-delivery.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-delivery-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';

const { internalDeliveryGuard } = await import('../server/internal-delivery.js');

const app = express();
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf.toString('utf8'); } }));
// Simulasi `internalKeyAuth`: business_code diambil dari header uji.
app.use((req, res, next) => {
  const biz = String(req.get('x-test-biz') || '').trim().toUpperCase();
  if (biz) req.internalSender = { businessCode: biz, userId: 'usr_uji' };
  next();
});
let sends = 0;
app.post('/api/internal/send-message', internalDeliveryGuard, (req, res) => {
  sends += 1;
  res.json({ status: true, ok: true, count: 1, sends });
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ ok: false, error: err.message });
});
const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const post = (headers, body = { target: '6281200000000', message: 'halo' }) =>
  fetch(`${base}/api/internal/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('tanpa X-Tristan-Delivery tetap diproses (kompatibel)', async () => {
  const before = sends;
  const res = await post({ 'x-test-biz': 'HOSTING' });
  assert.equal(res.status, 200);
  assert.equal(sends, before + 1);
});

test('delivery yang sama kedua kali dijawab duplicate tanpa kirim ulang', async () => {
  const headers = { 'x-test-biz': 'PPOB', 'x-tristan-delivery': 'delv-uji-0001' };
  const first = await post(headers);
  assert.equal(first.status, 200);
  const body1 = await first.json();
  assert.equal(body1.duplicate, undefined);

  const before = sends;
  const second = await post(headers);
  assert.equal(second.status, 200);
  const body2 = await second.json();
  assert.equal(body2.duplicate, true);
  assert.equal(body2.skipped_duplicates, 1);
  assert.equal(sends, before, 'tidak boleh mengirim ulang');
});

test('delivery sama untuk bisnis lain tidak saling menelan', async () => {
  const before = sends;
  const res = await post({ 'x-test-biz': 'SMM', 'x-tristan-delivery': 'delv-uji-0001' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).duplicate, undefined);
  assert.equal(sends, before + 1);
});

test('delivery tidak valid ditolak 400', async () => {
  const res = await post({ 'x-test-biz': 'HOSTING', 'x-tristan-delivery': 'x' });
  assert.equal(res.status, 400);
});

test('rate limit per lini bisnis mengembalikan 429 + Retry-After', async () => {
  process.env.INTERNAL_SEND_RATE_PER_MIN = '3';
  try {
    let last;
    for (let i = 0; i < 5; i += 1) {
      // bisnis unik supaya tidak bercampur dengan uji sebelumnya
      last = await post({ 'x-test-biz': 'RATELIMIT', 'x-tristan-delivery': `delv-uji-rl-${i}` });
      if (last.status === 429) break;
    }
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers.get('retry-after')) >= 1);
  } finally {
    delete process.env.INTERNAL_SEND_RATE_PER_MIN;
  }
});
