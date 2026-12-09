/**
 * Uji placeholder mesin pengiriman (server/recipients.js).
 *
 * Jalankan: node --test test/placeholders.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const { renderTemplate } = await import('../server/recipients.js');

const NOW = new Date('2026-12-07T07:35:00Z'); // 14.35 WIB, Senin
const ctx = {
  recipient: {
    name: 'Budi Santoso',
    phone: '6281234567890@s.whatsapp.net',
    email: 'budi@contoh.id',
    city: 'Bandung',
    tags: 'vip, pelanggan',
  },
  device: { name: 'Notifikasi Billing', phone: '6282121418880' },
  sender: { email: 'billing@tristan.center' },
  vars: {
    order_id: 'TRX-88213',
    total_amount: 'Rp150.000',
    tracking_number: 'JX12345678',
    invoice: 'INV-2026-001',
    paket: 'Bisnis',
    harga: 'Rp299.000',
    jatuh_tempo: '10 Januari 2027',
    produk: 'Hosting Starter',
  },
  now: NOW,
};

test('nama depan dan nama lengkap', () => {
  assert.equal(renderTemplate('Halo {{nama}}', ctx), 'Halo Budi');
  assert.equal(renderTemplate('Halo {{name}}', ctx), 'Halo Budi');
  assert.equal(renderTemplate('Halo {{first_name}}', ctx), 'Halo Budi');
  assert.equal(renderTemplate('Halo {{nama_lengkap}}', ctx), 'Halo Budi Santoso');
  assert.equal(renderTemplate('Halo {{full_name}}', ctx), 'Halo Budi Santoso');
});

test('nama kosong dan nama grup memakai fallback "Kak"', () => {
  assert.equal(renderTemplate('Halo {{nama}}', { ...ctx, recipient: { name: null } }), 'Halo Kak');
  assert.equal(
    renderTemplate('Halo {{nama_lengkap}}', { ...ctx, recipient: { name: 'Grup WhatsApp' } }),
    'Halo Kak',
  );
});

test('nomor penerima tanpa akhiran JID', () => {
  assert.equal(renderTemplate('Nomor {{phone}}', ctx), 'Nomor 6281234567890');
  assert.equal(renderTemplate('Nomor {{nomor}}', ctx), 'Nomor 6281234567890');
  assert.equal(renderTemplate('Nomor {{number}}', ctx), 'Nomor 6281234567890');
});

test('data pelanggan dari buku kontak', () => {
  assert.equal(renderTemplate('Email: {{email}}', ctx), 'Email: budi@contoh.id');
  assert.equal(renderTemplate('Kota: {{kota}}', ctx), 'Kota: Bandung');
  assert.equal(renderTemplate('Tag: {{tag}}', ctx), 'Tag: vip, pelanggan');
});

test('tanggal, waktu, dan salam mengikuti zona WIB', () => {
  assert.equal(renderTemplate('{{tanggal}}', ctx), '7 Desember 2026');
  assert.equal(renderTemplate('{{date}}', ctx), '7 Desember 2026');
  assert.equal(renderTemplate('{{hari}}', ctx), 'Senin');
  assert.equal(renderTemplate('{{bulan}}', ctx), 'Desember');
  assert.equal(renderTemplate('{{tahun}}', ctx), '2026');
  assert.equal(renderTemplate('{{waktu}}', ctx), '14.35 WIB');
  assert.equal(renderTemplate('{{time}}', ctx), '14.35 WIB');
  // 14:35 WIB → salam "Siang".
  assert.equal(renderTemplate('Selamat {{salam}}', ctx), 'Selamat Siang');
  assert.equal(renderTemplate('Selamat {greeting}', ctx), 'Selamat Siang');
});

test('salam mengikuti jam: pagi, sore, malam', () => {
  const c = (hourUtc, expected) => {
    const d = new Date(Date.UTC(2026, 11, 7, hourUtc, 0, 0));
    assert.equal(renderTemplate('{{salam}}', { ...ctx, now: d }), expected);
  };
  c(0, 'Pagi'); // 07:00 WIB
  c(4, 'Siang'); // 11:00 WIB
  c(9, 'Sore'); // 16:00 WIB
  c(14, 'Malam'); // 21:00 WIB
});

test('data transaksi dari variabel', () => {
  assert.equal(renderTemplate('Pesanan {{order_id}}', ctx), 'Pesanan TRX-88213');
  assert.equal(renderTemplate('Total {{total_amount}}', ctx), 'Total Rp150.000');
  assert.equal(renderTemplate('Resi {{tracking_number}}', ctx), 'Resi JX12345678');
  assert.equal(renderTemplate('Invoice {{invoice}}', ctx), 'Invoice INV-2026-001');
  assert.equal(renderTemplate('Paket {{paket}}', ctx), 'Paket Bisnis');
  assert.equal(renderTemplate('Harga {{harga}}', ctx), 'Harga Rp299.000');
  assert.equal(renderTemplate('Tempo {{jatuh_tempo}}', ctx), 'Tempo 10 Januari 2027');
  assert.equal(renderTemplate('Produk {{produk}}', ctx), 'Produk Hosting Starter');
});

test('identitas pengirim', () => {
  assert.equal(renderTemplate('Dari {{pengirim}}', ctx), 'Dari Notifikasi Billing');
  assert.equal(renderTemplate('Balas ke {{nomor_pengirim}}', ctx), 'Balas ke 6282121418880');
  assert.equal(renderTemplate('CS: {sender}', ctx), 'CS: 6282121418880');
  assert.equal(renderTemplate('Kontak: {{email_pengirim}}', ctx), 'Kontak: billing@tristan.center');
});

test('gaya penulisan kurung tunggal dan persen', () => {
  assert.equal(renderTemplate('Halo {nama}', ctx), 'Halo Budi');
  assert.equal(renderTemplate('Halo %name%', ctx), 'Halo Budi');
  assert.equal(renderTemplate('Total %total%', ctx), 'Total Rp150.000');
});

test('teks biasa tidak berubah meski memakai kurung/persen', () => {
  assert.equal(renderTemplate('Diskon 100% sampai 30%', ctx), 'Diskon 100% sampai 30%');
  assert.equal(renderTemplate('Objek {nama_lengkap_json: true}', ctx), 'Objek {nama_lengkap_json: true}');
});

test('placeholder tak dikenal dibiarkan apa adanya', () => {
  assert.equal(renderTemplate('Halo {{otp}}', ctx), 'Halo {{otp}}');
  assert.equal(renderTemplate('{{nama}} {{tidak_ada}}', ctx), 'Budi {{tidak_ada}}');
});

test('token dikenal tanpa data menjadi kosong (bukan mentah)', () => {
  assert.equal(renderTemplate('Order {{order_id}}', { now: NOW }), 'Order ');
  assert.equal(renderTemplate('Email {{email}}', { now: NOW }), 'Email ');
});

test('spasi di dalam kurung kurawal tetap dikenali', () => {
  assert.equal(renderTemplate('Halo {{ nama }} dan {{ phone }}', ctx), 'Halo Budi dan 6281234567890');
});

test('vars per penerima menimpa vars global', () => {
  const result = renderTemplate('{{order_id}}', {
    ...ctx,
    recipient: { ...ctx.recipient, vars: { order_id: 'TRX-99999' } },
  });
  assert.equal(result, 'TRX-99999');
});
