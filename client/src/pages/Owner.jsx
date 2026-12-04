import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Cpu,
  Crown,
  Database,
  Gauge,
  HardDrive,
  MessageSquare,
  Receipt,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Smartphone,
  Timer,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.js';
import {
  cn,
  connectionMeta,
  formatCurrency,
  formatCurrencyShort,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPhone,
  PLAN_ORDER,
  planMeta,
  relativeTime,
  statusMeta,
} from '../lib/format.js';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  ProgressBar,
  Skeleton,
  StatusBadge,
  useToast,
} from '../components/ui.jsx';

const PLAN_OPTIONS = PLAN_ORDER;
const PLAN_TONE = {
  free: 'bg-ink-50 text-ink-600',
  starter: 'bg-emerald-50 text-emerald-700',
  pro: 'bg-sky-50 text-sky-700',
  business: 'bg-amber-50 text-amber-700',
  enterprise: 'bg-violet-50 text-violet-700',
};
const PLAN_BAR = {
  free: 'bg-ink-400',
  starter: 'bg-emerald-500',
  pro: 'bg-sky-500',
  business: 'bg-amber-500',
  enterprise: 'bg-violet-500',
};
const PLAN_SOURCE = {
  admin: 'Diubah owner',
  signup: 'Pendaftaran',
  owner: 'Akun owner',
  awal: 'Data awal',
  system: 'Sistem',
  payment: 'Pembayaran',
  expired: 'Kedaluwarsa',
};

const PAYMENT_STATUS = {
  success: {
    label: 'Berhasil',
    className: 'bg-brand-50 text-brand-700 ring-brand-600/15',
    dot: 'bg-brand-500',
  },
  pending: {
    label: 'Menunggu',
    className: 'bg-amber-50 text-amber-700 ring-amber-600/15',
    dot: 'bg-amber-500',
  },
  processing: {
    label: 'Diproses',
    className: 'bg-sky-50 text-sky-700 ring-sky-600/15',
    dot: 'bg-sky-500',
  },
  failed: {
    label: 'Gagal',
    className: 'bg-rose-50 text-rose-700 ring-rose-600/15',
    dot: 'bg-rose-500',
  },
};

const MESSAGE_STATUSES = [
  'scheduled',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
  'canceled',
  'pending',
  'received',
];

const DEVICE_FILTERS = [
  { value: 'all', label: 'Semua' },
  { value: 'connected', label: 'Aktif' },
  { value: 'connecting', label: 'Proses' },
  { value: 'disconnected', label: 'Offline' },
];

function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(2)} GB`;
}

function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days} hari ${hours} jam`;
  if (hours > 0) return `${hours} jam ${minutes} menit`;
  return `${minutes} menit`;
}

function StatCard({ icon: Icon, tone, label, value, hint, loading }) {
  if (loading) {
    return (
      <Card className="p-5">
        <div className="flex items-start justify-between">
          <div className="w-full space-y-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-20" />
          </div>
          <Skeleton className="h-10 w-10 rounded-xl" />
        </div>
        <Skeleton className="mt-4 h-3 w-32" />
      </Card>
    );
  }

  return (
    <Card className="group relative overflow-hidden p-5 transition hover:border-ink-300/80 hover:shadow-md hover:shadow-ink-900/[0.03]">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-ink-50 opacity-0 transition group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold text-ink-500">{label}</p>
          <p className="mt-2 text-[27px] font-extrabold leading-none tracking-[-0.03em] text-ink-900">{value}</p>
        </div>
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset', tone)}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <div className="relative mt-3.5 flex items-center gap-1.5 text-[11px] leading-relaxed text-ink-500">{hint}</div>
    </Card>
  );
}

