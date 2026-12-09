/**
 * Uji perlindungan SSRF (server/ssrf.js) untuk URL media dan webhook.
 *
 * Jalankan: node --test test/ssrf.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const { isBlockedAddress, assertSafeUrl, safeRequest, fetchMedia } = await import('../server/ssrf.js');

test('alamat privat, loopback, link-local, CGNAT dan metadata ditolak', () => {
  for (const ip of [
    '127.0.0.1', '10.0.32.247', '172.16.5.4', '192.168.1.1', '100.64.0.1',
    '169.254.169.254', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1',
    '64:ff9b::a00:1', '2002:a00:1::1', 'ff02::1',
  ]) {
    assert.equal(isBlockedAddress(ip), true, `${ip} seharusnya diblokir`);
  }
});

test('alamat publik diizinkan', () => {
  for (const ip of ['8.8.8.8', '1.1.1.1', '104.16.0.1', '2606:4700:4700::1111']) {
    assert.equal(isBlockedAddress(ip), false, `${ip} seharusnya diizinkan`);
  }
});

test('skema selain http/https dan URL rusak ditolak', async () => {
  for (const url of ['file:///etc/passwd', 'ftp://example.com/a', 'gopher://x', 'bukan url', '']) {
    await assert.rejects(assertSafeUrl(url), { code: 'ESSRF' }, url);
  }
});

test('IP literal internal ditolak termasuk notasi desimal/hex dan IPv6', async () => {
  for (const url of [
    'http://127.0.0.1:3210/api/health',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://[::1]/',
    'http://[::ffff:7f00:1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://10.0.32.1/',
  ]) {
    await assert.rejects(assertSafeUrl(url), { code: 'ESSRF' }, url);
  }
});

test('nama host yang resolve ke loopback ditolak saat validasi dan saat koneksi', async () => {
  await assert.rejects(assertSafeUrl('http://localhost:3210/'), { code: 'ESSRF' });
  await assert.rejects(safeRequest('http://localhost:1/'), { code: 'ESSRF' });
  await assert.rejects(fetchMedia('http://localhost/x.png'), { code: 'ESSRF' });
});

test('server internal tidak pernah dihubungi, juga untuk webhook POST', async () => {
  let hits = 0;
  const server = http.createServer((req, res) => {
    hits += 1;
    res.end('rahasia');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await assert.rejects(fetchMedia(`http://127.0.0.1:${port}/`), { code: 'ESSRF' });
    await assert.rejects(safeRequest(`http://localhost:${port}/`, { method: 'POST', body: '{}' }), { code: 'ESSRF' });
    assert.equal(hits, 0);
  } finally {
    server.close();
  }
});
