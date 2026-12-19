/**
 * Uji penjaga WebSocket RLRADIUS (Fase 3.3):
 *   node --test test/rlradius-ws-guard.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAllowedDevices,
  isDeviceAllowed,
  createConnectionRateLimiter,
  WS_RATE_MAX,
} from '../server/rlradius-ws-guard.js';

test('parseAllowedDevices memisah koma dan membuang kosong', () => {
  assert.deepEqual(parseAllowedDevices('dev_a, dev_b ,,'), ['dev_a', 'dev_b']);
  assert.deepEqual(parseAllowedDevices(''), []);
  assert.deepEqual(parseAllowedDevices(null), []);
});

test('isDeviceAllowed: allowlist kosong = semua perangkat (legacy)', () => {
  assert.equal(isDeviceAllowed('dev_a', []), true);
  assert.equal(isDeviceAllowed('dev_a', ['dev_b']), false);
  assert.equal(isDeviceAllowed('dev_b', ['dev_b']), true);
  assert.equal(isDeviceAllowed('', ['dev_b']), false);
});

test('rate limiter per koneksi menolak setelah batas jendela', () => {
  let t = 1000;
  const limiter = createConnectionRateLimiter({ max: 3, windowMs: 1000, now: () => t });
  assert.equal(limiter.allow(), true);
  assert.equal(limiter.allow(), true);
  assert.equal(limiter.allow(), true);
  assert.equal(limiter.allow(), false);
  t += 1000;
  assert.equal(limiter.allow(), true);
});

test('rate limiter default memakai ambang WS_RATE_MAX', () => {
  const limiter = createConnectionRateLimiter();
  for (let i = 0; i < WS_RATE_MAX; i += 1) assert.equal(limiter.allow(), true);
  assert.equal(limiter.allow(), false);
});