function HealthTile({ icon: Icon, label, value, hint }) {
  return (
    <div className="rounded-xl border border-ink-100 bg-ink-25/70 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-ink-400">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <p className="mt-1.5 truncate text-[14px] font-extrabold tracking-tight text-ink-900">{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[10px] text-ink-400">{hint}</p> : null}
    </div>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const labels = {
    sent: { label: 'Terkirim', dot: 'bg-brand-500' },
    failed: { label: 'Gagal', dot: 'bg-rose-400' },
    incoming: { label: 'Masuk', dot: 'bg-sky-400' },
  };
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 shadow-float">
      <p className="text-[10px] font-semibold text-ink-400">{formatDate(label)}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((item) => (
          <div key={item.dataKey} className="flex items-center justify-between gap-5 text-[11.5px]">
            <span className="flex items-center gap-1.5 text-ink-500">
              <span className={cn('h-1.5 w-1.5 rounded-full', labels[item.dataKey]?.dot || 'bg-ink-400')} />
              {labels[item.dataKey]?.label || item.dataKey}
            </span>
            <span className="font-bold text-ink-800">{formatNumber(item.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function QueryError({
  title = 'Data gagal dimuat',
  description = 'Server tidak merespons atau sesi Anda berakhir. Coba muat ulang.',
  onRetry,
  retrying,
}) {
  return (
    <div className="flex flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-inset ring-rose-200">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[12.5px] font-bold text-ink-900">{title}</p>
          <p className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-ink-500">{description}</p>
        </div>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} loading={retrying} leftIcon={RefreshCw}>
          Coba lagi
        </Button>
      ) : null}
    </div>
  );
}

function monthLabel(value) {
  const [year, month] = String(value || '')
    .split('-')
    .map(Number);
  if (!year || !month) return value || '';
  return new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

function FinanceTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const labels = {
    gross: { label: 'Pendapatan kotor', dot: 'bg-brand-500' },
    net: { label: 'Diterima bersih', dot: 'bg-sky-400' },
    mrr: { label: 'MRR', dot: 'bg-brand-500' },
  };
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 shadow-float">
      <p className="text-[10px] font-semibold text-ink-400">{monthLabel(label)}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((item) => (
          <div
            key={item.dataKey}
            className="flex items-center justify-between gap-5 text-[11.5px]"
          >
            <span className="flex items-center gap-1.5 text-ink-500">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  labels[item.dataKey]?.dot || 'bg-ink-400',
                )}
              />
              {labels[item.dataKey]?.label || item.dataKey}
            </span>
            <span className="font-bold text-ink-800">{formatCurrency(item.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinancePanel({ finance, loading, isError, retrying, onRetry }) {
  if (loading) {
    return (
      <div className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-16 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      </div>
    );
  }

  if (isError && !finance) {
    return (
      <QueryError
        title="Laporan keuangan gagal dimuat"
        description="Data pembayaran, paket, dan riwayat perubahan tidak dapat diambil dari server."
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }

  if (!finance) return null;

  const byPlan = finance.by_plan || [];
  const revenueTrend = finance.revenue_trend || [];
  const recentPayments = finance.recent_payments || [];
  const recentChanges = finance.recent_changes || [];
  const changes = finance.changes_30d || {};
  const revenue = finance.revenue || {};

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
            <Wallet className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[12px] font-bold text-ink-800">Laporan keuangan</p>
            <p className="text-[10.5px] text-ink-400">
              Pendapatan pembayaran dan langganan pelanggan
            </p>
          </div>
        </div>
        <Badge className="bg-brand-50 text-brand-700 ring-brand-600/15">Data pembayaran</Badge>
      </div>

      <div className="grid grid-cols-2 gap-2.5 border-b border-ink-100 p-4 sm:grid-cols-4">
        {[
          { label: 'MRR', value: formatCurrency(finance.mrr) },
          { label: 'Pendapatan total', value: formatCurrency(revenue.gross_total) },
          { label: 'Diterima bersih', value: formatCurrency(revenue.net_total) },
          { label: 'ARPU', value: formatCurrency(finance.arpu) },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl bg-ink-25/70 px-3 py-2.5 ring-1 ring-inset ring-ink-100"
          >
            <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
              {item.label}
            </p>
            <p className="mt-0.5 truncate text-[14px] font-extrabold tracking-tight text-ink-900">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="rounded-xl border border-ink-100 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold text-ink-800">Pendapatan per paket</p>
              <p className="mt-0.5 text-[10px] text-ink-400">
                {formatNumber(finance.paying)} pelanggan berbayar dari{' '}
                {formatNumber(finance.customers)} pelanggan
              </p>
            </div>
            <Crown className="h-4 w-4 text-ink-400" />
          </div>
          <div className="mt-3 space-y-3">
            {byPlan.map((item) => (
              <div key={item.plan}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink-700">
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', PLAN_BAR[item.plan])} />
                    <span className="truncate">{planMeta(item.plan).name}</span>
                    <span className="shrink-0 text-ink-400">
                      · {formatNumber(item.customers)} pelanggan
                    </span>
                  </span>
                  <span className="shrink-0 font-bold text-ink-800">
                    {formatCurrency(item.mrr)}
                  </span>
                </div>
                <ProgressBar
                  value={item.mrr}
                  max={finance.mrr || 1}
                  barClassName={PLAN_BAR[item.plan]}
                />
                <div className="mt-1 flex items-center justify-between text-[9.5px] text-ink-400">
                  <span>{formatCurrency(item.price)} / bulan</span>
                  <span>{item.share}% dari MRR</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-ink-100 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold text-ink-800">Tren pendapatan</p>
              <p className="mt-0.5 text-[10px] text-ink-400">
                Pembayaran sukses · 6 bulan terakhir
              </p>
            </div>
            <div className="flex items-center gap-2 pt-0.5 text-[9px] font-semibold text-ink-500">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Kotor
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Bersih
              </span>
            </div>
          </div>
          <div className="mt-2 h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5" />
                <XAxis
                  dataKey="month"
                  tickFormatter={monthLabel}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: 'var(--chart-tick)', fontWeight: 500 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  tickFormatter={formatCurrencyShort}
                  tick={{ fontSize: 9.5, fill: 'var(--chart-tick-muted)' }}
                />
                <Tooltip
                  content={<FinanceTooltip />}
                  cursor={{ fill: 'var(--chart-grid)', fillOpacity: 0.25 }}
                />
                <Bar dataKey="gross" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="net" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-lg bg-ink-25/70 px-2 py-1.5 ring-1 ring-inset ring-ink-100">
              <p className="text-[9px] font-semibold text-ink-400">Transaksi sukses</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-brand-700">
                {formatNumber(revenue.success)}
              </p>
            </div>
            <div className="rounded-lg bg-ink-25/70 px-2 py-1.5 ring-1 ring-inset ring-ink-100">
              <p className="text-[9px] font-semibold text-ink-400">Menunggu</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-amber-700">
                {formatNumber(revenue.pending)}
              </p>
            </div>
            <div className="rounded-lg bg-ink-25/70 px-2 py-1.5 ring-1 ring-inset ring-ink-100">
              <p className="text-[9px] font-semibold text-ink-400">Gagal</p>
              <p className="mt-0.5 text-[11.5px] font-extrabold text-rose-600">
                {formatNumber(revenue.failed)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 pb-4">
        <div className="overflow-hidden rounded-xl border border-ink-100">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <p className="text-[12px] font-bold text-ink-800">Transaksi terbaru</p>
              <p className="mt-0.5 text-[10px] text-ink-400">
                {formatNumber(revenue.success)} berhasil · {formatNumber(revenue.pending)} menunggu ·{' '}
                {formatNumber(revenue.failed)} gagal
              </p>
            </div>
            <Receipt className="h-4 w-4 text-ink-400" />
          </div>
          {recentPayments.length ? (
            <div className="divide-y divide-ink-100">
              {recentPayments.map((item) => {
                const status = PAYMENT_STATUS[item.status] || PAYMENT_STATUS.pending;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-[11.5px] font-bold text-ink-800">
                          {item.user_name}
                        </p>
                        <Badge className={PLAN_TONE[item.plan] || PLAN_TONE.free}>
                          {planMeta(item.plan).name}
                        </Badge>
                      </div>
                      <p className="truncate text-[10px] text-ink-400">
                        {item.order_id} · {item.pay_method_label || item.pay_method} ·{' '}
                        {formatNumber(item.months)} bulan
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:justify-end">
                      <div className="min-w-[92px] text-right">
                        <p className="text-[12px] font-extrabold text-ink-800">
                          {formatCurrency(item.amount)}
                        </p>
                        <p className="text-[9px] text-ink-400">
                          Bersih {formatCurrency(item.net_amount ?? item.amount)}
                        </p>
                      </div>
                      <Badge className={status.className} dot={status.dot}>
                        {status.label}
                      </Badge>
                      <span className="w-[78px] text-right text-[9.5px] text-ink-400">
                        {relativeTime(item.paid_at || item.created_at)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={Receipt}
              title="Belum ada transaksi"
              description="Pembayaran pelanggan akan muncul di sini setelah checkout dibuat."
              className="py-8"
            />
          )}
        </div>
      </div>

      <div className="px-4 pb-4">
        <div className="overflow-hidden rounded-xl border border-ink-100">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <p className="text-[12px] font-bold text-ink-800">Perubahan paket terbaru</p>
              <p className="mt-0.5 text-[10px] text-ink-400">
                {formatNumber(changes.new_paid)} pelanggan baru berbayar dalam 30 hari
              </p>
            </div>
            <Receipt className="h-4 w-4 text-ink-400" />
          </div>
          {recentChanges.length ? (
            <div className="divide-y divide-ink-100">
              {recentChanges.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-1.5 px-4 py-2.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-bold text-ink-800">
                      {item.user_name}
                    </p>
                    <p className="truncate text-[10px] text-ink-400">
                      {item.user_email} · {PLAN_SOURCE[item.source] || item.source}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.from_plan ? (
                      <Badge className={PLAN_TONE[item.from_plan] || PLAN_TONE.free}>
                        {planMeta(item.from_plan).name}
                      </Badge>
                    ) : (
                      <span className="text-[10px] font-semibold text-ink-400">Baru</span>
                    )}
                    <ChevronRight className="h-3 w-3 text-ink-300" />
                    <Badge className={PLAN_TONE[item.to_plan] || PLAN_TONE.free}>
                      {planMeta(item.to_plan).name}
                    </Badge>
                    <span className="ml-1 text-[10px] text-ink-400">
                      {relativeTime(item.created_at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Receipt}
              title="Belum ada perubahan paket"
              description="Perubahan paket oleh owner akan tercatat di sini."
              className="py-8"
            />
          )}
        </div>
      </div>

      <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl bg-amber-50/80 px-3 py-2.5 text-[10.5px] leading-relaxed text-amber-800 ring-1 ring-inset ring-amber-600/10">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Pendapatan dihitung dari pembayaran berstatus berhasil, baik nilai kotor maupun
          nilai bersih setelah biaya penyedia. MRR adalah nilai langganan aktif. Akun owner dan
          akun demo tidak dihitung.
        </span>
      </div>
    </div>
  );
}

function FilterSelect({ value, onChange, children, label, className }) {
  return (
    <div className={cn('relative', className)}>
      <select
        value={value}
        onChange={onChange}
        aria-label={label}
        className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-ink-200 bg-white pl-3 pr-8 text-[12px] font-semibold text-ink-700 shadow-[0_1px_2px_rgba(16,24,40,0.03)] outline-none transition hover:border-ink-300 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
    </div>
  );
}

function Pagination({ page, pages, total, limit, onChange }) {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-ink-100 px-4 py-3 sm:flex-row">
      <p className="text-[11px] text-ink-500">
        Menampilkan <span className="font-bold text-ink-700">{formatNumber(from)}</span>–
        <span className="font-bold text-ink-700">{formatNumber(to)}</span> dari{' '}
        <span className="font-bold text-ink-700">{formatNumber(total)}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          leftIcon={ChevronLeft}
        >
          Sebelumnya
        </Button>
        <span className="px-1 text-[11px] font-semibold text-ink-500">
          {page} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange(page + 1)}
          disabled={page >= pages}
          rightIcon={ChevronRight}
        >
          Berikutnya
        </Button>
      </div>
    </div>
  );
}

function UsersPanel({
  query,
  search,
  onSearch,
  planFilter,
  onPlanFilter,
  page,
  onPage,
  planMutation,
}) {
  const data = query.data;
  const users = data?.items || [];

  return (
    <div>
      <div className="flex flex-col gap-2.5 border-b border-ink-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
          <Input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Cari nama atau email pengguna..."
            aria-label="Cari pengguna"
            className="h-9 pl-9 text-[12px]"
          />
        </div>
        <FilterSelect
          value={planFilter}
          onChange={(event) => onPlanFilter(event.target.value)}
          label="Filter paket"
          className="sm:w-36"
        >
          <option value="all">Semua paket</option>
          {PLAN_OPTIONS.map((plan) => (
            <option key={plan} value={plan}>
              {planMeta(plan).name}
            </option>
          ))}
        </FilterSelect>
      </div>

      {query.isError ? (
        <QueryError
          title="Daftar pengguna gagal dimuat"
          description="Data pengguna tidak dapat diambil dari server. Periksa koneksi lalu coba lagi."
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        />
      ) : query.isLoading ? (
        <div className="space-y-2 p-4">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : users.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Paket</th>
                  <th className="px-4 py-3">Perangkat</th>
                  <th className="px-4 py-3 text-right">Pesan terkirim</th>
                  <th className="px-4 py-3">Aktivitas terakhir</th>
                  <th className="px-4 py-3">Bergabung</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {users.map((user) => {
                  return (
                    <tr key={user.id} className="transition hover:bg-ink-25/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={user.name} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-[12.5px] font-bold text-ink-800">{user.name}</p>
                              {user.is_admin ? (
                                <Crown className="h-3 w-3 shrink-0 text-amber-500" aria-label="Owner" />
                              ) : null}
                              {user.is_demo ? (
                                <span className="rounded-md bg-ink-100 px-1 py-0.5 text-[8.5px] font-bold uppercase tracking-wide text-ink-500">
                                  Demo
                                </span>
                              ) : null}
                            </div>
                            <p className="truncate text-[10.5px] text-ink-400">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={user.plan}
                          onChange={(event) =>
                            planMutation.mutate({ id: user.id, plan: event.target.value })
                          }
                          disabled={planMutation.isPending}
                          aria-label={`Paket ${user.name}`}
                          className={cn(
                            'cursor-pointer rounded-lg border border-transparent px-2 py-1 text-[11px] font-bold outline-none transition focus:ring-2 focus:ring-brand-500/20 disabled:cursor-wait disabled:opacity-60',
                            PLAN_TONE[user.plan] || PLAN_TONE.free,
                          )}
                        >
                          {PLAN_OPTIONS.map((plan) => (
                            <option key={plan} value={plan}>
                              {planMeta(plan).name}
                            </option>
                          ))}
                        </select>
                        {user.plan !== 'free' && user.plan_expires_at ? (
                          <p className="mt-1 text-[9.5px] text-ink-400">
                            {Date.parse(user.plan_expires_at) > Date.now()
                              ? 'Aktif s/d '
                              : 'Berakhir '}
                            {formatDate(user.plan_expires_at)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-[11.5px]">
                          <Smartphone className="h-3.5 w-3.5 text-ink-400" />
                          <span className="font-bold text-ink-700">{formatNumber(user.devices_total)}</span>
                          <span className="text-ink-400">total</span>
                          <span className="text-ink-300">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                            {formatNumber(user.devices_connected)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="text-[12px] font-bold text-ink-800">{formatNumber(user.sent_total)}</p>
                        <p className="text-[10px] text-ink-400">{formatNumber(user.sent_today)} hari ini</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[11.5px] font-semibold text-ink-600">
                          {user.last_activity ? relativeTime(user.last_activity) : 'Belum ada'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[11.5px] text-ink-500">{formatDate(user.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            limit={data.limit}
            onChange={onPage}
          />
        </>
      ) : (
        <EmptyState
          icon={Users}
          title={search || planFilter !== 'all' ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
          description={
            search || planFilter !== 'all'
              ? 'Coba ubah kata kunci atau filter paket.'
              : 'Pengguna baru akan muncul di sini setelah mendaftar.'
          }
          className="py-10"
        />
      )}
    </div>
  );
}

function DevicesPanel({ query, search, onSearch, status, onStatus, items }) {
  return (
    <div>
      <div className="flex flex-col gap-2.5 border-b border-ink-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
          <Input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Cari perangkat, nomor, atau pemilik..."
            aria-label="Cari perangkat"
            className="h-9 pl-9 text-[12px]"
          />
        </div>
        <div className="flex rounded-lg border border-ink-200 bg-ink-50 p-0.5">
          {DEVICE_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => onStatus(filter.value)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition',
                status === filter.value
                  ? 'bg-white text-ink-900 shadow-sm'
                  : 'text-ink-500 hover:text-ink-700',
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {query.isError ? (
        <QueryError
          title="Daftar perangkat gagal dimuat"
          description="Data perangkat tidak dapat diambil dari server. Periksa koneksi lalu coba lagi."
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        />
      ) : query.isLoading ? (
        <div className="space-y-2 p-4">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : items.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                <th className="px-4 py-3">Perangkat</th>
                <th className="px-4 py-3">Pemilik</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Pesan 7 hari</th>
                <th className="px-4 py-3 text-right">Hari ini</th>
                <th className="px-4 py-3">Terakhir aktif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {items.map((device) => {
                const meta = connectionMeta(device.status);
                return (
                  <tr key={device.id} className="transition hover:bg-ink-25/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-500 ring-1 ring-ink-100">
                          <Smartphone className="h-4 w-4" />
                          <span
                            className={cn(
                              'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                              device.status === 'connected'
                                ? 'bg-brand-500'
                                : device.status === 'connecting'
                                  ? 'bg-amber-500'
                                  : 'bg-ink-300',
                            )}
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold text-ink-800">{device.name}</p>
                          <p className="truncate text-[10.5px] text-ink-400">
                            {device.phone ? formatPhone(device.phone) : 'Belum terhubung'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="truncate text-[12px] font-semibold text-ink-700">{device.user_name}</p>
                      <p className="truncate text-[10.5px] text-ink-400">{device.user_email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={meta.className} dot={meta.dot}>
                        {meta.label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right text-[12px] font-bold text-ink-800">
                      {formatNumber(device.messages_7d)}
                    </td>
                    <td className="px-4 py-3 text-right text-[12px] font-semibold text-ink-600">
                      {formatNumber(device.messages_today)}
                    </td>
                    <td className="px-4 py-3 text-[11.5px] text-ink-500">
                      {device.last_seen ? relativeTime(device.last_seen) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={Smartphone}
          title={search || status !== 'all' ? 'Perangkat tidak ditemukan' : 'Belum ada perangkat'}
          description={
            search || status !== 'all'
              ? 'Coba ubah kata kunci atau filter status.'
              : 'Perangkat yang ditambahkan pengguna akan muncul di sini.'
          }
          className="py-10"
        />
      )}
    </div>
  );
}

function MessagesPanel({
  query,
  search,
  onSearch,
  status,
  onStatus,
  direction,
  onDirection,
  page,
  onPage,
}) {
  const data = query.data;
  const messages = data?.items || [];

  return (
    <div>
      <div className="flex flex-col gap-2.5 border-b border-ink-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
          <Input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Cari isi pesan, nomor, atau pengguna..."
            aria-label="Cari pesan"
            className="h-9 pl-9 text-[12px]"
          />
        </div>
        <div className="flex gap-2">
          <FilterSelect
            value={direction}
            onChange={(event) => onDirection(event.target.value)}
            label="Filter arah pesan"
            className="w-32"
          >
            <option value="all">Semua arah</option>
            <option value="out">Keluar</option>
            <option value="in">Masuk</option>
          </FilterSelect>
          <FilterSelect
            value={status}
            onChange={(event) => onStatus(event.target.value)}
            label="Filter status pesan"
            className="w-36"
          >
            <option value="all">Semua status</option>
            {MESSAGE_STATUSES.map((item) => (
              <option key={item} value={item}>
                {statusMeta(item).label}
              </option>
            ))}
          </FilterSelect>
        </div>
      </div>

      {query.isError ? (
        <QueryError
          title="Log pesan gagal dimuat"
          description="Data pesan lintas pengguna tidak dapat diambil dari server. Coba lagi."
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        />
      ) : query.isLoading ? (
        <div className="space-y-2 p-4">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : messages.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Perangkat</th>
                  <th className="px-4 py-3">Tujuan</th>
                  <th className="px-4 py-3">Pesan</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {messages.map((message) => (
                  <tr key={message.id} className="transition hover:bg-ink-25/60">
                    <td className="whitespace-nowrap px-4 py-3 text-[11px] text-ink-500">
                      {formatDateTime(message.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="truncate text-[12px] font-semibold text-ink-700">{message.user_name}</p>
                      <p className="truncate text-[10.5px] text-ink-400">{message.user_email}</p>
                    </td>
                    <td className="px-4 py-3 text-[11.5px] text-ink-500">
                      {message.device_name || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {message.direction === 'in' ? (
                          <ArrowDownRight className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-brand-500" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-[11.5px] font-semibold text-ink-700">
                            {message.to_name || formatPhone(message.to_jid)}
                          </p>
                          <p className="truncate text-[10px] text-ink-400">
                            {formatPhone(message.to_jid)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[260px] px-4 py-3">
                      <p className="truncate text-[11.5px] text-ink-600">{message.body || '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={message.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={data.page}
            pages={data.pages}
            total={data.total}
            limit={data.limit}
            onChange={onPage}
          />
        </>
      ) : (
        <EmptyState
          icon={MessageSquare}
          title={search || status !== 'all' || direction !== 'all' ? 'Pesan tidak ditemukan' : 'Belum ada pesan'}
          description={
            search || status !== 'all' || direction !== 'all'
              ? 'Coba ubah kata kunci atau filter pesan.'
              : 'Aktivitas pesan dari semua pengguna akan tampil di sini.'
          }
          className="py-10"
        />
      )}
    </div>
  );
}

export default function Owner() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: meData, isLoading: meLoading } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    staleTime: 60_000,
  });
  const user = meData?.user;
  const isAdmin = Boolean(user?.is_admin);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: api.admin.overview,
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const [tab, setTab] = useState('users');

  const [userSearch, setUserSearch] = useState('');
  const debouncedUserSearch = useDebounced(userSearch);
  const [planFilter, setPlanFilter] = useState('all');
  const [userPage, setUserPage] = useState(1);

  useEffect(() => {
    setUserPage(1);
  }, [debouncedUserSearch, planFilter]);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', debouncedUserSearch, planFilter, userPage],
    queryFn: () =>
      api.admin.users({
        q: debouncedUserSearch,
        plan: planFilter,
        page: userPage,
        limit: 10,
      }),
    enabled: isAdmin,
    placeholderData: (previous) => previous,
  });

  const [deviceSearch, setDeviceSearch] = useState('');
  const [deviceStatus, setDeviceStatus] = useState('all');
  const devicesQuery = useQuery({
    queryKey: ['admin', 'devices'],
    queryFn: api.admin.devices,
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const filteredDevices = useMemo(() => {
    const search = deviceSearch.trim().toLowerCase();
    return (devicesQuery.data?.items || []).filter((device) => {
      if (deviceStatus !== 'all' && device.status !== deviceStatus) return false;
      if (!search) return true;
      return [device.name, device.phone, device.user_name, device.user_email]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(search));
    });
  }, [devicesQuery.data, deviceSearch, deviceStatus]);

  const [messageSearch, setMessageSearch] = useState('');
  const debouncedMessageSearch = useDebounced(messageSearch);
  const [messageStatus, setMessageStatus] = useState('all');
  const [messageDirection, setMessageDirection] = useState('all');
  const [messagePage, setMessagePage] = useState(1);

  useEffect(() => {
    setMessagePage(1);
  }, [debouncedMessageSearch, messageStatus, messageDirection]);

  const messagesQuery = useQuery({
    queryKey: [
      'admin',
      'messages',
      debouncedMessageSearch,
      messageStatus,
      messageDirection,
      messagePage,
    ],
    queryFn: () =>
      api.admin.messages({
        q: debouncedMessageSearch,
        status: messageStatus,
        direction: messageDirection,
        page: messagePage,
        limit: 15,
      }),
    enabled: isAdmin,
    placeholderData: (previous) => previous,
  });

  const planMutation = useMutation({
    mutationFn: ({ id, plan }) => api.admin.updateUser(id, { plan }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success('Paket pengguna berhasil diperbarui.');
    },
    onError: (error) => toast.error(error.message),
  });

  if (meLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-56" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <StatCard key={item} loading />
          ))}
        </div>
        <Skeleton className="h-[360px] rounded-2xl" />
      </div>
    );
  }

  if (!isAdmin) return <Navigate to="/app" replace />;

  const overview = overviewQuery.data;
  const totals = overview?.totals || {};
  const chart = overview?.chart || [];
  const system = overview?.system;
  const plans = overview?.plans || [];
  const finance = overview?.finance;
  const topUsers = overview?.top_users || [];
  const planTotal = plans.reduce((sum, item) => sum + item.count, 0);
  const loadingOverview = overviewQuery.isLoading;
  const payingShare =
    finance?.customers > 0 ? Math.round((finance.paying / finance.customers) * 100) : 0;

  const chartSent = chart.reduce((sum, item) => sum + item.sent, 0);
  const chartFailed = chart.reduce((sum, item) => sum + item.failed, 0);
  const hostUsed = system ? Math.max(0, system.host_memory_total - system.host_memory_free) : 0;
  const hostPercent = system?.host_memory_total
    ? Math.round((hostUsed / system.host_memory_total) * 100)
    : 0;

  const tabItems = [
    { id: 'users', label: 'Pengguna', icon: Users, count: totals.users },
    { id: 'devices', label: 'Perangkat', icon: Smartphone, count: totals.devices },
    { id: 'messages', label: 'Log Pesan', icon: MessageSquare, count: totals.messages },
    { id: 'finance', label: 'Keuangan', icon: Wallet, count: finance?.paying || 0 },
  ];

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin'] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Panel Owner"
        description="Pantau seluruh pengguna, perangkat, lalu lintas pesan, dan pendapatan platform Tristan Whatsapp Gateway."
        actions={
          <>
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-ink-400 sm:inline-flex">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-50" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-500" />
              </span>
              Diperbarui tiap 30 detik
            </span>
            <Button
              variant="outline"
              size="md"
              onClick={refresh}
              loading={overviewQuery.isFetching}
              leftIcon={RefreshCw}
            >
              Muat ulang
            </Button>
          </>
        }
      />

      {overviewQuery.isError ? (
        <Card>
          <QueryError
            title="Ringkasan owner gagal dimuat"
            description="Data platform tidak dapat diambil dari server. Angka di bawah mungkin kosong atau tidak terbaru."
            onRetry={() => overviewQuery.refetch()}
            retrying={overviewQuery.isFetching}
          />
        </Card>
      ) : null}

      <div className="relative overflow-hidden rounded-2xl bg-ink-950 px-5 py-5 text-white shadow-float sm:px-6">
        <div className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-40 w-40 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-inset ring-amber-300/20">
              <Crown className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-amber-300/80">
                Akses pemilik platform
              </p>
              <h2 className="mt-1 text-[17px] font-extrabold tracking-tight">
                Selamat datang, {user?.name || 'Owner'}
              </h2>
              <p className="mt-0.5 max-w-xl text-[12px] leading-relaxed text-ink-400">
                Anda melihat data lintas pengguna. Perubahan paket langsung berlaku tanpa perlu
                restart layanan.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge className="bg-white/10 text-amber-200 ring-white/15" dot="bg-amber-300">
              OWNER
            </Badge>
            <Badge className="bg-white/[0.06] text-ink-300 ring-white/10" dot={overviewQuery.isError ? 'bg-rose-400' : 'bg-brand-400'}>
              {overviewQuery.isError ? 'Data tidak tersedia' : system ? 'Sistem normal' : 'Memuat status'}
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          tone="bg-violet-50 text-violet-700 ring-violet-100"
          label="Pengguna platform"
          value={overview ? formatNumber(totals.users) : '—'}
          loading={loadingOverview}
          hint={
            <>
              <UserPlus className="h-3 w-3 text-violet-500" />
              <span className="font-semibold text-violet-600">+{formatNumber(totals.users_new_7d)}</span>
              baru · {formatNumber(totals.users_active_7d)} aktif 7 hari
            </>
          }
        />
        <StatCard
          icon={Smartphone}
          tone="bg-sky-50 text-sky-700 ring-sky-100"
          label="Perangkat terhubung"
          value={overview ? `${formatNumber(totals.devices_connected)}/${formatNumber(totals.devices)}` : '—'}
          loading={loadingOverview}
          hint={
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              {formatNumber(system?.sessions)} sesi WhatsApp aktif
            </>
          }
        />
        <StatCard
          icon={Activity}
          tone="bg-brand-50 text-brand-700 ring-brand-100"
          label="Pesan terkirim 7 hari"
          value={overview ? formatNumber(totals.sent_7d) : '—'}
          loading={loadingOverview}
          hint={
            <>
              <XCircle className="h-3 w-3 text-rose-500" />
              <span className="font-semibold text-rose-600">{formatNumber(totals.failed_7d)}</span> gagal
              · {formatNumber(totals.inbound_7d)} masuk
            </>
          }
        />
        <StatCard
          icon={CheckCircle2}
          tone="bg-amber-50 text-amber-700 ring-amber-100"
          label="Pesan hari ini"
          value={overview ? formatNumber(totals.sent_today) : '—'}
          loading={loadingOverview}
          hint={
            <>
              <TrendingUp className="h-3 w-3 text-amber-600" />
              <span className="font-semibold text-amber-700">{formatNumber(totals.success_rate)}%</span>
              berhasil · {formatNumber(totals.scheduled)} terjadwal
            </>
          }
        />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Ringkasan keuangan</h2>
            <p className="mt-0.5 text-[11.5px] text-ink-400">
              Pendapatan dari pembayaran pelanggan · tidak termasuk akun owner dan demo
            </p>
          </div>
          <Badge className="bg-ink-100 text-ink-600 ring-ink-100">Data pembayaran</Badge>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={Wallet}
            tone="bg-brand-50 text-brand-700 ring-brand-100"
            label="Pendapatan 30 hari"
            value={finance?.revenue ? formatCurrency(finance.revenue.gross_30d) : '—'}
            loading={loadingOverview}
            hint={
              <>
                <ArrowUpRight className="h-3 w-3 text-brand-600" />
                <span className="font-semibold text-brand-700">
                  Bersih {finance?.revenue ? formatCurrency(finance.revenue.net_30d) : '—'}
                </span>
                <span className="text-ink-400">
                  · {formatNumber(finance?.revenue?.success)} transaksi
                </span>
              </>
            }
          />
          <StatCard
            icon={TrendingUp}
            tone="bg-sky-50 text-sky-700 ring-sky-100"
            label="Pendapatan bulanan (MRR)"
            value={finance ? formatCurrency(finance.mrr) : '—'}
            loading={loadingOverview}
            hint={
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                <span className="font-semibold text-sky-700">
                  ARR {finance ? formatCurrency(finance.arr) : '—'}
                </span>
                <span className="text-ink-400">· {formatNumber(finance?.paying)} pelanggan</span>
              </>
            }
          />
          <StatCard
            icon={Users}
            tone="bg-violet-50 text-violet-700 ring-violet-100"
            label="Pelanggan berbayar"
            value={
              finance
                ? `${formatNumber(finance.paying)}/${formatNumber(finance.customers)}`
                : '—'
            }
            loading={loadingOverview}
            hint={
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
                {finance
                  ? `${payingShare}% dari basis pelanggan · ${formatNumber(finance.free)} gratis`
                  : 'Memuat data paket'}
              </>
            }
          />
          <StatCard
            icon={Clock3}
            tone="bg-amber-50 text-amber-700 ring-amber-100"
            label="Tagihan menunggu"
            value={finance?.revenue ? formatCurrency(finance.revenue.pending_amount) : '—'}
            loading={loadingOverview}
            hint={
              <>
                <span className="font-semibold text-amber-700">
                  {formatNumber(finance?.revenue?.pending)} menunggu
                </span>
                <span className="text-ink-400">
                  · {formatNumber(finance?.revenue?.failed)} gagal
                </span>
              </>
            }
          />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Lalu lintas pesan platform</h2>
              <p className="mt-0.5 text-[11.5px] text-ink-400">14 hari terakhir · seluruh pengguna</p>
            </div>
            <div className="flex items-center gap-3 pt-1 text-[10.5px] font-semibold text-ink-500">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Terkirim
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" /> Masuk
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Gagal
              </span>
            </div>
          </div>
          <div className="px-2 pb-2 pt-4 sm:px-4">
            {loadingOverview ? (
              <Skeleton className="mx-3 h-[286px] rounded-xl" />
            ) : (
              <div className="h-[286px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="platformSent" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="platformIncoming" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.14} />
                        <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="platformFailed" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fb7185" stopOpacity={0.12} />
                        <stop offset="100%" stopColor="#fb7185" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value) =>
                        new Intl.DateTimeFormat('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          timeZone: 'Asia/Jakarta',
                        }).format(new Date(`${value}T12:00:00Z`))
                      }
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fill: 'var(--chart-tick)', fontWeight: 500 }}
                      dy={8}
                      interval={1}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                      width={34}
                      tick={{ fontSize: 10, fill: 'var(--chart-tick-muted)' }}
                    />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--chart-cursor)', strokeDasharray: '4 4' }} />
                    <Area
                      type="monotone"
                      dataKey="incoming"
                      stroke="#38bdf8"
                      strokeWidth={1.6}
                      fill="url(#platformIncoming)"
                      dot={false}
                      activeDot={{ r: 3, strokeWidth: 2, stroke: 'var(--chart-dot)' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="failed"
                      stroke="#fb7185"
                      strokeWidth={1.6}
                      fill="url(#platformFailed)"
                      dot={false}
                      activeDot={{ r: 3, strokeWidth: 2, stroke: 'var(--chart-dot)' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sent"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      fill="url(#platformSent)"
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--chart-dot)' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 divide-x divide-ink-100 border-t border-ink-100 bg-ink-25/40">
            <div className="px-4 py-3">
              <p className="text-[10px] font-semibold text-ink-400">Terkirim</p>
              <p className="mt-0.5 text-[15px] font-extrabold text-ink-900">{overview ? formatNumber(chartSent) : '—'}</p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[10px] font-semibold text-ink-400">Gagal</p>
              <p className="mt-0.5 text-[15px] font-extrabold text-ink-900">{overview ? formatNumber(chartFailed) : '—'}</p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[10px] font-semibold text-ink-400">Antrean aktif</p>
              <p className="mt-0.5 text-[15px] font-extrabold text-ink-900">{overview ? formatNumber(totals.scheduled) : '—'}</p>
            </div>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Kesehatan platform</h2>
              <p className="mt-0.5 text-[11.5px] text-ink-400">Status runtime dan penyimpanan</p>
            </div>
            <Badge
              className={
                overviewQuery.isError
                  ? 'bg-rose-50 text-rose-700 ring-rose-600/15'
                  : 'bg-brand-50 text-brand-700 ring-brand-600/15'
              }
              dot={overviewQuery.isError ? 'bg-rose-500' : 'bg-brand-500'}
            >
              {overviewQuery.isError ? 'Tidak tersedia' : 'Online'}
            </Badge>
          </div>
          {loadingOverview ? (
            <div className="space-y-2.5 p-4">
              {[0, 1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : (
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-2 gap-2.5">
                <HealthTile
                  icon={Timer}
                  label="Uptime"
                  value={system ? formatUptime(system.uptime_seconds) : '—'}
                  hint={system ? `Sejak ${formatDateTime(system.started_at)}` : '—'}
                />
                <HealthTile
                  icon={Gauge}
                  label="Memori proses"
                  value={system ? formatBytes(system.memory_rss) : '—'}
                  hint={system ? `Heap ${formatBytes(system.memory_heap_used)}` : '—'}
                />
                <HealthTile
                  icon={Database}
                  label="Database"
                  value={system ? formatBytes(system.db_size) : '—'}
                  hint="SQLite + WAL"
                />
                <HealthTile
                  icon={Server}
                  label="Sesi WhatsApp"
                  value={system ? formatNumber(system.sessions) : '—'}
                  hint={system ? `${system.cpus} vCPU · Node ${system.node_version}` : '—'}
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="flex items-center gap-1.5 font-semibold text-ink-500">
                    <Cpu className="h-3 w-3 text-ink-400" /> RAM host
                  </span>
                  <span className="font-bold text-ink-700">
                    {system ? formatBytes(hostUsed) : '—'} / {system ? formatBytes(system.host_memory_total) : '—'}
                  </span>
                </div>
                <ProgressBar
                  value={hostUsed}
                  max={system?.host_memory_total || 1}
                  className="mt-1.5"
                  barClassName={hostPercent > 85 ? 'bg-amber-500' : 'bg-brand-500'}
                />
                <div className="mt-1 flex items-center justify-between text-[9.5px] text-ink-400">
                  <span>{hostPercent}% terpakai</span>
                  <span>Load 1m {system ? Number(system.load_1m).toFixed(2) : '—'}</span>
                </div>
              </div>

              {overviewQuery.isError ? (
                <div className="flex items-center gap-2 rounded-xl bg-rose-50/80 px-3 py-2.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/10">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Status sistem tidak tersedia. Periksa koneksi ke server.
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl bg-brand-50/60 px-3 py-2.5 text-[11px] font-semibold text-brand-700 ring-1 ring-inset ring-brand-600/10">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  API, database, dan tunnel berjalan normal.
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Distribusi paket</h2>
              <p className="mt-0.5 text-[11px] text-ink-400">{overview ? `${formatNumber(planTotal)} pengguna terdaftar` : 'Data belum tersedia'}</p>
            </div>
            <Wallet className="h-4 w-4 text-ink-400" />
          </div>
          <div className="space-y-3.5 p-5">
            {loadingOverview
              ? PLAN_OPTIONS.map((plan) => <Skeleton key={plan} className="h-9 rounded-lg" />)
              : plans.map((item) => {
                  const meta = planMeta(item.plan);
                  const percent = planTotal ? Math.round((item.count / planTotal) * 100) : 0;
                  return (
                    <div key={item.plan}>
                      <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
                        <span className="font-semibold text-ink-700">{meta.name}</span>
                        <span className="text-ink-400">
                          <span className="font-bold text-ink-800">{formatNumber(item.count)}</span> pengguna
                          · {percent}%
                        </span>
                      </div>
                      <ProgressBar
                        value={item.count}
                        max={planTotal || 1}
                        barClassName={PLAN_BAR[item.plan]}
                      />
                    </div>
                  );
                })}
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Pengguna teraktif</h2>
              <p className="mt-0.5 text-[11px] text-ink-400">Berdasarkan pesan terkirim 30 hari terakhir</p>
            </div>
            <TrendingUp className="h-4 w-4 text-ink-400" />
          </div>
          {loadingOverview ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-11 rounded-xl" />
              ))}
            </div>
          ) : topUsers.length ? (
            <div className="p-2.5">
              {topUsers.map((item, index) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-ink-25"
                >
                  <span className="w-4 shrink-0 text-center text-[10px] font-bold text-ink-300">
                    {index + 1}
                  </span>
                  <Avatar name={item.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-bold text-ink-800">{item.name}</p>
                    <p className="truncate text-[10px] text-ink-400">{item.email}</p>
                  </div>
                  <Badge className={PLAN_TONE[item.plan] || PLAN_TONE.free}>
                    {planMeta(item.plan).name}
                  </Badge>
                  <span className="w-14 shrink-0 text-right text-[11.5px] font-bold text-ink-700">
                    {formatNumber(item.sent)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3 px-5 py-5 text-[12px] text-ink-500">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-ink-50 text-ink-400 ring-1 ring-ink-100">
                <Activity className="h-4 w-4" />
              </span>
              Belum ada aktivitas pengiriman dalam 30 hari terakhir.
            </div>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-1 border-b border-ink-100 px-2.5 pt-2 sm:px-4">
          {tabItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  'relative flex items-center gap-2 rounded-t-lg px-3 py-2.5 text-[12px] font-semibold transition',
                  active ? 'text-ink-900' : 'text-ink-500 hover:text-ink-700',
                )}
              >
                <Icon className={cn('h-3.5 w-3.5', active ? 'text-brand-600' : 'text-ink-400')} />
                {item.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[9.5px] font-bold',
                    active ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-500',
                  )}
                >
                  {formatNumber(item.count)}
                </span>
                {active ? (
                  <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-500" />
                ) : null}
              </button>
            );
          })}
          <div className="ml-auto hidden items-center gap-1.5 px-2 text-[10.5px] text-ink-400 sm:flex">
            <HardDrive className="h-3 w-3" /> Data lintas pengguna
          </div>
        </div>

        {tab === 'users' ? (
          <UsersPanel
            query={usersQuery}
            search={userSearch}
            onSearch={setUserSearch}
            planFilter={planFilter}
            onPlanFilter={setPlanFilter}
            page={userPage}
            onPage={setUserPage}
            planMutation={planMutation}
          />
        ) : null}
        {tab === 'devices' ? (
          <DevicesPanel
            query={devicesQuery}
            search={deviceSearch}
            onSearch={setDeviceSearch}
            status={deviceStatus}
            onStatus={setDeviceStatus}
            items={filteredDevices}
          />
        ) : null}
        {tab === 'messages' ? (
          <MessagesPanel
            query={messagesQuery}
            search={messageSearch}
            onSearch={setMessageSearch}
            status={messageStatus}
            onStatus={setMessageStatus}
            direction={messageDirection}
            onDirection={setMessageDirection}
            page={messagePage}
            onPage={setMessagePage}
          />
        ) : null}
        {tab === 'finance' ? (
          <FinancePanel
            finance={finance}
            loading={loadingOverview}
            isError={overviewQuery.isError}
            retrying={overviewQuery.isFetching}
            onRetry={() => overviewQuery.refetch()}
          />
        ) : null}
      </Card>

      <div className="flex flex-col items-center justify-between gap-2 rounded-xl border border-ink-200/70 bg-white px-4 py-3 text-[11px] text-ink-500 sm:flex-row">
        <span className="flex items-center gap-1.5">
          <Clock3 className="h-3.5 w-3.5 text-ink-400" />
          Terakhir dimuat {system ? relativeTime(system.now) : '—'}
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
          Hanya akun dengan akses owner yang dapat melihat halaman ini.
        </span>
      </div>
    </div>
  );
}