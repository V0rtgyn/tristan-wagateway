/**
 * Uji sesi JWT: sesi lama gugur setelah token_version dinaikkan.
 *
 * Jalankan: node --test test/auth.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-auth-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';

const { db } = await import('../server/db.js');
const auth = await import('../server/auth.js');

db.prepare(
  "INSERT INTO users (id, name, email, password_hash, plan, created_at) VALUES ('usr_uji', 'Uji', 'uji@contoh.id', 'x', 'free', '2026-12-01')",
).run();
const user = () => db.prepare("SELECT * FROM users WHERE id = 'usr_uji'").get();
const passes = (token) => {
  let ok = false;
  try {
    auth.requireAuth({ cookies: { [auth.COOKIE_NAME]: token }, headers: {} }, {}, () => {
      ok = true;
    });
  } catch {
    ok = false;
  }
  return ok;
};

test('sesi gugur setelah revokeSessions (ganti kata sandi/keluar)', () => {
  const old = auth.signToken(user());
  assert.equal(passes(old), true);
  auth.revokeSessions('usr_uji');
  assert.equal(passes(old), false);
  assert.equal(passes(auth.signToken(user())), true);
});
