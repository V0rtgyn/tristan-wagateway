/**
 * Uji formalisasi vendor RLRADIUS (Ed25519 + replay guard) — Batch K.
 *   node --test test/rlradius.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  DEFAULT_RL_PUBLIC_KEY,
  RL_SKEW_SECONDS,
  ReplayGuard,
  loadRlPublicKey,
  verifyRlPayload,
} from '../server/rlradius-signature.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const derB64 = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const key = loadRlPublicKey(derB64);
const now = 1_766_102_400;
const raw = JSON.stringify({ sender: '628111111111', number: '628222222222', message: 'Halo' });
const sign = (trace, body, priv = privateKey) =>
  crypto.sign(null, Buffer.from(`${trace}\n${body}`, 'utf8'), priv).toString('hex');

test('kunci publik vendor bawaan dapat dimuat (Ed25519)', () => {
  const def = loadRlPublicKey();
  assert.equal(def.asymmetricKeyType, 'ed25519');
  assert.equal(
    def.export({ format: 'der', type: 'spki' }).toString('base64'),
    DEFAULT_RL_PUBLIC_KEY,
  );
});

test('tanda tangan Ed25519 valid diterima; body diubah/dikunci lain ditolak', () => {
  const trace = String(now);
  const token = sign(trace, raw);
  assert.equal(token.length, 128);
  assert.equal(verifyRlPayload({ trace, token, rawBody: raw, key, nowSec: now }), true);
  assert.equal(verifyRlPayload({ trace, token, rawBody: `${raw} `, key, nowSec: now }), false);
  assert.equal(verifyRlPayload({ trace: `${trace}0`, token, rawBody: raw, key, nowSec: now }), false);
  const other = crypto.generateKeyPairSync('ed25519').publicKey;
  assert.equal(verifyRlPayload({ trace, token, rawBody: raw, key: other, nowSec: now }), false);
});

test('validasi format dan jendela waktu ±300 detik', () => {
  const trace = String(now);
  const token = sign(trace, raw);
  assert.equal(verifyRlPayload({ trace, token, rawBody: raw, key, nowSec: now + RL_SKEW_SECONDS }), true);
  assert.equal(verifyRlPayload({ trace, token, rawBody: raw, key, nowSec: now + RL_SKEW_SECONDS + 1 }), false);
  assert.equal(verifyRlPayload({ trace: 'bukan-angka', token, rawBody: raw, key, nowSec: now }), false);
  assert.equal(verifyRlPayload({ trace, token: token.slice(0, 126), rawBody: raw, key, nowSec: now }), false);
  assert.equal(verifyRlPayload({ trace, token: 'zz' + token.slice(2), rawBody: raw, key, nowSec: now }), false);
  assert.equal(verifyRlPayload({ trace, token: '', rawBody: raw, key, nowSec: now }), false);
});

function fakeRes(statusCode = 200) {
  const res = new EventEmitter();
  res.statusCode = statusCode;
  return res;
}

test('replay guard: token sama ditolak; klaim dilepas bila respons ≥ 400', () => {
  let clock = 1000;
  const guard = new ReplayGuard({ now: () => clock, ttlMs: 60_000 });
  const res200 = fakeRes(200);
  assert.equal(guard.claim('AA', res200), true);
  res200.emit('finish');
  // Sukses tetap tercatat → replay ditolak.
  assert.equal(guard.claim('AA', fakeRes(200)), false);
  // Token berbeda boleh.
  const res400 = fakeRes(400);
  assert.equal(guard.claim('BB', res400), true);
  assert.equal(guard.claim('BB', fakeRes(200)), false); // masih pending
  res400.emit('finish');
  // Gagal validasi → boleh dicoba ulang.
  assert.equal(guard.claim('BB', fakeRes(200)), true);
  // Setelah TTL kedaluwarsa, token lama boleh lagi.
  clock += 60_001;
  assert.equal(guard.claim('AA', fakeRes(200)), true);
});

test('replay guard: kapasitas dibatasi', () => {
  const guard = new ReplayGuard({ max: 2, now: () => 1000 });
  guard.claim('A', fakeRes(200));
  guard.claim('B', fakeRes(200));
  guard.claim('C', fakeRes(200));
  assert.equal(guard.seen.size, 2);
  assert.equal(guard.seen.has('A'), false);
});
