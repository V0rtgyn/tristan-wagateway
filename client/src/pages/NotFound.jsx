import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Logo } from '../components/Logo.jsx';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink-50 px-6 text-center">
      <Link to="/" className="mb-10 rounded-xl">
        <Logo subtitle />
      </Link>
      <div className="grid h-16 w-16 place-items-center rounded-2xl border border-ink-200 bg-white text-ink-400 shadow-card">
        <Compass className="h-7 w-7" />
      </div>
      <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-brand-600">Error 404</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-500">
        Halaman yang Anda cari mungkin sudah dipindahkan atau tidak pernah ada.
      </p>
      <Link
        to="/app"
        className="mt-7 inline-flex h-10 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white transition hover:bg-ink-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke dashboard
      </Link>
    </div>
  );
}