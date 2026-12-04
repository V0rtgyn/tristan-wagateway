import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  CreditCard,
  Crown,
  ExternalLink,
  Landmark,
  QrCode,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api.js';
import {
  cn,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  planMeta,
  planRank,
  statusMeta,
} from '../lib/format.js';
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

const METHOD_ICONS = {
  ID_QRIS: QrCode,
  ID_VA: Landmark,
  ID_GOPAY: Wallet,
  ID_OVO: Wallet,
  ID_DANA: Wallet,
  ID_SHOPEEPAY: Wallet,
  ID_LINKAJA: Wallet,
};

const PAYMENT_TONES = {
  success: 'bg-brand-50 text-brand-700 ring-brand-600/15',
  pending: 'bg-amber-50 text-amber-700 ring-amber-600/15',
  processing: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  failed: 'bg-rose-50 text-rose-700 ring-rose-600/15',
};

function PaymentStatus({ status }) {
  const meta = statusMeta(status);
  return (
    <Badge className={PAYMENT_TONES[status] || meta.className} dot={meta.dot}>
      {meta.label}
    </Badge>
  );
}

function methodIcon(methodId) {
  return METHOD_ICONS[methodId] || CreditCard;
}

function CheckoutModal({ open, plan, config, user, onClose, checkout, paymentError }) {
  const methods = config?.methods || [];
  const [months, setMonths] = useState(1);
  const [methodId, setMethodId] = useState('ID_QRIS');
  const [bankCode, setBankCode] = useState('BCA');
  const [form, setForm] = useState({ name: '', email: '', phone: '' });

  useEffect(() => {
    if (!open || !plan) return;
    setMonths(1);
    setMethodId(methods[0]?.id || 'ID_QRIS');
    setBankCode(methods.find((method) => method.kind === 'va')?.banks?.[0]?.code || 'BCA');
    setForm({ name: user?.name || '', email: user?.email || '', phone: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.id, user?.id]);

  const method = methods.find((item) => item.id === methodId) || methods[0];
  const total = (Number(plan?.price) || 0) * months;
  const fields = checkout.error?.fields || {};

  const submit = (event) => {
    event.preventDefault();
    if (!plan) return;
    checkout.mutate({
      plan: plan.id,
      months,
      pay_method: methodId,
      ...(method?.kind === 'va' ? { bank_code: bankCode } : {}),
      customer_name: form.name,
      customer_email: form.email,
      customer_phone: form.phone,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={plan ? `Berlangganan ${plan.name}` : 'Berlangganan'}
      description="Pilih durasi dan metode pembayaran. Paket aktif otomatis setelah pembayaran dikonfirmasi."
      size="lg"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400">Total pembayaran</p>
            <p className="text-[17px] font-extrabold tracking-tight text-ink-900">{formatCurrency(total)}</p>
          </div>
          <div className="flex items-center gap-2 sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={checkout.isPending}>
              Batal
            </Button>
            <Button type="submit" form="billing-checkout-form" variant="brand" loading={checkout.isPending}>
              Buat pembayaran
            </Button>
          </div>
        </div>
      }
    >
      <form id="billing-checkout-form" onSubmit={submit} className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[12.5px] font-bold text-ink-800">Durasi langganan</p>
            <span className="text-[11px] text-ink-400">{formatCurrency(plan?.price || 0)} / bulan</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(config?.months || [1, 3, 6, 12]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setMonths(value)}
                aria-pressed={months === value}
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-center transition',
                  months === value
                    ? 'border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/10'
                    : 'border-ink-200 bg-white hover:border-ink-300 hover:bg-ink-25',
                )}
              >
                <span className="block text-[13px] font-extrabold text-ink-900">{value} bulan</span>
                <span className="mt-0.5 block text-[10px] font-semibold text-ink-400">
                  {formatCurrency((Number(plan?.price) || 0) * value)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-bold text-ink-800">Metode pembayaran</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {methods.map((item) => {
              const Icon = methodIcon(item.id);
              const active = methodId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMethodId(item.id)}
                  aria-pressed={active}
                  className={cn(
                    'flex items-start gap-2.5 rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-brand-500 bg-brand-50/50 ring-2 ring-brand-500/10'
                      : 'border-ink-200 bg-white hover:border-ink-300 hover:bg-ink-25',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset',
                      active
                        ? 'bg-brand-600 text-white ring-brand-600'
                        : 'bg-ink-50 text-ink-500 ring-ink-100',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12px] font-bold text-ink-800">{item.label}</span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-ink-400">
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {method?.kind === 'va' ? (
            <div className="mt-3">
              <Field label="Bank penerbit Virtual Account" error={fields.bank_code}>
                <Select value={bankCode} onChange={(event) => setBankCode(event.target.value)}>
                  {(method.banks || []).map((bank) => (
                    <option key={bank.code} value={bank.code}>
                      {bank.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-ink-100 bg-ink-25/50 p-4">
          <p className="text-[12px] font-bold text-ink-800">Data pelanggan</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Nama" required error={fields.customer_name}>
              <Input
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Nama lengkap"
                invalid={Boolean(fields.customer_name)}
              />
            </Field>
            <Field label="Email" required error={fields.customer_email}>
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="nama@email.com"
                invalid={Boolean(fields.customer_email)}
              />
            </Field>
            <Field label="Nomor HP" hint="opsional" error={fields.customer_phone} className="sm:col-span-2">
              <Input
                value={form.phone}
                onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
                placeholder="08123456789"
                inputMode="tel"
                invalid={Boolean(fields.customer_phone)}
              />
            </Field>
          </div>
        </div>

        {paymentError ? (
          <Callout tone="rose" icon={AlertTriangle} title="Gagal membuat pembayaran">
            {paymentError}
          </Callout>
        ) : null}
      </form>
    </Modal>
  );
}

function PaymentModal({ open, payment, config, onClose, onSync, syncing, onRetry, syncError }) {
  const methods = config?.methods || [];
  const method = methods.find((item) => item.id === payment?.pay_method);
  const plan = config?.plans?.find((item) => item.id === payment?.plan);
  const status = payment?.status || 'pending';
  const success = status === 'success';
  const failed = status === 'failed';
  const actionUrl = payment?.payment_link || payment?.actions?.find((action) => action?.url)?.url || null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={success ? 'Pembayaran berhasil' : failed ? 'Pembayaran gagal' : 'Selesaikan pembayaran'}
      description={
        success
          ? `Paket ${plan?.name || payment?.plan_name || payment?.plan} sudah aktif.`
          : `${payment?.plan_name || plan?.name || 'Paket'} · ${payment?.months || 1} bulan`
      }
      size="lg"
      footer={
        success ? (
          <Button variant="brand" onClick={onClose}>
            Selesai
          </Button>
        ) : (
          <>
            <Button variant="outline" onClick={onClose}>
              Tutup
            </Button>
            {failed ? (
              <Button variant="brand" onClick={() => onRetry?.(payment)}>
                Coba lagi
              </Button>
            ) : (
              <Button variant="brand" onClick={onSync} loading={syncing} leftIcon={RefreshCw}>
                Cek status
              </Button>
            )}
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-ink-25/70 px-4 py-3 ring-1 ring-inset ring-ink-100">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400">Nomor pesanan</p>
            <p className="truncate font-mono text-[12px] font-bold text-ink-800">{payment?.order_id}</p>
          </div>
          <PaymentStatus status={status} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ['Paket', plan?.name || payment?.plan_name || payment?.plan],
            ['Durasi', `${payment?.months || 1} bulan`],
            ['Metode', payment?.pay_method_label || method?.label || payment?.pay_method],
            ['Total', formatCurrency(payment?.amount)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-ink-100 px-3.5 py-2.5">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">{label}</p>
              <p className="mt-0.5 truncate text-[12.5px] font-bold text-ink-800">{value}</p>
            </div>
          ))}
        </div>

        {success ? (
          <Callout tone="brand" icon={CheckCircle2} title="Langganan aktif">
            Pembayaran Anda sudah dikonfirmasi dan paket langsung berlaku. Terima kasih!
          </Callout>
        ) : failed ? (
          <Callout tone="rose" icon={AlertTriangle} title="Pembayaran tidak berhasil">
            {payment?.notes || 'Status pembayaran gagal. Silakan buat pembayaran baru untuk mencoba lagi.'}
          </Callout>
        ) : payment?.qris_content ? (
          <div className="rounded-xl border border-ink-200 bg-white p-4 text-center">
            <p className="text-[12px] font-bold text-ink-800">Scan QRIS untuk membayar</p>
            <p className="mt-0.5 text-[10.5px] text-ink-400">
              Buka aplikasi e-wallet atau m-banking, lalu scan kode di bawah.
            </p>
            <img
              src={api.billing.qrUrl(payment.id)}
              alt={`QRIS pembayaran ${payment.order_id}`}
              className="mx-auto mt-3 h-52 w-52 rounded-xl border border-ink-100 bg-white p-2"
            />
            <p className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-semibold text-ink-400">
              <Clock3 className="h-3 w-3" /> Status diperbarui otomatis. Jangan tutup halaman sebelum selesai.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-ink-200 bg-white p-4">
            <p className="text-[12px] font-bold text-ink-800">
              {method?.kind === 'va' ? 'Selesaikan pembayaran Virtual Account' : 'Selesaikan pembayaran e-wallet'}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
              {method?.kind === 'va'
                ? 'Buka halaman pembayaran untuk melihat nomor Virtual Account dan instruksi transfer dari bank yang dipilih.'
                : 'Buka halaman pembayaran untuk menyelesaikan transaksi menggunakan saldo e-wallet Anda.'}
            </p>
            {actionUrl ? (
              <a
                href={actionUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonClass({ variant: 'brand', size: 'sm', className: 'mt-3 w-full sm:w-auto' })}
              >
                Buka halaman pembayaran <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <p className="mt-3 text-[10.5px] text-ink-400">
                Tautan pembayaran belum tersedia. Klik "Cek status" beberapa saat lagi.
              </p>
            )}
          </div>
        )}

        {syncError ? (
          <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-amber-700">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Status terakhir gagal dimuat: {syncError}
          </p>
        ) : null}

        <div className="flex items-start gap-2 text-[10px] leading-relaxed text-ink-400">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
          Pembayaran diproses oleh SUIPAY. Tristan tidak menyimpan data kartu atau kredensial perbankan Anda.
        </div>
      </div>
    </Modal>
  );
}

export default function Billing() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [payment, setPayment] = useState(null);
  const [syncError, setSyncError] = useState('');
  const notifiedRef = useRef(null);
  const autoOpenedRef = useRef(null);

  const { data: meData, isLoading: meLoading } = useQuery({ queryKey: ['me'], queryFn: api.me });
  const configQuery = useQuery({ queryKey: ['billing', 'config'], queryFn: api.billing.config });
  const paymentsQuery = useQuery({
    queryKey: ['billing', 'payments'],
    queryFn: () => api.billing.payments({ limit: 10 }),
    refetchInterval: 30_000,
  });
  const user = meData?.user;
  const config = configQuery.data;
  const plans = useMemo(() => (config?.plans || []).filter((plan) => plan.purchasable), [config]);
  const payments = paymentsQuery.data?.items || [];
  const currentPlan = planMeta(user?.plan);
  const currentPlanMeta = config?.plans?.find((plan) => plan.id === user?.plan);
  const userPlanRank = planRank(user?.plan);
  const highestPlanRank = plans.reduce((highest, plan) => Math.max(highest, planRank(plan.id)), 0);
  const atHighestPlan = userPlanRank > 0 && userPlanRank >= highestPlanRank;

  const paymentQuery = useQuery({
    queryKey: ['billing', 'payment', payment?.id],
    queryFn: () => api.billing.payment(payment.id, { sync: true }),
    enabled: Boolean(payment?.id) && payment?.status !== 'success',
    refetchInterval: (query) => {
      const status = query.state.data?.payment?.status;
      if (!status || status === 'success' || status === 'failed') return false;
      return 10000;
    },
  });

  useEffect(() => {
    const data = paymentQuery.data;
    if (!data?.payment) return;
    setPayment(data.payment);
    if (data.sync_error) setSyncError(data.sync_error);
    if (data.payment.status === 'success' && notifiedRef.current !== data.payment.id) {
      notifiedRef.current = data.payment.id;
      toast.success('Pembayaran berhasil. Paket Anda sudah aktif.', 'Langganan diperbarui');
      queryClient.invalidateQueries({ queryKey: ['me'] });
      queryClient.invalidateQueries({ queryKey: ['billing', 'payments'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    }
  }, [paymentQuery.data, queryClient, toast]);

  const returnOrder = searchParams.get('order');
  const returnQuery = useQuery({
    queryKey: ['billing', 'lookup', returnOrder],
    queryFn: () => api.billing.payment(returnOrder, { sync: true }),
    enabled: Boolean(returnOrder && user),
    retry: false,
  });

  useEffect(() => {
    const data = returnQuery.data;
    if (!data?.payment) return;
    setPayment(data.payment);
    setSyncError(data.sync_error || '');
    if (autoOpenedRef.current !== data.payment.id) {
      autoOpenedRef.current = data.payment.id;
      if (data.payment.status !== 'success') {
        toast.info('Pembayaran ditemukan. Selesaikan pembayaran Anda.', 'Menunggu pembayaran');
      }
    }
    setSearchParams({}, { replace: true });
  }, [returnQuery.data, setSearchParams, toast]);

  useEffect(() => {
    if (!returnQuery.isError) return;
    toast.error(returnQuery.error?.message || 'Pembayaran tidak ditemukan.');
    setSearchParams({}, { replace: true });
  }, [returnQuery.isError, returnQuery.error, setSearchParams, toast]);

  const checkout = useMutation({
    mutationFn: api.billing.checkout,
    onSuccess: (data) => {
      setCheckoutPlan(null);
      setSyncError('');
      setPayment(data.payment);
      queryClient.invalidateQueries({ queryKey: ['billing', 'payments'] });
    },
    onError: (error) => toast.error(error.message),
  });

  const syncMutation = useMutation({
    mutationFn: (id) => api.billing.syncPayment(id),
    onSuccess: (data) => {
      setSyncError('');
      setPayment(data.payment);
      if (data.payment?.status === 'success') {
        queryClient.invalidateQueries({ queryKey: ['me'] });
        queryClient.invalidateQueries({ queryKey: ['billing', 'payments'] });
        queryClient.invalidateQueries({ queryKey: ['stats'] });
        toast.success('Pembayaran berhasil. Paket Anda sudah aktif.');
      } else {
        toast.info('Status pembayaran belum berubah.');
      }
    },
    onError: (error) => toast.error(error.message),
  });

  const openCheckout = (plan) => {
    checkout.reset();
    setCheckoutPlan(plan);
  };

  const retryPayment = (failedPayment) => {
    const plan = plans.find((item) => item.id === failedPayment?.plan);
    setPayment(null);
    if (plan) openCheckout(plan);
  };

  const checkoutEnabled = Boolean(config?.checkout_enabled);
  const showConfigWarning = config && (!checkoutEnabled || !config.webhook_ready);

  if (configQuery.isLoading || meLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-32 rounded-2xl" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-72 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paket & Pembayaran"
        description="Kelola langganan, perpanjang paket, dan lihat riwayat pembayaran Anda."
        actions={
          <Button
            variant="outline"
            size="md"
            onClick={() => paymentsQuery.refetch()}
            loading={paymentsQuery.isFetching}
            leftIcon={RefreshCw}
          >
            Muat ulang
          </Button>
        }
      />

      {showConfigWarning ? (
        <Callout
          tone="amber"
          icon={AlertTriangle}
          title={checkoutEnabled ? 'Webhook pembayaran belum dikonfigurasi' : 'Pembayaran online belum aktif'}
        >
          {checkoutEnabled
            ? 'API SUIPAY sudah terhubung, tetapi Webhook Signing Secret belum diisi. Pembayaran tidak akan mengaktifkan paket otomatis.'
            : 'Admin platform belum mengatur API key SUIPAY. Paket berbayar belum dapat dibeli saat ini.'}
        </Callout>
      ) : null}

      <div className="relative overflow-hidden rounded-2xl bg-ink-950 p-5 text-white shadow-float sm:p-6">
        <div className="pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-400/20 bg-brand-400/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-brand-300">
              <Sparkles className="h-2.5 w-2.5" /> Paket aktif
            </span>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <h2 className="text-[26px] font-extrabold tracking-tight">{currentPlan.name}</h2>
              <span className="text-[12px] font-semibold text-ink-400">
                {currentPlanMeta?.price ? `${formatCurrency(currentPlanMeta.price)} / bulan` : 'Gratis selamanya'}
              </span>
            </div>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-ink-400">
              {currentPlan.description}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] text-ink-400">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-3 w-3 text-brand-400" />
                {user?.plan_expires_at
                  ? `Aktif hingga ${formatDate(user.plan_expires_at)}`
                  : user?.plan === 'free'
                    ? 'Paket gratis tanpa batas waktu'
                    : 'Tanpa batas waktu'}
              </span>
              <span className="flex items-center gap-1.5">
                <Zap className="h-3 w-3 text-brand-400" />
                {formatNumber(currentPlanMeta?.message_limit || currentPlan.messageLimit)} pesan / bulan
              </span>
              <span className="flex items-center gap-1.5">
                <Smartphone className="h-3 w-3 text-brand-400" />
                {formatNumber(currentPlanMeta?.device_limit || currentPlan.deviceLimit)} perangkat
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {atHighestPlan ? (
              <Badge className="bg-white/10 text-amber-200 ring-white/15" dot="bg-amber-300">
                <Crown className="h-3 w-3" /> Paket tertinggi
              </Badge>
            ) : (
              <Button
                variant="white"
                size="md"
                rightIcon={ArrowRight}
                onClick={() => {
                  const target =
                    user?.plan === 'free'
                      ? plans.find((plan) => plan.id === 'pro') || plans[0]
                      : plans.find((plan) => plan.id === user?.plan) ||
                        plans.find((plan) => plan.id !== user?.plan) ||
                        plans[0];
                  if (target) openCheckout(target);
                }}
                disabled={!checkoutEnabled}
              >
                {user?.plan === 'free' ? 'Upgrade paket' : 'Perpanjang paket'}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan) => {
          const active = user?.plan === plan.id;
          const lowerPlan = planRank(plan.id) < userPlanRank;
          return (
            <Card key={plan.id} className={cn('relative overflow-hidden p-5', active && 'ring-2 ring-brand-500/20')}>
              {active ? (
                <span className="absolute right-4 top-4 rounded-full bg-brand-50 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.1em] text-brand-700 ring-1 ring-inset ring-brand-600/15">
                  Aktif
                </span>
              ) : null}
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
                  {plan.id === 'business' || plan.id === 'enterprise' ? (
                    <Crown className="h-4 w-4" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <p className="text-[14px] font-bold text-ink-900">{plan.name}</p>
                  <p className="text-[10.5px] text-ink-400">{plan.description}</p>
                </div>
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-[28px] font-extrabold tracking-tight text-ink-900">
                  {formatCurrency(plan.price)}
                </span>
                <span className="text-[11px] text-ink-400">/ bulan</span>
              </div>
              <ul className="mt-4 space-y-2">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-[11.5px] text-ink-600">
                    <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                    {feature}
                  </li>
                ))}
              </ul>
              <Button
                variant={active ? 'outline' : 'brand'}
                className="mt-5 w-full"
                onClick={() => openCheckout(plan)}
                disabled={!checkoutEnabled || lowerPlan}
                rightIcon={ArrowRight}
              >
                {active
                  ? 'Perpanjang paket'
                  : lowerPlan
                    ? 'Paket lebih rendah'
                    : `Pilih ${plan.name}`}
              </Button>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-inset ring-ink-100">
              <ReceiptText className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Riwayat pembayaran</h2>
              <p className="text-[11px] text-ink-400">Semua transaksi langganan dari akun ini.</p>
            </div>
          </div>
          <Badge className="bg-ink-50 text-ink-600 ring-ink-200">
            {formatNumber(paymentsQuery.data?.total || payments.length)} transaksi
          </Badge>
        </div>

        {paymentsQuery.isError ? (
          <div className="flex items-center justify-between gap-3 px-5 py-6">
            <p className="text-[12px] text-ink-500">Riwayat pembayaran gagal dimuat.</p>
            <Button variant="outline" size="sm" onClick={() => paymentsQuery.refetch()} leftIcon={RefreshCw}>
              Coba lagi
            </Button>
          </div>
        ) : paymentsQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : payments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-5 py-3">Pesanan</th>
                  <th className="px-3 py-3">Paket</th>
                  <th className="px-3 py-3 text-right">Nominal</th>
                  <th className="px-3 py-3">Metode</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Tanggal</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {payments.map((item) => (
                  <tr key={item.id} className="transition hover:bg-ink-25/60">
                    <td className="px-5 py-3">
                      <p className="font-mono text-[11px] font-semibold text-ink-700">{item.order_id}</p>
                      <p className="mt-0.5 text-[10px] text-ink-400">{item.months} bulan</p>
                    </td>
                    <td className="px-3 py-3 text-[11.5px] font-semibold text-ink-700">
                      {item.plan_name || planMeta(item.plan).name}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <p className="text-[11.5px] font-bold text-ink-800">{formatCurrency(item.amount)}</p>
                      {item.net_amount ? (
                        <p className="text-[9.5px] text-ink-400">Bersih {formatCurrency(item.net_amount)}</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-[11px] text-ink-500">{item.pay_method_label}</td>
                    <td className="px-3 py-3">
                      <PaymentStatus status={item.status} />
                    </td>
                    <td className="px-3 py-3 text-[10.5px] text-ink-400">
                      {formatDateTime(item.paid_at || item.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {item.status === 'pending' || item.status === 'processing' ? (
                        <Button
                          variant="soft"
                          size="xs"
                          onClick={() => {
                            setSyncError('');
                            setPayment(item);
                          }}
                        >
                          Lanjutkan
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={CreditCard}
            title="Belum ada pembayaran"
            description="Pilih paket di atas untuk memulai langganan. Riwayat transaksi akan muncul di sini."
          />
        )}
      </Card>

      <Callout tone="slate" icon={ShieldCheck}>
        Pembayaran diproses oleh SUIPAY melalui Virtual Account, QRIS, atau e-wallet. Paket aktif otomatis setelah
        pembayaran dikonfirmasi; jika status tertunda, gunakan tombol "Cek status" pada detail pembayaran.
      </Callout>

      <CheckoutModal
        open={Boolean(checkoutPlan)}
        plan={checkoutPlan}
        config={config}
        user={user}
        checkout={checkout}
        paymentError={checkout.error?.message}
        onClose={() => {
          if (!checkout.isPending) setCheckoutPlan(null);
        }}
      />

      <PaymentModal
        open={Boolean(payment)}
        payment={payment}
        config={config}
        syncError={syncError}
        syncing={syncMutation.isPending}
        onSync={() => {
          if (payment?.id) syncMutation.mutate(payment.id);
        }}
        onRetry={retryPayment}
        onClose={() => setPayment(null)}
      />
    </div>
  );
}