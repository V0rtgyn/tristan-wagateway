/**
 * Uji modul pacing: jeda acak, kuota bergulir, jeda penerima, pencegah
 * duplikat, klasifikasi galat batas laju, dan mundur eksponensial.
 *
 * Jalankan: node --test test/pacing.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.WA_PACE_MIN_MS = '250';
process.env.WA_PACE_MAX_MS = '350';
process.env.WA_PACE_HOURLY_LIMIT = '2';
process.env.WA_PACE_DAILY_LIMIT = '10';
process.env.WA_PACE_RECIPIENT_GAP_MS = '1000';
process.env.WA_PACE_DEDUPE_WINDOW_MS = '400';
process.env.WA_PACE_BACKOFF_BASE_MS = '5000';

const pacing = await import('../server/pacing.js');

test('jeda acak: pesan kedua perangkat yang sama menunggu sesuai rentang', async () => {
  const t0 = Date.now();
  const a = await pacing.acquireSlot('dev-uji-1', { jid: '6281111@s.whatsapp.net' });
  const t1 = Date.now();
  const b = await pacing.acquireSlot('dev-uji-1', { jid: '6282222@s.whatsapp.net' });
  const t2 = Date.now();
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  // Pesan pertama boleh langsung; pesan kedua menunggu minimal jeda dasar.
  assert.ok(t2 - t1 >= 200, `jeda terlalu pendek: ${t2 - t1}ms`);
  assert.ok(t2 - t0 < 2000, `jeda terlalu panjang: ${t2 - t0}ms`);
});

test('kuota jam: lebih dari batas mengembalikan penundaan, bukan kegagalan', async () => {
  await pacing.acquireSlot('dev-uji-2', { jid: '6283333@s.whatsapp.net' });
  pacing.noteSent('dev-uji-2', '6283333@s.whatsapp.net', 'satu');
  await pacing.acquireSlot('dev-uji-2', { jid: '6284444@s.whatsapp.net' });
  pacing.noteSent('dev-uji-2', '6284444@s.whatsapp.net', 'dua');
  const slot = await pacing.acquireSlot('dev-uji-2', { jid: '6285555@s.whatsapp.net' });
  assert.equal(Boolean(slot.ok), false);
  assert.equal(slot.reason, 'kuota-jam');
  assert.ok(slot.deferMs >= 30_000);
});

test('jeda penerima: nomor yang sama terlalu cepat ditunda', async () => {
  await pacing.acquireSlot('dev-uji-3', { jid: '6286666@s.whatsapp.net' });
  const slot = await pacing.acquireSlot('dev-uji-3', { jid: '6286666@s.whatsapp.net' });
  assert.equal(Boolean(slot.ok), false);
  assert.equal(slot.reason, 'jeda-penerima');
});

test('pencegah duplikat: isi identik terdeteksi, beda isi tidak', () => {
  const jid = '6287777@s.whatsapp.net';
  assert.equal(pacing.isDuplicate('dev-uji-4', jid, 'Halo'), false);
  assert.equal(pacing.isDuplicate('dev-uji-4', jid, 'Halo'), true);
  assert.equal(pacing.isDuplicate('dev-uji-4', jid, 'Halo lagi'), false);
});

test('klasifikasi galat: batas laju dikenali, galat biasa tidak', () => {
  assert.equal(pacing.isRateLimitError(new Error('rate-overlimit')), true);
  assert.equal(pacing.isRateLimitError({ output: { statusCode: 429 } }), true);
  assert.equal(pacing.isRateLimitError(new Error('Connection Closed')), false);
  assert.equal(pacing.isTransientError(new Error('Connection Closed')), true);
  assert.equal(pacing.isTransientError(new Error('Isi pesan kosong.')), false);
});

test('mundur eksponensial: setiap batas laju memperpanjang jeda perangkat', async () => {
  pacing.resetDevice('dev-uji-5');
  const d1 = pacing.noteRateLimited('dev-uji-5');
  const d2 = pacing.noteRateLimited('dev-uji-5');
  assert.ok(d2 > d1, `mundur kedua (${d2}) harus lebih lama dari pertama (${d1})`);
  const slot = await pacing.acquireSlot('dev-uji-5', { jid: '6288888@s.whatsapp.net' });
  assert.equal(Boolean(slot.ok), false);
  assert.equal(slot.reason, 'mundur-batas-laju');
  const status = pacing.pacingStatus('dev-uji-5');
  assert.equal(status.paused, true);
  assert.ok(status.strikes >= 2);
});

test('reset perangkat menghapus status mundur dan kuota', async () => {
  pacing.resetDevice('dev-uji-5');
  const status = pacing.pacingStatus('dev-uji-5');
  assert.equal(status.paused, false);
  assert.equal(status.hourlySent, 0);
  const slot = await pacing.acquireSlot('dev-uji-5', { jid: '6289999@s.whatsapp.net' });
  assert.equal(slot.ok, true);
});
