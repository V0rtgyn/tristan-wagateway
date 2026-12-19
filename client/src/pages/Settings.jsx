import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  CreditCard,
  KeyRound,
  LifeBuoy,
  Lock,
  Mail,
  Moon,
  Palette,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  UserRound,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatDate, formatDateLong, formatNumber, planMeta } from '../lib/format.js';
import { useTheme } from '../lib/theme.jsx';
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Card,
  CopyButton,
  Field,
  Input,
  PageHeader,
  ProgressBar,
  Skeleton,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

function ProfileCard({ user }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '' });

  useEffect(() => {
    if (user) setForm({ name: user.name || '', email: user.email || '' });
  }, [user?.id, user?.name, user?.email]);

  const save = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: (data) => {
      queryClient.setQueryData(['me'], data);
      queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success('Profil berhasil diperbarui.');
    },
    onError: (error) => toast.error(error.message),
  });

  const fields = save.error?.fields || {};

  const submit = (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Nama minimal 2 karakter.');
      return;
    }
    save.mutate(form);
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-ink-100">
            <UserRound className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Profil akun</h2>
            <p className="text-[11px] text-ink-400">Nama dan email yang dipakai untuk masuk.</p>
          </div>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <Avatar name={form.name || user?.name} size="lg" />
          <div>
            <p className="text-[13px] font-bold text-ink-900">{form.name || 'Pengguna Tristan'}</p>
            <p className="text-[11px] text-ink-400">{form.email || 'email@domain.com'}</p>
            <span className="mt-1 inline-flex items-center gap-1 text-[9.5px] font-semibold text-brand-700">
              <BadgeCheck className="h-3 w-3" /> Akun terverifikasi
            </span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama lengkap" error={fields.name}>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Nama Anda"
                className="pl-10"
                invalid={Boolean(fields.name)}
              />
            </div>
          </Field>
          <Field label="Alamat email" error={fields.email}>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder="nama@perusahaan.com"
                className="pl-10"
                invalid={Boolean(fields.email)}
              />
            </div>
          </Field>
        </div>

        <div className="flex justify-end">
          <Button type="submit" variant="brand" loading={save.isPending}>
            Simpan profil
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' });

  const save = useMutation({
    mutationFn: api.updatePassword,
    onSuccess: () => {
      toast.success('Kata sandi berhasil diperbarui.');
      setForm({ current_password: '', new_password: '', confirm: '' });
    },
    onError: (error) => toast.error(error.message),
  });

  const fields = save.error?.fields || {};

  const submit = (event) => {
    event.preventDefault();
    if (!form.current_password) {
      toast.error('Masukkan kata sandi saat ini.');
      return;
    }
    if (form.new_password.length < 8) {
      toast.error('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (form.new_password !== form.confirm) {
      toast.error('Konfirmasi kata sandi tidak sama.');
      return;
    }
    save.mutate({ current_password: form.current_password, new_password: form.new_password });
  };

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-ink-100">
            <Lock className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Keamanan</h2>
            <p className="text-[11px] text-ink-400">Ubah kata sandi untuk menjaga akses akun.</p>
          </div>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <Field label="Kata sandi saat ini" error={fields.current_password}>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              type="password"
              autoComplete="current-password"
              value={form.current_password}
              onChange={(event) => setForm((current) => ({ ...current, current_password: event.target.value }))}
              placeholder="Masukkan kata sandi saat ini"
              className="pl-10"
              invalid={Boolean(fields.current_password)}
            />
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kata sandi baru" hint="min. 8 karakter" error={fields.new_password}>
            <Input
              type="password"
              autoComplete="new-password"
              value={form.new_password}
              onChange={(event) => setForm((current) => ({ ...current, new_password: event.target.value }))}
              placeholder="Kata sandi baru"
              invalid={Boolean(fields.new_password)}
            />
          </Field>
          <Field label="Ulangi kata sandi baru">
            <Input
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={(event) => setForm((current) => ({ ...current, confirm: event.target.value }))}
              placeholder="Ulangi kata sandi"
            />
          </Field>
        </div>

        <div className="flex flex-col items-start justify-between gap-3 rounded-xl bg-ink-25 px-4 py-3 ring-1 ring-ink-100 sm:flex-row sm:items-center">
          <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-ink-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
            Gunakan kombinasi huruf, angka, dan simbol. Jangan pakai kata sandi yang sama dengan akun lain.
          </p>
          <Button type="submit" variant="outline" loading={save.isPending} className="shrink-0">
            Ubah kata sandi
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TwofaCard({ user }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['twofa'], queryFn: api.twofa.status });
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const enabled = Boolean(data?.enabled);
  const isAdmin = Boolean(user?.is_admin);

  const start = useMutation({
    mutationFn: api.twofa.start,
    onSuccess: (payload) => {
      setSetup(payload);
      setCode('');
    },
    onError: (error) => toast.error(error.message),
  });

  const verify = useMutation({
    mutationFn: () => api.twofa.verify({ code }),
    onSuccess: () => {
      setSetup(null);
      setCode('');
      queryClient.invalidateQueries({ queryKey: ['twofa'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success('2FA berhasil diaktifkan.');
    },
    onError: (error) => toast.error(error.message),
  });

  const disable = useMutation({
    mutationFn: () => api.twofa.disable({ password }),
    onSuccess: () => {
      setPassword('');
      queryClient.invalidateQueries({ queryKey: ['twofa'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });
      toast.success('2FA telah dinonaktifkan.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-ink-100">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Autentikasi Dua Faktor (2FA)</h2>
            <p className="text-[11px] text-ink-400">
              {isAdmin
                ? 'Akun admin wajib memakai 2FA sebelum dapat mengakses fitur dasbor.'
                : 'Lindungi akun dengan kode dari aplikasi authenticator (TOTP).'}
            </p>
          </div>
          {!isLoading ? (
            <span
              className={cn(
                'ml-auto rounded-full border px-2.5 py-1 text-[9.5px] font-bold',
                enabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700',
              )}
            >
              {enabled ? 'Aktif' : 'Belum aktif'}
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {isLoading ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : enabled ? (
          <div className="space-y-3">
            <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Setiap kali masuk, Anda akan diminta kode 6 digit dari aplikasi authenticator.
            </p>
            {isAdmin ? (
              <p className="rounded-xl bg-ink-25 px-4 py-3 text-[10.5px] leading-relaxed text-ink-500 ring-1 ring-ink-100">
                2FA tidak dapat dinonaktifkan untuk akun admin.
              </p>
            ) : (
              <form
                className="flex flex-col gap-3 rounded-xl bg-ink-25 px-4 py-3 ring-1 ring-ink-100 sm:flex-row sm:items-center"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!password) {
                    toast.error('Masukkan kata sandi untuk menonaktifkan 2FA.');
                    return;
                  }
                  disable.mutate();
                }}
              >
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Kata sandi saat ini"
                  className="sm:max-w-xs"
                />
                <Button type="submit" variant="outline" loading={disable.isPending} className="shrink-0">
                  Nonaktifkan 2FA
                </Button>
              </form>
            )}
          </div>
        ) : setup ? (
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              {setup.qr ? (
                <img src={setup.qr} alt="QR 2FA" className="h-[180px] w-[180px] rounded-xl ring-1 ring-ink-100" />
              ) : null}
              <div className="min-w-0 space-y-2 text-[11.5px] leading-relaxed text-ink-600">
                <p className="font-semibold text-ink-800">1. Pindai QR atau masukkan kunci manual ini:</p>
                <div className="flex items-center gap-2 rounded-lg bg-ink-25 px-3 py-2 font-mono text-[11px] ring-1 ring-ink-100">
                  <span className="truncate">{setup.secret}</span>
                  <CopyButton value={setup.secret} />
                </div>
                <p>2. Masukkan kode 6 digit yang muncul di aplikasi untuk mengaktifkan.</p>
              </div>
            </div>
            <form
              className="flex flex-col gap-3 sm:flex-row sm:items-center"
              onSubmit={(event) => {
                event.preventDefault();
                if (!/^\d{6}$/.test(code)) {
                  toast.error('Kode harus 6 digit.');
                  return;
                }
                verify.mutate();
              }}
            >
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Kode 6 digit"
                className="tracking-[0.3em] sm:max-w-[180px]"
              />
              <Button type="submit" variant="brand" loading={verify.isPending}>
                Aktifkan 2FA
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSetup(null)}>
                Batal
              </Button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl bg-ink-25 px-4 py-3 ring-1 ring-ink-100 sm:flex-row sm:items-center">
            <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-ink-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
              Gunakan Google Authenticator, Authy, atau aplikasi TOTP lain yang kompatibel.
            </p>
            <Button
              variant="brand"
              loading={start.isPending}
              onClick={() => start.mutate()}
              className="shrink-0"
            >
              Aktifkan 2FA
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function ThemeCard() {
  const { theme, setTheme } = useTheme();

  const options = [
    {
      value: 'light',
      label: 'Terang',
      description: 'Tampilan cerah dengan latar putih.',
      icon: Sun,
      preview: { bg: '#f6f8fa', card: '#ffffff', line: '#c5cdd9', border: '#e1e6ed', sidebar: '#0a111d' },
    },
    {
      value: 'dark',
      label: 'Gelap',
      description: 'Lebih nyaman untuk mata di ruangan redup.',
      icon: Moon,
      preview: { bg: '#0a111d', card: '#162235', line: '#64748b', border: '#26344a', sidebar: '#101a2b' },
    },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-ink-100">
            <Palette className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Tampilan</h2>
            <p className="text-[11px] text-ink-400">Pilih tema terang atau gelap untuk seluruh dashboard.</p>
          </div>
          <span className="ml-auto rounded-full border border-ink-200 bg-ink-25 px-2.5 py-1 text-[9.5px] font-bold text-ink-500">
            {theme === 'dark' ? 'Gelap aktif' : 'Terang aktif'}
          </span>
        </div>
      </div>
      <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
        {options.map((option) => {
          const Icon = option.icon;
          const active = theme === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setTheme(option.value)}
              aria-pressed={active}
              className={cn(
                'rounded-xl border p-3 text-left transition',
                active
                  ? 'border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/15'
                  : 'border-ink-200 bg-white hover:border-ink-300 hover:bg-ink-50',
              )}
            >
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[12.5px] font-bold text-ink-800">
                  <Icon className="h-4 w-4 text-ink-500" />
                  {option.label}
                </span>
                <span
                  className={cn(
                    'grid h-4 w-4 place-items-center rounded-full border',
                    active ? 'border-brand-600 bg-brand-600 text-white' : 'border-ink-300 bg-white',
                  )}
                >
                  {active ? <Check className="h-2.5 w-2.5" /> : null}
                </span>
              </span>
              <span
                className="mt-2.5 block overflow-hidden rounded-lg border"
                style={{ borderColor: option.preview.border, backgroundColor: option.preview.bg }}
              >
                <span className="flex h-16">
                  <span
                    className="w-9 border-r"
                    style={{ backgroundColor: option.preview.sidebar, borderColor: option.preview.border }}
                  />
                  <span className="flex-1 p-2">
                    <span className="block h-1.5 w-12 rounded-full" style={{ backgroundColor: option.preview.line }} />
                    <span
                      className="mt-1.5 block h-6 rounded-md border"
                      style={{ backgroundColor: option.preview.card, borderColor: option.preview.border }}
                    />
                  </span>
                </span>
              </span>
              <span className="mt-2 block text-[10px] leading-relaxed text-ink-400">{option.description}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export default function Settings() {
  const { data: meData, isLoading: meLoading } = useQuery({ queryKey: ['me'], queryFn: api.me });
  const { data: statsData, isLoading: statsLoading } = useQuery({ queryKey: ['stats'], queryFn: api.stats });
  const { data: devicesData } = useQuery({ queryKey: ['devices'], queryFn: api.devices });

  const user = meData?.user;
  const devices = devicesData?.items || [];
  const stats = statsData?.totals || {};
  const deviceSummary = statsData?.devices || {};
  const plan = planMeta(user?.plan);

  const usedMessages = Number(stats.sent_this_month) || 0;
  const messageLimit = plan.messageLimit;
  const usedDevices = Number(deviceSummary.total) || 0;
  const messagePercent = messageLimit ? Math.min(100, Math.round((usedMessages / messageLimit) * 100)) : 0;
  const devicePercent = plan.deviceLimit ? Math.min(100, Math.round((usedDevices / plan.deviceLimit) * 100)) : 0;
  const primaryDevice = devices[0] || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan"
        description="Kelola profil, keamanan akun, dan pantau penggunaan kuota paket Anda."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {meLoading ? (
            <Card className="space-y-3 p-6">
              <Skeleton className="h-12 w-48" />
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
            </Card>
          ) : (
            <ProfileCard user={user} />
          )}
          <ThemeCard />
          <PasswordCard />
          <TwofaCard user={user} />
        </div>

        <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <div className="relative overflow-hidden rounded-2xl bg-ink-950 p-5 text-white shadow-float">
            <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-brand-500/20 blur-3xl" />
            <div className="relative">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-400/20 bg-brand-400/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.14em] text-brand-300">
                  <Sparkles className="h-2.5 w-2.5" /> Paket aktif
                </span>
                <Badge className="bg-white/10 text-white ring-white/15">{plan.name}</Badge>
              </div>

              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-[30px] font-extrabold tracking-[-0.03em]">{plan.price}</span>
                <span className="text-[11px] text-ink-400">/ bulan</span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-400">{plan.description}</p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold text-ink-400">
                <CalendarDays className="h-3 w-3 text-brand-400" />
                {user?.plan_expires_at
                  ? `Aktif hingga ${formatDate(user.plan_expires_at)}`
                  : user?.plan === 'free'
                    ? 'Paket gratis tanpa batas waktu'
                    : 'Tanpa batas waktu'}
              </p>

              <div className="mt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-ink-400">Pesan bulan ini</span>
                    <span className="font-bold text-white">
                      {formatNumber(usedMessages)} / {formatNumber(messageLimit)}
                    </span>
                  </div>
                  <ProgressBar
                    value={usedMessages}
                    max={messageLimit}
                    className="mt-1.5 bg-white/10"
                    barClassName={messagePercent > 85 ? 'bg-amber-400' : 'bg-brand-400'}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-ink-400">Perangkat</span>
                    <span className="font-bold text-white">
                      {formatNumber(usedDevices)} / {formatNumber(plan.deviceLimit)}
                    </span>
                  </div>
                  <ProgressBar
                    value={usedDevices}
                    max={plan.deviceLimit}
                    className="mt-1.5 bg-white/10"
                    barClassName={devicePercent > 85 ? 'bg-amber-400' : 'bg-brand-400'}
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-3.5 text-[10px] text-ink-400">
                <span className="flex items-center gap-1.5">
                  <Zap className="h-3 w-3 text-brand-400" /> {formatNumber(plan.messageLimit)} pesan / bulan
                </span>
                <span className="flex items-center gap-1.5">
                  <Smartphone className="h-3 w-3 text-brand-400" /> {plan.deviceLimit} perangkat
                </span>
              </div>

              <Link
                to="/app/billing"
                className={buttonClass({ variant: 'white', size: 'sm', className: 'mt-4 w-full' })}
              >
                Kelola paket & pembayaran <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-ink-100 px-5 py-3.5">
              <p className="text-[12px] font-bold text-ink-800">Informasi akun</p>
            </div>
            <div className="divide-y divide-ink-100">
              {[
                ['Status paket', plan.name, CreditCard],
                user?.plan_expires_at
                  ? ['Masa aktif', formatDateLong(user.plan_expires_at), CalendarDays]
                  : ['Masa aktif', 'Tanpa batas waktu', CalendarDays],
                ['Terdaftar sejak', user?.created_at ? formatDateLong(user.created_at) : '—', CalendarDays],
                ['Email login', user?.email || '—', Mail],
                ['Perangkat aktif', `${formatNumber(deviceSummary.connected || 0)} terhubung`, Smartphone],
              ].map(([label, value, Icon]) => (
                <div key={label} className="flex items-center gap-3 px-5 py-3">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                  <span className="text-[11px] text-ink-500">{label}</span>
                  <span className="ml-auto max-w-[160px] truncate text-right text-[11px] font-semibold text-ink-800">
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          {primaryDevice ? (
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <KeyRound className="h-3.5 w-3.5" />
                  </span>
                  <p className="text-[11.5px] font-bold text-ink-800">Token API</p>
                </div>
                <Link to="/app/devices" className="text-[10px] font-bold text-brand-700 hover:text-brand-800">
                  Kelola
                </Link>
              </div>
              <div className="mt-2.5">
                <CopyButton value={primaryDevice.token} showValue />
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-ink-400">
                Token untuk <strong className="text-ink-600">{primaryDevice.name}</strong>. Jangan bagikan token ke
                pihak yang tidak berwenang.
              </p>
            </Card>
          ) : null}

          <Card className="p-4">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink-50 text-ink-500">
                <LifeBuoy className="h-3.5 w-3.5" />
              </span>
              <p className="text-[11.5px] font-bold text-ink-800">Butuh bantuan?</p>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
              Ada pertanyaan tentang paket, kuota, atau integrasi? Tim kami siap membantu.
            </p>
            <div className="mt-3 grid gap-2">
              <a
                href="mailto:hello@tristan.id"
                className={buttonClass({ variant: 'outline', size: 'sm', className: 'w-full' })}
              >
                <Mail className="h-3.5 w-3.5" /> hello@tristan.id
              </a>
              <Link to="/app/api" className={buttonClass({ variant: 'soft', size: 'sm', className: 'w-full' })}>
                Buka dokumentasi <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <Callout tone="slate" icon={ShieldCheck}>
        Akun Anda dilindungi dengan enkripsi kata sandi bcrypt dan sesi JWT httpOnly. Keluar dari perangkat yang tidak
        lagi Anda gunakan untuk menjaga keamanan akun.
      </Callout>
    </div>
  );
}