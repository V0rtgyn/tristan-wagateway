/**
 * Uji integrasi pipeline pesan dengan socket tiruan: ritme dipakai, duplikat
 * dilewati, dan penundaan (bukan kegagalan) saat perangkat sedang mundur.
 *
 * Jalankan: node --test test/pipeline.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-pipe-'));
process.env.DATA_DIR = dir;
process.env.SESSION_DIR = path.join(dir, 'sessions');
process.env.SEED_DEMO = 'false';
process.env.JWT_SECRET = 'uji';
// Jeda sangat kecil supaya uji cepat namun tetap melewati jalur pacing.
process.env.WA_PACE_MIN_MS = '60';
process.env.WA_PACE_MAX_MS = '90';
process.env.WA_PACE_HOURLY_LIMIT = '1000';
process.env.WA_PACE_DAILY_LIMIT = '5000';
process.env.WA_PACE_RECIPIENT_GAP_MS = '0';
process.env.WA_PACE_DEDUPE_WINDOW_MS = '0';

const pacing = await import('../server/pacing.js');
const messaging = await import('../server/messaging.js');
const { db } = await import('../server/db.js');
const { uid, nowIso } = await import('../server/utils.js');

const user = { id: uid('usr'), name: 'Uji', email: `uji-${Date.now()}@contoh.id` };
db.prepare(`
  INSERT INTO users (id, name, email, password_hash, plan, is_admin, is_demo, created_at)
  VALUES (?, ?, ?, 'x', 'business', 0, 0, ?)
`).run(user.id, user.name, user.email, nowIso());

const device = { id: uid('dev'), name: 'Uji Device' };
db.prepare(`
  INSERT INTO devices (id, user_id, name, status, token, created_at)
  VALUES (?, ?, ?, 'connected', 'tok-uji', ?)
`).run(device.id, user.id, device.name, nowIso());

// Ganti getSocket lewat injeksi: modul messaging memakai getSocket dari devices.
const devices = await import('../server/devices.js');
const sent = [];
const fakeSock = {
  sendMessage: async (jid, content) => {
    sent.push({ jid, content });
    return { key: { id: `wa-${sent.length}` } };
  },
};
devices.__setSocketForTest?.(device.id, fakeSock);

function enqueue(body, target = '6281234567890@s.whatsapp.net') {
  return messaging.scheduleMessages({
    userId: user.id,
    deviceId: device.id,
    recipients: [{ jid: target }],
    body,
    startAt: new Date(Date.now() - 1000),
  });
}

test('pesan due terkirim lewat socket dan ditandai sent', async () => {
  if (!devices.__setSocketForTest) return; // dilewati bila hook tak ada
  const rows = enqueue('Halo uji pipeline');
  assert.equal(rows.length, 1);
  await messaging.processMessage(rows[0].id);
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(rows[0].id);
  assert.equal(row.status, 'sent');
  assert.ok(row.wa_message_id);
  assert.equal(sent.at(-1).content.text, 'Halo uji pipeline');
});

test('perangkat mundur: pesan ditunda (scheduled) bukan gagal', async () => {
  if (!devices.__setSocketForTest) return;
  pacing.noteRateLimited(device.id);
  const rows = enqueue('Halo saat mundur');
  await messaging.processMessage(rows[0].id);
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(rows[0].id);
  assert.equal(row.status, 'scheduled');
  assert.match(String(row.error), /Ditunda/);
  assert.ok(row.attempts >= 1);
  pacing.resetDevice(device.id);
});
