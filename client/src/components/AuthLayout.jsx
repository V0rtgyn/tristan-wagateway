import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCheck, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { Logo } from './Logo.jsx';
import { Avatar } from './ui.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export default function AuthLayout({ children, title, subtitle, footer }) {
  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1.02fr_1fr]">
      <div className="relative hidden min-h-screen flex-col justify-between overflow-hidden bg-ink-950 p-10 text-white lg:flex xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-40" />
        <div className="pointer-events-none absolute -left-24 top-1/4 h-96 w-96 rounded-full bg-brand-500/20 blur-[100px]" />
        <div className="pointer-events-none absolute -right-20 bottom-0 h-80 w-80 rounded-full bg-emerald-400/10 blur-[80px]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/50 to-transparent" />

        <div className="relative z-10">
          <Link to="/" className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30">
            <Logo onDark subtitle />
          </Link>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-400/20 bg-brand-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-300">
            <Sparkles className="h-3 w-3" />
            WhatsApp Gateway untuk bisnis
          </span>
          <h1 className="mt-5 text-[34px] font-extrabold leading-[1.15] tracking-[-0.035em] xl:text-[38px]">
            Kelola semua pesan
            <br />
            WhatsApp dari
            <span className="text-gradient-brand"> satu dashboard.</span>
          </h1>
          <p className="mt-4 max-w-sm text-[13.5px] leading-relaxed text-ink-400">
            Hubungkan perangkat, kirim pesan lewat API, jalankan siaran massal, dan balas pelanggan secara otomatis.
          </p>

          <div className="relative mt-9">
            <div className="absolute -right-5 -top-5 z-20 flex animate-float items-center gap-2 rounded-xl border border-white/10 bg-ink-900/95 px-3.5 py-2.5 shadow-float backdrop-blur">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-500/15 text-brand-400">
                <Zap className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="text-[10px] font-bold text-white">API merespons</p>
                <p className="text-[9px] text-brand-300">200 OK · 42 ms</p>
              </div>
            </div>

            <div className="w-[88%] rounded-2xl border border-white/10 bg-white/[0.05] p-3 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-1.5 pb-2.5">
                <div className="flex items-center gap-2">
                  <Avatar name="Tristan Store" size="xs" className="bg-brand-500/20 text-brand-300" />
                  <div>
                    <p className="text-[11px] font-bold text-white">Tristan Store</p>
                    <p className="flex items-center gap-1 text-[9px] text-brand-300">
                      <span className="h-1 w-1 rounded-full bg-brand-400" /> online
                    </p>
                  </div>
                </div>
                <span className="flex items-center gap-1 rounded-full bg-brand-500/10 px-2 py-1 text-[8px] font-bold text-brand-300">
                  <ShieldCheck className="h-2.5 w-2.5" /> Terhubung
                </span>
              </div>
              <div className="space-y-2 px-1 pt-3">
                <div className="max-w-[82%] rounded-xl rounded-tl-sm bg-white/[0.09] px-3 py-2">
                  <p className="text-[10.5px] leading-relaxed text-ink-100">Hai kak, pesanan saya sudah dikirim?</p>
                  <p className="mt-1 text-right text-[8px] text-ink-500">10:24</p>
                </div>
                <div className="ml-auto max-w-[85%] rounded-xl rounded-tr-sm bg-brand-500/20 px-3 py-2 ring-1 ring-inset ring-brand-400/20">
                  <p className="text-[10.5px] leading-relaxed text-brand-50">
                    Halo Budi! Pesanan #TRX-88213 sudah dikirim hari ini. Nomor resi dikirim menyusul ya.
                  </p>
                  <p className="mt-1 flex items-center justify-end gap-1 text-[8px] text-brand-300">
                    10:25 <CheckCheck className="h-2.5 w-2.5" />
                  </p>
                </div>
                <div className="flex items-center gap-1.5 pl-1 pt-0.5 text-[8.5px] text-ink-500">
                  <span className="h-1 w-1 animate-pulse rounded-full bg-brand-400" />
                  Dikirim otomatis · 1,2 detik
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-6">
          {[
            ['12 jt+', 'Pesan terkirim'],
            ['99,9%', 'Uptime API'],
            ['2.400+', 'Bisnis aktif'],
          ].map(([value, label]) => (
            <div key={label}>
              <p className="text-lg font-extrabold tracking-tight text-white">{value}</p>
              <p className="mt-0.5 text-[10px] font-medium text-ink-500">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-h-screen flex-col">
        <div className="flex items-center justify-between px-5 pt-5 sm:px-8 lg:px-10">
          <Link to="/" className="rounded-xl lg:hidden">
            <Logo subtitle />
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-500 transition hover:text-ink-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke beranda
            </Link>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8 lg:px-10">
          <div className="w-full max-w-[400px]">
            <h2 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink-900">{title}</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink-500">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center text-[13px] text-ink-500">{footer}</div> : null}
          </div>
        </div>

        <div className="px-5 py-5 text-center text-[10px] text-ink-400 sm:px-8">
          © {new Date().getFullYear()} Tristan Whatsapp Gateway · Didukung Baileys
        </div>
      </div>
    </div>
  );
}