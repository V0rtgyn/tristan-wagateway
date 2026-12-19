/**
 * Uji penentuan IP klien RLRADIUS (Fase 3.3):
 *   node --test test/rlradius-clientip.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp } from '../server/rlradius-clientip.js';

const req = (socketIp, forwarded) => ({
  socket: { remoteAddress: socketIp },
  headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
});

test('tanpa TRUST_PROXY memakai alamat socket', () => {
  delete process.env.RLRADIUS_TRUST_PROXY;
  assert.equal(clientIp(req('172.72.4.10', '203.0.113.9')), '172.72.4.10');
});

test('TRUST_PROXY=1 memakai elemen paling kanan X-Forwarded-For', () => {
  process.env.RLRADIUS_TRUST_PROXY = '1';
  assert.equal(clientIp(req('127.0.0.1', '198.51.100.7, 203.0.113.9')), '203.0.113.9');
  delete process.env.RLRADIUS_TRUST_PROXY;
});

test('alamat IPv4-mapped dinormalisasi', () => {
  delete process.env.RLRADIUS_TRUST_PROXY;
  assert.equal(clientIp(req('::ffff:172.72.4.10')), '172.72.4.10');
  assert.equal(clientIp({ socket: {}, headers: {} }), 'unknown');
});
