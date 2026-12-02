import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail, UserRound } from 'lucide-react';
import { api } from '../lib/api.js';
import { Button, Field, Input, useToast } from '../components/ui.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import TurnstileWidget from '../components/TurnstileWidget.jsx';

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [formError, setFormError] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: configData, isLoading: configLoading, isError: configFailed } = useQuery({
    queryKey: ['config'],
    queryFn: api.config,
    staleTime: 5 * 60 * 1000,
  });
  const turnstileEnabled = Boolean(configData?.turnstile?.enabled);

  const register = useMutation({
    mutationFn: api.register,
    onSuccess: ({ user }) => {
      queryClient.setQueryData(['me'], { user });
      toast.success('Akun berhasil dibuat. Selamat datang di Tristan!');
      navigate('/app', { replace: true });
    },
  });

  useEffect(() => {
    if (register.isError) {
      setTurnstileToken(null);
      setTurnstileReset((value) => value + 1);
    }
  }, [register.isError, register.error]);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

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
    register.mutate({
      ...form,
      ...(turnstileEnabled ? { turnstile_token: turnstileToken } : {}),
    });
  };

  const fields = register.error?.fields || {};

  return (
    <AuthLayout
      title="Buat akun gratis"
      subtitle="Mulai kirim pesan WhatsApp otomatis dalam hitungan menit. Gratis 500 pesan pertama."
      footer={
        <>
          Sudah punya akun?{' '}
          <Link to="/login" className="font-bold text-brand-700 hover:text-brand-800">
            Masuk di sini
          </Link>
        </>
      }
    >
      {formError || register.isError ? (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12.5px] text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError || register.error.message}</span>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-4">
        <Field label="Nama lengkap" htmlFor="name" error={fields.name}>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              id="name"
              autoComplete="name"
              required
              value={form.name}
              onChange={update('name')}
              placeholder="Nama Anda"
              className="pl-10"
              invalid={Boolean(fields.name)}
            />
          </div>
        </Field>

        <Field label="Alamat email" htmlFor="email" error={fields.email}>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={update('email')}
              placeholder="nama@perusahaan.com"
              className="pl-10"
              invalid={Boolean(fields.email)}
            />
          </div>
        </Field>

        <Field label="Kata sandi" htmlFor="password" hint="Minimal 6 karakter" error={fields.password}>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={6}
              value={form.password}
              onChange={update('password')}
              placeholder="Buat kata sandi yang kuat"
              className="pl-10 pr-11"
              invalid={Boolean(fields.password)}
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
          action="register"
          onToken={setTurnstileToken}
          resetKey={turnstileReset}
        />

        <Button type="submit" variant="brand" size="lg" className="w-full" loading={register.isPending} rightIcon={ArrowRight}>
          Buat akun gratis
        </Button>
      </form>

      <p className="mt-5 text-center text-[10.5px] leading-relaxed text-ink-400">
        Dengan mendaftar, Anda menyetujui penggunaan layanan secara bertanggung jawab sesuai kebijakan WhatsApp.
      </p>
    </AuthLayout>
  );
}