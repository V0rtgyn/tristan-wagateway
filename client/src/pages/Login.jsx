import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, Field, Input, useToast } from '../components/ui.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import TurnstileWidget from '../components/TurnstileWidget.jsx';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [twofaCode, setTwofaCode] = useState('');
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

  const needTwofa = Boolean(login.error?.fields?.twofa_code);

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

        {needTwofa ? (
          <Field label="Kode 2FA" htmlFor="twofa_code" error={login.error?.fields?.twofa_code}>
            <div className="relative">
              <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                id="twofa_code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={twofaCode}
                onChange={(event) => setTwofaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6 digit dari aplikasi authenticator"
                className="pl-10 tracking-[0.3em]"
              />
            </div>
          </Field>
        ) : null}

        <TurnstileWidget
          action="login"
          onToken={setTurnstileToken}
          resetKey={turnstileReset}
        />

        <Button type="submit" variant="brand" size="lg" className="w-full" loading={login.isPending} rightIcon={ArrowRight}>
          Masuk ke dashboard
        </Button>
      </form>
    </AuthLayout>
  );
}