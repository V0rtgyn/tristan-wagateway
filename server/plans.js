/**
 * Katalog paket berbayar dan metode pembayaran SUIPAY.
 *
 * Harga di sini adalah sumber kebenaran untuk checkout. Tampilan klien memuat
 * katalog ini lewat /api/billing/config agar harga tidak tersebar di beberapa
 * tempat.
 */
export const PLAN_CATALOG = [
  {
    id: 'free',
    name: 'Gratis',
    price: 0,
    message_limit: 500,
    device_limit: 1,
    description: 'Untuk mencoba dan kebutuhan personal.',
    features: ['1 perangkat WhatsApp', '500 pesan per bulan', 'Dashboard & API lengkap', 'Webhook standar'],
    purchasable: false,
    rank: 0,
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 39000,
    message_limit: 3000,
    device_limit: 2,
    description: 'Untuk personal, freelancer, dan UMKM yang baru mulai.',
    features: [
      '2 perangkat WhatsApp',
      '3.000 pesan per bulan',
      'Dashboard & API lengkap',
      'Siaran massal & penjadwalan',
      'Webhook standar',
      'Dukungan email',
    ],
    purchasable: true,
    rank: 1,
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 99000,
    message_limit: 10000,
    device_limit: 3,
    description: 'Pilihan favorit bisnis yang sedang tumbuh.',
    features: [
      '3 perangkat WhatsApp',
      '10.000 pesan per bulan',
      'Siaran massal & penjadwalan',
      'Template tanpa batas',
      'Webhook + signature',
      'Dukungan prioritas',
    ],
    purchasable: true,
    rank: 2,
  },
  {
    id: 'business',
    name: 'Bisnis',
    price: 299000,
    message_limit: 1000000,
    device_limit: 10,
    description: 'Untuk operasional dengan volume tinggi.',
    features: [
      '10 perangkat WhatsApp',
      '1.000.000 pesan per bulan',
      'Semua fitur Pro',
      'Kuota siaran lebih besar',
      'Prioritas antrean pengiriman',
      'Pendampingan integrasi',
    ],
    purchasable: true,
    rank: 3,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    price: 999000,
    message_limit: 5000000,
    device_limit: 25,
    description: 'Untuk korporat, agency, dan operasional multi-cabang.',
    features: [
      '25 perangkat WhatsApp',
      '5.000.000 pesan per bulan',
      'Semua fitur Bisnis',
      'Prioritas tertinggi antrean pengiriman',
      'Pendampingan integrasi dedicated',
      'Dukungan prioritas 24/7',
    ],
    purchasable: true,
    rank: 4,
  },
];

const PLAN_MAP = new Map(PLAN_CATALOG.map((plan) => [plan.id, plan]));

export const PAID_PLAN_IDS = PLAN_CATALOG.filter((plan) => plan.purchasable).map((plan) => plan.id);
export const PLAN_MONTHS = [1, 3, 6, 12];
export const MIN_PAYMENT_AMOUNT = 10000;
export const CURRENCY = 'IDR';

export function getPlan(planId) {
  return PLAN_MAP.get(String(planId || '').trim()) || null;
}

export function isPaidPlan(planId) {
  return PAID_PLAN_IDS.includes(String(planId || '').trim());
}

/** Peringkat paket mengikuti urutan katalog: free < starter < pro < bisnis < enterprise. */
export function planRank(planId) {
  return getPlan(planId)?.rank ?? 0;
}

export function publicPlans() {
  return PLAN_CATALOG.map((plan) => ({ ...plan, features: [...plan.features] }));
}

// Kode bank Virtual Account yang didukung SUIPAY.
export const VA_BANKS = [
  { code: 'BCA', name: 'Bank BCA' },
  { code: 'BRI', name: 'Bank BRI' },
  { code: 'MANDIRI', name: 'Bank Mandiri' },
  { code: 'BNI', name: 'Bank BNI 46' },
  { code: 'BSI', name: 'BSI (Bank Syariah Indonesia)' },
  { code: 'PERMATA', name: 'Bank Permata' },
  { code: 'CIMB', name: 'Bank CIMB Niaga' },
  { code: 'DANAMON', name: 'Bank Danamon Indonesia' },
  { code: 'OCBC', name: 'Bank OCBC NISP' },
  { code: 'HANA', name: 'Bank Hana' },
];

const VA_BANK_CODES = new Set(VA_BANKS.map((bank) => bank.code));

/**
 * Metode pembayaran yang dibuka untuk pelanggan. `bank_code` dipakai apa adanya
 * pada request SUIPAY (QRIS dan e-wallet memakai kode tetap).
 */
export const PAY_METHODS = [
  {
    id: 'ID_QRIS',
    label: 'QRIS',
    kind: 'qris',
    bank_code: 'QRIS',
    description: 'Scan QR dengan GoPay, OVO, DANA, ShopeePay, atau m-banking.',
  },
  {
    id: 'ID_VA',
    label: 'Virtual Account',
    kind: 'va',
    bank_code: null,
    banks: VA_BANKS,
    description: 'Bayar lewat ATM, m-banking, atau aplikasi bank.',
  },
  {
    id: 'ID_GOPAY',
    label: 'GoPay',
    kind: 'ewallet',
    bank_code: 'GOPAY',
    description: 'Bayar langsung dari saldo GoPay.',
  },
  {
    id: 'ID_OVO',
    label: 'OVO',
    kind: 'ewallet',
    bank_code: 'OVO',
    description: 'Bayar langsung dari saldo OVO.',
  },
  {
    id: 'ID_DANA',
    label: 'DANA',
    kind: 'ewallet',
    bank_code: 'DANA',
    description: 'Bayar langsung dari saldo DANA.',
  },
  {
    id: 'ID_SHOPEEPAY',
    label: 'ShopeePay',
    kind: 'ewallet',
    bank_code: 'SHOPEEPAY',
    description: 'Bayar langsung dari saldo ShopeePay.',
  },
  {
    id: 'ID_LINKAJA',
    label: 'LinkAja',
    kind: 'ewallet',
    bank_code: 'LINKAJA',
    description: 'Bayar langsung dari saldo LinkAja.',
  },
];

const METHOD_MAP = new Map(PAY_METHODS.map((method) => [method.id, method]));

export function getPayMethod(methodId) {
  return METHOD_MAP.get(String(methodId || '').trim()) || null;
}

export function resolveBankCode(method, requestedBankCode) {
  if (!method) return null;
  if (method.kind !== 'va') return method.bank_code;
  const code = String(requestedBankCode || '').trim().toUpperCase();
  return VA_BANK_CODES.has(code) ? code : null;
}

export function paymentMethodLabel(methodId, bankCode) {
  const method = getPayMethod(methodId);
  if (!method) return methodId || '—';
  if (method.kind === 'va' && bankCode) return `${method.label} ${bankCode}`;
  return method.label;
}