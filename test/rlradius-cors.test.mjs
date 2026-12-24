/**
 * Uji allowlist CORS vendor RLRADIUS `/send-message` (B-29/W-02):
 * origin eksplisit diizinkan (termasuk trailing slash preflight), tanpa
 * wildcard saat env kosong/`*`, origin asing ditolak.
 *   node --test test/rlradius-cors.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

const { rlRadiusAllowedOrigins, rlRadiusCors, rlRadiusPreflight } =
  await import('../server/rlradius-cors.js');

const app = express();
app.options(['/send-message', '/send-message/'], rlRadiusPreflight);
app.post('/send-message', rlRadiusCors, (req, res) => {
  res.json({ status: true, message: 'Parameter salah' });
});
const server = app.listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

test.after(() => server.close());

test.beforeEach(() => {
  delete process.env.RLRADIUS_CORS_ORIGIN;
});

const preflight = (route, origin) => fetch(`${base}${route}`, {
  method: 'OPTIONS',
  headers: origin ? { origin } : {},
});

test('env kosong: preflight origin asing fail-closed tanpa wildcard', async () => {
  const res = await preflight('/send-message', 'https://panel.asing.test');
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.notEqual(res.headers.get('access-control-allow-origin'), '*');
});

test('origin eksplisit diizinkan, termasuk preflight trailing slash (F-07)', async () => {
  process.env.RLRADIUS_CORS_ORIGIN = 'https://panel.vendor.test,https://admin.vendor.test/';
  for (const route of ['/send-message', '/send-message/']) {
    const res = await preflight(route, 'https://panel.vendor.test');
    assert.equal(res.status, 204, route);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://panel.vendor.test');
    assert.match(res.headers.get('vary') || '', /Origin/i);
    assert.match(res.headers.get('access-control-allow-headers') || '', /X-Rl-Token/i);
  }
  const normalized = await preflight('/send-message', 'https://admin.vendor.test');
  assert.equal(normalized.status, 204);
  assert.equal(normalized.headers.get('access-control-allow-origin'), 'https://admin.vendor.test');
});

test('origin di luar allowlist ditolak; wildcard eksplisit diabaikan', async () => {
  process.env.RLRADIUS_CORS_ORIGIN = 'https://panel.vendor.test';
  const blocked = await preflight('/send-message', 'https://panel.asing.test');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);

  process.env.RLRADIUS_CORS_ORIGIN = '*';
  const wildcard = await preflight('/send-message', 'https://panel.asing.test');
  assert.equal(wildcard.status, 403);
  assert.equal(wildcard.headers.get('access-control-allow-origin'), null);
});

test('request POST non-browser tanpa Origin tetap dilayani tanpa header CORS', async () => {
  process.env.RLRADIUS_CORS_ORIGIN = 'https://panel.vendor.test';
  const res = await fetch(`${base}/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sender: '62811', number: '62822', message: 'halo' }),
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('POST dengan origin diizinkan mendapat ACAO; origin asing tidak', async () => {
  process.env.RLRADIUS_CORS_ORIGIN = 'https://panel.vendor.test';
  const allowed = await fetch(`${base}/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://panel.vendor.test' },
    body: '{}',
  });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://panel.vendor.test');

  const other = await fetch(`${base}/send-message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://panel.asing.test' },
    body: '{}',
  });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('daftar origin dinormalisasi dan entri tidak valid diabaikan', () => {
  assert.deepEqual(
    rlRadiusAllowedOrigins('https://a.test/, https://b.test, ftp://c.test, bukan-url, *'),
    ['https://a.test', 'https://b.test'],
  );
  assert.deepEqual(rlRadiusAllowedOrigins(''), []);
});
