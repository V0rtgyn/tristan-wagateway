/**
 * Uji verifikasi tanda tangan webhook TristanPay (legacy + format internal v1).
 *   npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyTristanSignatureV1, verifyWebhookSignature } from '../server/tristanpay.js';

const secret = 'whsec-uji-tristan';
const raw = JSON.stringify({ event: 'payment.paid', data: { order_id: 'TRX-1', status: 'paid' } });
const now = Math.floor(Date.now() / 1000);

test('legacy: HMAC(timestamp + raw body) diterima', () => {
  const sig = crypto.createHmac('sha256', secret).update(String(now)).update(raw).digest('hex');
  assert.equal(verifyWebhookSignature(raw, sig, secret, String(now)), true);
  assert.equal(verifyWebhookSignature(raw, sig, secret, String(now - 600)), false);
  assert.equal(verifyWebhookSignature(`${raw} `, sig, secret, String(now)), false);
});

test('v1: HMAC("<t>." + raw body) diterima, palsu/kedaluwarsa ditolak', () => {
  const v1 = crypto.createHmac('sha256', secret).update(String(now)).update('.').update(raw).digest('hex');
  assert.equal(verifyTristanSignatureV1(raw, `t=${now},v1=${v1}`, secret, now), true);
  // Parameter tambahan di masa depan harus diabaikan.
  assert.equal(verifyTristanSignatureV1(raw, `t=${now},kid=pay-1,v1=${v1}`, secret, now), true);
  assert.equal(verifyTristanSignatureV1(raw, `t=${now},v1=${'0'.repeat(64)}`, secret, now), false);
  assert.equal(verifyTristanSignatureV1(raw, `t=${now - 600},v1=${crypto.createHmac('sha256', secret).update(String(now - 600)).update('.').update(raw).digest('hex')}`, secret, now), false);
  // Timestamp dari masa depan > 60 detik ditolak.
  assert.equal(verifyTristanSignatureV1(raw, `t=${now + 120},v1=${crypto.createHmac('sha256', secret).update(String(now + 120)).update('.').update(raw).digest('hex')}`, secret, now), false);
  assert.equal(verifyTristanSignatureV1(raw, 'bukan-header', secret, now), false);
  assert.equal(verifyTristanSignatureV1(raw, `t=${now},v1=${v1}`, '', now), false);
});
