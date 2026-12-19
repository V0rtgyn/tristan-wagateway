/**
 * Uji tanda tangan internal v1 + Idempotency-Key untuk endpoint `/send`.
 *   node --test test/internal-signature.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-internal-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';
const keys = { ppob: crypto.randomBytes(32).toString('hex') };
process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify(keys);

const { db } = await import('../server/db.js');
const { idempotencyGuard } = await import('../server/idempotency.js');
const { logSignature, requireInternalSignature } = await import('../server/internal-signature.js');

const app = express();
app.use(express.json({
  verify: (req, res, buf) => {
    req.rawBody = buf.toString('utf8');
  },
}));
app.use(express.urlencoded({
  extended: false,
  verify: (req, res, buf) => {
    if (typeof req.rawBody === 'undefined') req.rawBody = buf.toString('utf8');
  },
}));
let calls = 0;
const sendHandler = (req, res) => {
  calls += 1;
  if (req.get('x-fail') === '1') {
    const err = new Error('gagal uji');
    err.status = 500;
    throw err;
  }
  if (req.get('x-big') === '1') {
    return res.json({ status: true, data: Array.from({ length: 2000 }, (_, i) => ({ id: `msg_${i}`, target: '6281234567890' })) });
  }
  return res.json({ status: true, mode: req.signatureMode, calls });
};
app.post('/send', logSignature, requireInternalSignature, idempotencyGuard, sendHandler);
app.post('/api/v1/send', logSignature, requireInternalSignature, idempotencyGuard, sendHandler);
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ status: false, reason: err.message });
});
const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function signedBody(body, { secret = keys.ppob, ts = Math.floor(Date.now() / 1000) } = {}) {
  const v1 = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  return `t=${ts},v1=${v1}`;
}

async function callSend(body, headers = {}) {
  return fetch(`${base}/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });
}

test('tanpa header signature tetap diterima sebagai legacy', async () => {
  const res = await callSend(JSON.stringify({ target: '62811', message: 'halo' }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).mode, 'legacy');
});

test('v1 valid diterima dan kid dibaca dari header', async () => {
  const body = JSON.stringify({ target: '62811', message: 'v1' });
  const res = await callSend(body, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': signedBody(body),
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).mode, 'v1');
});

test('v1 palsu, kedaluwarsa, atau kid tak dikenal ditolak 401', async () => {
  const body = JSON.stringify({ target: '62811', message: 'x' });
  const forged = await callSend(body, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`,
  });
  assert.equal(forged.status, 401);

  const old = Math.floor(Date.now() / 1000) - 600;
  const expired = await callSend(body, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': signedBody(body, { ts: old }),
  });
  assert.equal(expired.status, 401);

  const unknown = await callSend(body, {
    'x-tristan-key-id': 'tidak-ada',
    'x-tristan-signature': signedBody(body),
  });
  assert.equal(unknown.status, 401);
});

test('idempotensi: replay dengan kunci sama, konflik payload 422', async () => {
  const body = JSON.stringify({ target: '62811', message: 'sekali' });
  const key = 'ppob:test:replay';
  const headers = { 'idempotency-key': key };
  const first = await callSend(body, headers);
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.calls >= 1, true);

  const before = calls;
  const second = await callSend(body, headers);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('idempotent-replay'), 'true');
  assert.deepEqual(await second.json(), firstBody);
  assert.equal(calls, before, 'handler tidak boleh dipanggil ulang');

  const other = JSON.stringify({ target: '62811', message: 'beda' });
  const conflict = await callSend(other, headers);
  assert.equal(conflict.status, 422);
});

test('idempotensi: kunci sedang diproses 409, format kunci salah 400', async () => {
  const body = JSON.stringify({ target: '62811', message: 'sibuk' });
  const key = 'ppob:test:busy';
  db.prepare(`
    INSERT INTO idempotency_keys (key, scope, fingerprint, state, created_at, expires_at)
    VALUES (?, 'POST /send', 'x', 'in_progress', ?, ?)`)
    .run(key, Date.now(), Date.now() + 60_000);
  const busy = await callSend(body, { 'idempotency-key': key });
  assert.equal(busy.status, 409);
  assert.equal(busy.headers.get('retry-after'), '1');

  const invalid = await callSend(body, { 'idempotency-key': 'pendek' });
  assert.equal(invalid.status, 400);
});

test('idempotensi: klaim macet diambil alih setelah 60 detik', async () => {
  const body = JSON.stringify({ target: '62811', message: 'pulih' });
  const key = 'ppob:test:stale';
  db.prepare(`
    INSERT INTO idempotency_keys (key, scope, fingerprint, state, created_at, expires_at)
    VALUES (?, 'POST /send', 'x', 'in_progress', ?, ?)`)
    .run(key, Date.now() - 120_000, Date.now() + 60_000);
  const res = await callSend(body, { 'idempotency-key': key });
  assert.equal(res.status, 200);
});

test('v1 atas form-urlencoded dan kid wajib', async () => {
  const form = new URLSearchParams({ target: '62811', message: 'form v1' }).toString();
  const res = await fetch(`${base}/send`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-tristan-key-id': 'ppob',
      'x-tristan-signature': signedBody(form),
    },
    body: form,
  });
  assert.equal(res.status, 200);

  const noKid = await fetch(`${base}/send`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-tristan-signature': signedBody(form),
    },
    body: form,
  });
  assert.equal(noKid.status, 401);
});

test('idempotensi: alias /api/v1/send berbagi ruang kunci, 5xx melepas klaim, respons besar diringkas', async () => {
  const body = JSON.stringify({ target: '62811', message: 'alias' });
  const key = 'ppob:test:alias';
  const first = await callSend(body, { 'idempotency-key': key });
  assert.equal(first.status, 200);
  const second = await fetch(`${base}/api/v1/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': key },
    body,
  });
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('idempotent-replay'), 'true');

  // 5xx melepas klaim → retry kunci sama diproses lagi.
  const failKey = 'ppob:test:fail';
  const failBody = JSON.stringify({ target: '62811', message: 'gagal dulu' });
  const failed = await callSend(failBody, { 'idempotency-key': failKey, 'x-fail': '1' });
  assert.equal(failed.status, 500);
  const retried = await callSend(failBody, { 'idempotency-key': failKey });
  assert.equal(retried.status, 200);

  // Respons > 64 KB disimpan sebagai ringkasan, bukan data mentah.
  const bigKey = 'ppob:test:big';
  const bigBody = JSON.stringify({ target: '62811', message: 'besar' });
  const big = await callSend(bigBody, { 'idempotency-key': bigKey, 'x-big': '1' });
  assert.equal(big.status, 200);
  const bigReplay = await callSend(bigBody, { 'idempotency-key': bigKey });
  assert.equal(bigReplay.headers.get('idempotent-replay'), 'true');
  const summary = await bigReplay.json();
  assert.equal(summary.truncated, true);
  assert.equal(summary.data, undefined);
});

test('metrik wa_send_stats tercatat per mode/status', async () => {
  const row = db.prepare("SELECT count FROM wa_send_stats WHERE signature_mode = 'legacy'").get();
  assert.ok(row && row.count > 0);
  const invalid = db.prepare("SELECT count FROM wa_send_stats WHERE signature_mode = 'v1-invalid'").get();
  assert.ok(invalid && invalid.count > 0);
});

test('idempotensi: baris kedaluwarsa tidak diputar ulang', async () => {
  const body = JSON.stringify({ target: '62811', message: 'kedaluwarsa' });
  const key = 'ppob:test:expired';
  db.prepare(`
    INSERT INTO idempotency_keys (key, scope, fingerprint, state, response_status, response_body, created_at, expires_at)
    VALUES (?, 'POST /send', 'x', 'completed', 200, '{"status":true,"lama":true}', ?, ?)`)
    .run(key, Date.now() - 90_000_000, Date.now() - 1_000);
  const res = await callSend(body, { 'idempotency-key': key });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.lama, undefined);
});

test('kunci per kid dapat dibatasi ke pemilik perangkat (TH-08)', async () => {
  const body = JSON.stringify({ target: '62811', message: 'pemilik' });
  const secret = keys.ppob;
  process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify({ ppob: { secret, user_ids: ['usr_lain'] } });
  const blocked = await callSend(body, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': signedBody(body),
  });
  assert.equal(blocked.status, 401, 'pemilik tidak cocok harus ditolak');

  process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify({ ppob: { secret, user_ids: [] } });
  const open = await callSend(body, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': signedBody(body),
  });
  assert.equal(open.status, 200, 'user_ids kosong = tanpa batasan');

  process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify(keys);
});
