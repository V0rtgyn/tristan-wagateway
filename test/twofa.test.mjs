/**
 * Uji 2FA TOTP dan kewajiban 2FA untuk admin.
 * Jalankan: node --test test/twofa.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gw-twofa-'));
process.env.DATA_DIR = dir;
process.env.JWT_SECRET = 'uji-rahasia-yang-cukup-panjang-untuk-tes';

const { db } = await import('../server/db.js');
const auth = await import('../server/auth.js');
const { generateSecret, totpAt, verifyTotp } = await import('../server/totp.js');

test('TOTP menghasilkan kode 6 digit yang valid dan menolak kode salah', () => {
  const secret = generateSecret();
  const code = totpAt(secret);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotp(secret, code), true);
  assert.equal(verifyTotp(secret, code === '000000' ? '111111' : '000000'), false);
  assert.equal(verifyTotp(secret, 'abc'), false);
});

test('admin tanpa 2FA ditolak di endpoint non-auth, diizinkan setelah 2FA aktif', () => {
  db.prepare(
    "INSERT INTO users (id, name, email, password_hash, plan, is_admin, created_at) VALUES ('usr_admin', 'Admin', 'admin@contoh.id', 'x', 'free', 1, '2026-12-01')",
  ).run();
  const admin = () => db.prepare("SELECT * FROM users WHERE id = 'usr_admin'").get();
  const token = auth.signToken(admin());

  const passes = (url) => {
    let ok = false;
    try {
      auth.requireAuth(
        { cookies: { [auth.COOKIE_NAME]: token }, headers: {}, originalUrl: url },
        {},
        () => {
          ok = true;
        },
      );
    } catch {
      ok = false;
    }
    return ok;
  };

  assert.equal(passes('/api/stats'), false, 'admin tanpa 2FA harus ditolak');
  assert.equal(passes('/api/auth/me'), true, 'endpoint auth tetap terbuka untuk enrollment');

  db.prepare("INSERT INTO user_twofa (user_id, secret, enabled_at) VALUES ('usr_admin', ?, '2026-12-19')").run(generateSecret());
  assert.equal(passes('/api/stats'), true, 'admin dengan 2FA dapat mengakses API');
});
