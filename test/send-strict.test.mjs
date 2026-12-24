/**
 * Uji saklar bertahap signature `/send` (B-29/W-01):
 * off (legacy 200), warn (200 + metrik), enforce (401 tanpa HMAC v1),
 * override per perangkat (DB/env) dan per business_code (env).
 *   node --test test/send-strict.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-send-strict-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';
const keys = { ppob: crypto.randomBytes(32).toString('hex') };
process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify(keys);
// Mulai dari default (legacy diterima); tiap uji mengatur env sendiri.
for (const name of [
  'TRISTAN_SEND_SIGNATURE_MODE',
  'TRISTAN_REQUIRE_SEND_SIGNATURE',
  'TRISTAN_SEND_SIGNATURE_DEVICE_MODES',
  'TRISTAN_SEND_SIGNATURE_BUSINESS_MODES',
  'TRISTAN_INTERNAL_BUSINESS_USERS',
  'TRISTAN_INTERNAL_SEND_KEYS',
]) delete process.env[name];

const { db } = await import('../server/db.js');
const { deviceTokenAuth } = await import('../server/auth.js');
const {
  logSignature,
  requireSendSignature,
  sendSignaturePolicy,
} = await import('../server/internal-signature.js');
const { default: internalRouter } = await import('../server/routes/internal.js');

const USER_ID = 'usr_b29';
const DEVICE_ID = 'dev_b29';
const DEVICE_TOKEN = crypto.randomBytes(24).toString('hex');
db.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)')
  .run(USER_ID, 'Uji B29', 'b29@example.test', 'x');
db.prepare('INSERT INTO devices (id, user_id, name, token) VALUES (?, ?, ?, ?)')
  .run(DEVICE_ID, USER_ID, 'Perangkat Uji', DEVICE_TOKEN);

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

const sendHandler = (req, res) => {
  res.json({
    status: true,
    mode: req.signatureMode,
    policy: req.signaturePolicy,
    policy_source: req.signaturePolicySource,
    warn: Boolean(req.signatureWarning),
  });
};
app.post('/send', deviceTokenAuth, logSignature, requireSendSignature, sendHandler);
app.post('/api/v1/send', deviceTokenAuth, logSignature, requireSendSignature, sendHandler);
// Pakai router internal nyata agar rantai deviceTokenAuthOptional + internalKeyAuth
// + kebijakan strict ikut teruji (WG-B29-01).
app.use('/api/internal', internalRouter);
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

test.beforeEach(() => {
  for (const name of [
    'TRISTAN_SEND_SIGNATURE_MODE',
    'TRISTAN_REQUIRE_SEND_SIGNATURE',
    'TRISTAN_SEND_SIGNATURE_DEVICE_MODES',
    'TRISTAN_SEND_SIGNATURE_BUSINESS_MODES',
    'TRISTAN_INTERNAL_BUSINESS_USERS',
    'TRISTAN_INTERNAL_SEND_KEYS',
  ]) delete process.env[name];
  process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify(keys);
  db.prepare('UPDATE devices SET signature_mode = NULL WHERE id = ?').run(DEVICE_ID);
});

const body = (message = 'halo') => JSON.stringify({ target: '62811', message });

function signed(raw, { secret = keys.ppob, kid = 'ppob', ts = Math.floor(Date.now() / 1000) } = {}) {
  const v1 = crypto.createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
  return { 'x-tristan-key-id': kid, 'x-tristan-signature': `t=${ts},v1=${v1}` };
}

async function callSend(raw, headers = {}, route = '/send') {
  return fetch(`${base}${route}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: DEVICE_TOKEN,
      ...headers,
    },
    body: raw,
  });
}

test('default off: request legacy tanpa signature tetap 200', async () => {
  const res = await callSend(body());
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.mode, 'legacy');
  assert.equal(json.policy, 'off');
  assert.equal(json.policy_source, 'default');
});

test('nilai mode tidak dikenal tidak mengaktifkan enforce (fallback legacy)', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce-typo';
  const res = await callSend(body('typo'));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).policy, 'off');
});

test('warn: legacy tetap 200 dan tercatat di metrik policy', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'warn';
  const res = await callSend(body('warn'));
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.mode, 'legacy');
  assert.equal(json.policy, 'warn');
  assert.equal(json.policy_source, 'global');
  assert.equal(json.warn, true);
  const row = db.prepare(`
    SELECT count FROM wa_send_policy_stats
    WHERE policy = 'warn' AND policy_source = 'global' AND signature_mode = 'legacy' AND status_class = '2xx'`)
    .get();
  assert.ok(row && row.count > 0, 'metrik warn legacy harus tercatat');
});

test('enforce: tanpa signature 401, v1 valid 200, v1 palsu 401', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce';
  const unsigned = await callSend(body('enforce'));
  assert.equal(unsigned.status, 401);

  const raw = body('signed');
  const valid = await callSend(raw, signed(raw));
  assert.equal(valid.status, 200);
  const json = await valid.json();
  assert.equal(json.mode, 'v1');
  assert.equal(json.policy, 'enforce');

  const forged = await callSend(raw, {
    'x-tristan-key-id': 'ppob',
    'x-tristan-signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}`,
  });
  assert.equal(forged.status, 401);

  // Alias /api/v1/send mengikuti kebijakan yang sama.
  const alias = await callSend(body('alias'), {}, '/api/v1/send');
  assert.equal(alias.status, 401);
});

test('alias boolean lama TRISTAN_REQUIRE_SEND_SIGNATURE tetap didukung', async () => {
  process.env.TRISTAN_REQUIRE_SEND_SIGNATURE = '1';
  const blocked = await callSend(body());
  assert.equal(blocked.status, 401);

  process.env.TRISTAN_REQUIRE_SEND_SIGNATURE = '0';
  const allowed = await callSend(body());
  assert.equal(allowed.status, 200);
  assert.equal((await allowed.json()).policy, 'off');
});

test('WG-B29-02: alias dipakai saat MODE kosong; konflik MODE eksplisit diberi peringatan', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = '';
  process.env.TRISTAN_REQUIRE_SEND_SIGNATURE = '1';
  const blocked = await callSend(body('alias kosong'));
  assert.equal(blocked.status, 401);

  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'off';
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  let policy;
  try {
    policy = sendSignaturePolicy({});
  } finally {
    console.warn = original;
  }
  assert.equal(policy.mode, 'off', 'MODE eksplisit menang atas alias');
  assert.equal(policy.source, 'global');
  assert.ok(
    warnings.some((line) => line.includes('bertentangan')),
    'konflik alias vs MODE harus dicatat sebagai peringatan',
  );
});

test('WG-B29-03: DB off menimpa global enforce memicu peringatan sekali', () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce';
  const fakeReq = {
    device: { id: 'dev_warn_only', user_id: 'usr_tanpa', signature_mode: 'off' },
  };
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  let first;
  let second;
  try {
    first = sendSignaturePolicy(fakeReq);
    second = sendSignaturePolicy(fakeReq);
  } finally {
    console.warn = original;
  }
  assert.equal(first.mode, 'off');
  assert.equal(first.source, 'device');
  assert.equal(second.mode, 'off');
  assert.equal(
    warnings.filter((line) => line.includes('menimpa kebijakan')).length,
    1,
    'peringatan override DB hanya sekali',
  );
  assert.equal(warnings.some((line) => line.includes(DEVICE_TOKEN)), false, 'tidak boleh membocorkan token');
});

test('flag per perangkat dari kolom DB aditif (enforce/off override global)', async () => {
  // Global off, perangkat enforce → legacy 401.
  db.prepare('UPDATE devices SET signature_mode = ? WHERE id = ?').run('enforce', DEVICE_ID);
  const blocked = await callSend(body());
  assert.equal(blocked.status, 401);
  const blockedRow = await blocked.json();
  assert.equal(blockedRow.reason.includes('X-Tristan-Signature'), true);

  // Global enforce, perangkat off → legacy tetap 200 untuk rollout bertahap.
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce';
  db.prepare('UPDATE devices SET signature_mode = ? WHERE id = ?').run('off', DEVICE_ID);
  const allowed = await callSend(body());
  assert.equal(allowed.status, 200);
  const json = await allowed.json();
  assert.equal(json.policy, 'off');
  assert.equal(json.policy_source, 'device');
});

test('flag per perangkat dari env TRISTAN_SEND_SIGNATURE_DEVICE_MODES', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_DEVICE_MODES = JSON.stringify({ [DEVICE_ID]: 'enforce' });
  const blocked = await callSend(body());
  assert.equal(blocked.status, 401);

  const raw = body('env device');
  const valid = await callSend(raw, signed(raw));
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).policy_source, 'device_env');
});

test('flag per business_code dari env, dengan override perangkat lebih tinggi', async () => {
  process.env.TRISTAN_INTERNAL_BUSINESS_USERS = JSON.stringify({ PPOB: { user_id: USER_ID } });
  process.env.TRISTAN_SEND_SIGNATURE_BUSINESS_MODES = JSON.stringify({ PPOB: 'warn' });
  const warned = await callSend(body('business warn'));
  assert.equal(warned.status, 200);
  const warnJson = await warned.json();
  assert.equal(warnJson.policy, 'warn');
  assert.equal(warnJson.policy_source, 'business_env');

  process.env.TRISTAN_SEND_SIGNATURE_BUSINESS_MODES = JSON.stringify({ PPOB: 'enforce' });
  const blocked = await callSend(body('business enforce'));
  assert.equal(blocked.status, 401);

  // Perangkat yang belum siap dapat dikecualikan lebih dulu.
  db.prepare('UPDATE devices SET signature_mode = ? WHERE id = ?').run('off', DEVICE_ID);
  const exempt = await callSend(body('business exempt device'));
  assert.equal(exempt.status, 200);
  assert.equal((await exempt.json()).policy_source, 'device');
});

test('WG-B29-01: token perangkat di /api/internal/send-message tunduk kebijakan strict', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce';
  const raw = JSON.stringify({ target: '628123456789', message: 'internal bypass' });
  const internal = (route, headers = {}) => fetch(`${base}${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: DEVICE_TOKEN, ...headers },
    body: raw,
  });

  for (const route of ['/api/internal/send-message', '/api/internal/send-message/']) {
    const denied = await internal(route);
    assert.equal(denied.status, 401, `tanpa HMAC harus ditolak di ${route}`);
  }

  const valid = await internal('/api/internal/send-message', signed(raw));
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).status, true);

  // Mode off: legacy token perangkat tetap 200.
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'off';
  const legacy = await internal('/api/internal/send-message');
  assert.equal(legacy.status, 200);
  assert.equal((await legacy.json()).status, true);

  // Override per perangkat juga berlaku di rute internal.
  db.prepare('UPDATE devices SET signature_mode = ? WHERE id = ?').run('enforce', DEVICE_ID);
  const perDevice = await internal('/api/internal/send-message');
  assert.equal(perDevice.status, 401);
});

test('jalur kunci internal tetap wajib HMAC v1 meski global enforce', async () => {
  process.env.TRISTAN_SEND_SIGNATURE_MODE = 'enforce';
  const sendKey = crypto.randomBytes(32).toString('hex');
  const hmacKey = crypto.randomBytes(32).toString('hex');
  process.env.TRISTAN_INTERNAL_SEND_KEYS = JSON.stringify({ HOSTING: sendKey });
  process.env.TRISTAN_INTERNAL_BUSINESS_USERS = JSON.stringify({ HOSTING: { user_id: USER_ID } });
  process.env.TRISTAN_INTERNAL_KEYS = JSON.stringify({ hosting: hmacKey });

  const raw = JSON.stringify({ business_code: 'HOSTING', target: '628123456789', message: 'internal' });
  const unsigned = await fetch(`${base}/api/internal/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-tristan-internal-key': sendKey },
    body: raw,
  });
  assert.equal(unsigned.status, 401);

  const valid = await fetch(`${base}/api/internal/send-message`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-tristan-internal-key': sendKey,
      ...signed(raw, { secret: hmacKey, kid: 'hosting' }),
    },
    body: raw,
  });
  assert.equal(valid.status, 200);
  assert.equal((await valid.json()).business_code, 'HOSTING');
});
