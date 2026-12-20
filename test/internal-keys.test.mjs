/**
 * Uji dukungan array kunci per lini bisnis (rotasi tanpa downtime, K30):
 * nilai `{"HOSTING":["kunciBaru","kunciLama"]}` harus menerima keduanya,
 * sedangkan kunci yang tidak terdaftar tetap 401.
 *   node --test test/internal-keys.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-keys-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';
const baru = crypto.randomBytes(32).toString('hex');
const lama = crypto.randomBytes(32).toString('hex');
process.env.TRISTAN_INTERNAL_SEND_KEYS = JSON.stringify({ HOSTING: [baru, lama] });
process.env.TRISTAN_INTERNAL_BUSINESS_USERS = JSON.stringify({ HOSTING: { user_id: 'usr_uji' } });

const { internalKeyAuth } = await import('../server/internal-key.js');

const app = express();
app.use(express.json());
app.post('/api/internal/send-message', internalKeyAuth, (req, res) => {
  res.json({ ok: true, business_code: req.internalSender.businessCode, perBusinessKey: !!req.internalSender.perBusinessKey });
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

const post = (key, business = 'HOSTING') =>
  fetch(`${base}/api/internal/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tristan-internal-key': key },
    body: JSON.stringify({ business_code: business, message: 'halo' }),
  });

test('kunci baru diterima', async () => {
  const res = await post(baru);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).perBusinessKey, true);
});

test('kunci lama masih diterima selama masa transisi', async () => {
  const res = await post(lama);
  assert.equal(res.status, 200);
});

test('kunci acak ditolak 401', async () => {
  const res = await post(crypto.randomBytes(32).toString('hex'));
  assert.equal(res.status, 401);
});

test('kunci HOSTING tidak boleh dipakai untuk business_code lain', async () => {
  const res = await post(baru, 'PPOB');
  assert.equal(res.status, 403);
});
