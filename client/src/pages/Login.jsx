import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, Sparkles } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, Field, Input, useToast } from '../components/ui.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import TurnstileWidget from '../components/TurnstileWidget.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [formError, setFormError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: configData, isLoading: configLoading, isError: configFailed } = useQuery({
    queryKey: ['config'],
    queryFn: api.config,
    staleTime: 5 * 60 * 1000,
  });
  const turnstileEnabled = Boolean(configData?.turnstile?.enabled);

  const login = useMutation({
    mutationFn: api.login,
    onSuccess: ({ user }) => {
      queryClient.setQueryData(['me'], { user });
      toast.success(`Selamat datang kembali, ${user.name.split(' ')[0]}!`);
      const from = location.state?.from;
      navigate(from?.startsWith('/app') ? from : '/app', { replace: true });
    },
  });

  useEffect(() => {
    if (login.isError) {
      setTurnstileToken(null);
      setTurnstileReset((value) => value + 1);
    }
  }, [login.isError, login.error]);

  const submit = (event) => {
    event.preventDefault();
    if (configLoading) return;
    if (configFailed) {
      setFormError('Konfigurasi keamanan tidak dapat dimuat. Muat ulang halaman lalu coba lagi.');
      return;
    }
    if (turnstileEnabled && !turnstileToken) {
      setFormError('Selesaikan verifikasi keamanan terlebih dahulu.');
      return;
    }
    setFormError('');
    login.mutate({
      email,
      password,
      ...(turnstileEnabled ? { turnstile_token: turnstileToken } : {}),
    });
  };

  const useDemo = () => {
    setEmail('demo@tristan.id');
    setPassword('demo123');
    if (configLoading) return;
    if (configFailed) {
      setFormError('Konfigurasi keamanan tidak dapat dimuat. Muat ulang halaman lalu coba lagi.');
      return;
    }
    if (turnstileEnabled && !turnstileToken) {
      setFormError('');
      toast.info('Kredensial demo sudah terisi. Selesaikan verifikasi keamanan lalu klik Masuk.');
      return;
    }
    setFormError('');
    login.mutate({
      email: 'demo@tristan.id',
      password: 'demo123',
      ...(turnstileEnabled ? { turnstile_token: turnstileToken } : {}),
    });
  };

  return (
    <AuthLayout
      title="Masuk ke dashboard"
      subtitle="Kelola perangkat, kirim pesan, dan pantau seluruh aktivitas WhatsApp bisnis Anda."
      footer={
        <>
          Belum punya akun?{' '}
          <Link to="/register" className="font-bold text-brand-700 hover:text-brand-800">
            Daftar gratis
          </Link>
        </>
      }
    >
      {formError || login.isError ? (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12.5px] text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError || login.error.message}</span>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-4">
        <Field label="Alamat email" htmlFor="email">
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nama@perusahaan.com"
              className="pl-10"
            />
          </div>
        </Field>

        <Field label="Kata sandi" htmlFor="password">
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Masukkan kata sandi"
              className="pl-10 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <TurnstileWidget
          action="login"
          onToken={setTurnstileToken}
          resetKey={turnstileReset}
        />

        <Button type="submit" variant="brand" size="lg" className="w-full" loading={login.isPending} rightIcon={ArrowRight}>
          Masuk ke dashboard
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-ink-200" />
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-400">atau coba dulu</span>
        <span className="h-px flex-1 bg-ink-200" />
      </div>

      <div className="rounded-xl border border-brand-200/80 bg-brand-50/70 p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-100 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-brand-900">Ingin langsung melihat semua fitur?</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-brand-800/70">
              Masuk dengan akun demo yang sudah berisi perangkat, pesan, kontak, dan template contoh.
            </p>
            <button
              type="button"
              onClick={useDemo}
              disabled={login.isPending}
              className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-bold text-brand-700 transition hover:text-brand-800 disabled:opacity-60"
            >
              {login.isPending ? 'Menyiapkan demo...' : 'Masuk dengan akun demo'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <p className="mt-1.5 font-mono text-[10px] text-brand-700/60">demo@tristan.id · demo123</p>
          </div>
        </div>
      </div>
    </AuthLayout>
  );
}