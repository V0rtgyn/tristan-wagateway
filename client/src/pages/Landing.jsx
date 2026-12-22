import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronRight,
  Code2,
  FileText,
  Globe,
  Mail,
  Megaphone,
  Menu,
  MessageCircle,
  Plus,
  Rocket,
  ScanLine,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  UserPlus,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import { Logo } from '../components/Logo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { Avatar, CodeBlock } from '../components/ui.jsx';
import { cn } from '../lib/format.js';

const navLinks = [
  { label: 'Fitur', href: '#fitur' },
  { label: 'Cara Kerja', href: '#cara-kerja' },
  { label: 'Harga', href: '#harga' },
  { label: 'API', href: '#api' },
];

const features = [
  {
    icon: Code2,
    title: 'API yang simpel',
    description:
      'Kirim pesan cukup dengan satu HTTP request. Contoh siap pakai untuk cURL, JavaScript, PHP, dan bahasa lainnya.',
    tone: 'bg-brand-50 text-brand-700 ring-brand-100',
  },
  {
    icon: Smartphone,
    title: 'Multi perangkat',
    description:
      'Kelola beberapa nomor WhatsApp dalam satu akun. Setiap perangkat punya token API, webhook, dan status sendiri.',
    tone: 'bg-sky-50 text-sky-700 ring-sky-100',
  },
  {
    icon: Megaphone,
    title: 'Siaran massal',
    description:
      'Kirim ke ratusan kontak dengan jeda otomatis, penjadwalan, personalisasi nama, dan laporan status per penerima.',
    tone: 'bg-amber-50 text-amber-700 ring-amber-100',
  },
  {
    icon: FileText,
    title: 'Template & personalisasi',
    description:
      'Simpan pesan yang sering dipakai, gunakan variabel {{nama}}, lalu kirim dalam hitungan detik dari dashboard.',
    tone: 'bg-violet-50 text-violet-700 ring-violet-100',
  },
  {
    icon: Webhook,
    title: 'Webhook realtime',
    description:
      'Terima notifikasi saat pesan terkirim, gagal, atau ada pesan masuk langsung ke sistem Anda — lengkap dengan signature.',
    tone: 'bg-rose-50 text-rose-700 ring-rose-100',
  },
  {
    icon: ShieldCheck,
    title: 'Auto reconnect & auto reply',
    description:
      'Sesi tersimpan dan pulih otomatis. Balas pelanggan secara otomatis berdasarkan kata kunci yang Anda tentukan.',
    tone: 'bg-teal-50 text-teal-700 ring-teal-100',
  },
];

const steps = [
  {
    icon: UserPlus,
    number: '01',
    title: 'Buat akun gratis',
    description: 'Daftar dalam 30 detik. Tidak perlu kartu kredit atau verifikasi berbelit.',
  },
  {
    icon: ScanLine,
    number: '02',
    title: 'Hubungkan WhatsApp',
    description: 'Pindai QR atau masukkan kode pairing. Sesi tersimpan dan terhubung ulang otomatis.',
  },
  {
    icon: Rocket,
    number: '03',
    title: 'Kirim & otomatiskan',
    description: 'Pakai dashboard atau API. Pantau status pengiriman dan tanggapi pelanggan lebih cepat.',
  },
];

const plans = [
  {
    name: 'Gratis',
    price: 'Rp0',
    suffix: '/ selamanya',
    description: 'Untuk mencoba dan kebutuhan personal.',
    features: ['1 perangkat WhatsApp', '500 pesan per bulan', 'Dashboard & API lengkap', 'Webhook standar', '1 aturan auto-reply'],
    cta: 'Mulai gratis',
    highlight: false,
  },
  {
    name: 'Starter',
    price: 'Rp39rb',
    suffix: '/ bulan',
    description: 'Untuk personal, freelancer, dan UMKM yang baru mulai.',
    features: [
      '2 perangkat WhatsApp',
      '3.000 pesan per bulan',
      'Dashboard & API lengkap',
      'Siaran massal & penjadwalan',
      'Webhook standar',
      'Dukungan email',
    ],
    cta: 'Mulai starter',
    highlight: false,
  },
  {
    name: 'Pro',
    price: 'Rp99rb',
    suffix: '/ bulan',
    description: 'Pilihan favorit bisnis yang sedang tumbuh.',
    features: [
      '3 perangkat WhatsApp',
      '10.000 pesan per bulan',
      'Siaran massal & penjadwalan',
      'Template tanpa batas',
      'Webhook + signature',
      'Dukungan prioritas',
    ],
    cta: 'Coba 14 hari gratis',
    highlight: true,
  },
  {
    name: 'Bisnis',
    price: 'Rp299rb',
    suffix: '/ bulan',
    description: 'Untuk operasional dengan volume tinggi.',
    features: [
      '10 perangkat WhatsApp',
      '1.000.000 pesan per bulan',
      'Semua fitur Pro',
      'Kuota siaran lebih besar',
      'Prioritas antrean pengiriman',
      'Pendampingan integrasi',
    ],
    cta: 'Hubungi sales',
    highlight: false,
  },
  {
    name: 'Enterprise',
    price: 'Rp999rb',
    suffix: '/ bulan',
    description: 'Untuk korporat, agency, dan operasional multi-cabang.',
    features: [
      '25 perangkat WhatsApp',
      '5.000.000 pesan per bulan',
      'Semua fitur Bisnis',
      'Prioritas tertinggi antrean',
      'Pendampingan integrasi dedicated',
      'Dukungan prioritas 24/7',
    ],
    cta: 'Mulai enterprise',
    highlight: false,
  },
];

const faqs = [
  {
    q: 'Apakah harus scan QR setiap kali mengirim pesan?',
    a: 'Tidak. Cukup hubungkan perangkat satu kali, lalu sesi tersimpan otomatis. Selama sesi WhatsApp masih valid, gateway akan menghubungkan ulang sendiri ketika koneksi terputus.',
  },
  {
    q: 'Apakah nomor saya aman? Apakah bisa terkena banned?',
    a: 'Tristan menggunakan koneksi WhatsApp Web melalui Baileys, bukan API resmi Meta. Untuk menjaga keamanan, gunakan nomor khusus bisnis, hangatkan nomor secara bertahap, balas pesan masuk, dan hindari mengirim pesan massal tanpa jeda.',
  },
  {
    q: 'Bisakah mengirim ke grup atau nomor luar negeri?',
    a: 'Bisa. Masukkan ID grup yang diakhiri @g.us untuk grup, atau nomor internasional dengan kode negara. Parameter countryCode juga tersedia di API untuk format lokal.',
  },
  {
    q: 'Format jadwal pengiriman seperti apa?',
    a: 'Gunakan format ISO 8601, misalnya 2026-12-31T10:00:00+07:00 untuk pukul 10.00 WIB. Dashboard sudah otomatis mengonversi jadwal yang Anda pilih.',
  },
  {
    q: 'Apakah platform ini open source dan bisa di-hosting sendiri?',
    a: 'Ya. Tristan Whatsapp Gateway dibangun dengan Node.js, Express, React, dan Baileys. Anda dapat menjalankannya di server sendiri dan menyesuaikan kuota maupun kebijakan internal.',
  },
];

const apiExamples = {
  cURL: [
    'curl -X POST "https://gateway.tristan.id/send" \\',
    '  -H "Authorization: TOKEN_PERANGKAT" \\',
    '  -H "Content-Type: application/json" \\',
    "  -d '{",
    '    "target": "628123456789",',
    '    "message": "Halo Kak! Pesanan #TRX-88213 sudah dikirim."',
    "  }'",
  ].join('\n'),
  JavaScript: [
    "const response = await fetch('https://gateway.tristan.id/send', {",
    "  method: 'POST',",
    '  headers: {',
    "    'Authorization': 'TOKEN_PERANGKAT',",
    "    'Content-Type': 'application/json',",
    '  },',
    '  body: JSON.stringify({',
    "    target: '628123456789',",
    "    message: 'Halo Kak! Pesanan #TRX-88213 sudah dikirim.',",
    '  }),',
    '});',
    '',
    'const data = await response.json();',
    'console.log(data.status); // true',
  ].join('\n'),
  PHP: [
    '<?php',
    '$payload = json_encode([',
    "  'target' => '628123456789',",
    "  'message' => 'Halo Kak! Pesanan #TRX-88213 sudah dikirim.',",
    ']);',
    '',
    "$ch = curl_init('https://gateway.tristan.id/send');",
    "curl_setopt($ch, CURLOPT_POST, true);",
    "curl_setopt($ch, CURLOPT_HTTPHEADER, [",
    "  'Authorization: TOKEN_PERANGKAT',",
    "  'Content-Type: application/json',",
    ']);',
    'curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);',
    'curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);',
    '$response = curl_exec($ch);',
  ].join('\n'),
};

const responseExample = `{
  "status": true,
  "message": "Pesan berhasil masuk antrean pengiriman.",
  "count": 1,
  "schedule": "2026-12-02T13:30:00.000Z",
  "data": [
    { "id": "msg_8f3a...", "target": "628123456789@s.whatsapp.net" }
  ]
}`;

const logos = ['tokoku', 'Niaga+', 'Kopikita', 'sebisa', 'RuangTani', 'Belanja.id'];

function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-ink-200/60 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link to="/" className="rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20">
          <Logo subtitle />
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3.5 py-2 text-[13px] font-semibold text-ink-600 transition hover:bg-ink-100/70 hover:text-ink-900"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <ThemeToggle />
          <Link
            to="/login"
            className="inline-flex h-10 items-center rounded-xl px-4 text-[13px] font-semibold text-ink-600 transition hover:bg-ink-100 hover:text-ink-900"
          >
            Masuk
          </Link>
          <Link
            to="/register"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-[13px] font-semibold text-white shadow-sm shadow-brand-900/10 transition hover:bg-brand-700"
          >
            Coba gratis
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="grid h-10 w-10 place-items-center rounded-xl border border-ink-200 bg-white text-ink-700"
            aria-label="Buka menu"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-ink-100 bg-white px-5 pb-5 pt-3 md:hidden">
          <nav className="space-y-1">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-ink-600 hover:bg-ink-50"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link
              to="/login"
              className="flex h-10 items-center justify-center rounded-xl border border-ink-200 text-[13px] font-semibold text-ink-700"
            >
              Masuk
            </Link>
            <Link
              to="/register"
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-600 text-[13px] font-semibold text-white"
            >
              Coba gratis <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}

function PhoneMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[430px] px-2 pb-12 pt-4 sm:px-8 lg:px-0">
      <div className="absolute left-1/2 top-10 -z-10 h-[430px] w-[330px] -translate-x-1/2 rounded-[80px] bg-gradient-to-b from-brand-200/70 via-brand-100/40 to-transparent blur-2xl" />

      <div className="relative z-10 mx-auto w-[292px] overflow-hidden rounded-[2.35rem] border-[9px] border-ink-950 bg-ink-950 shadow-float sm:w-[310px]">
        <div className="chat-canvas flex h-[490px] flex-col sm:h-[520px]">
          <div className="flex items-center gap-2.5 bg-gradient-to-r from-[#075e54] to-[#0b7a67] px-3.5 pb-3 pt-4 text-white">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15 text-[11px] font-bold">TS</span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-bold">Tristan Store</p>
              <p className="text-[9.5px] text-emerald-100/80">online · balasan otomatis</p>
            </div>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-[10px]">⌕</span>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-[10px]">⋮</span>
          </div>

          <div className="flex-1 space-y-2 overflow-hidden px-2.5 py-3">
            <div className="mx-auto w-fit rounded-md bg-white/60 px-2 py-1 text-[8px] font-semibold text-ink-500 shadow-sm">
              HARI INI
            </div>
            <div className="max-w-[82%] rounded-xl rounded-tl-sm bg-white px-3 py-2 shadow-sm">
              <p className="text-[10.5px] leading-relaxed text-ink-800">
                Halo kak, pesanan saya sudah dikirim belum?
              </p>
              <p className="mt-1 text-right text-[8px] text-ink-400">09.41</p>
            </div>

            <div className="ml-auto max-w-[86%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 shadow-sm">
              <p className="text-[10.5px] leading-relaxed text-ink-800">
                Halo Budi! Pesanan <strong>#TRX-88213</strong> sudah dikirim hari ini ya. Resi menyusul.
              </p>
              <div className="mt-1 flex items-center justify-end gap-1 text-[8px] text-ink-400">
                09.42 <CheckCheck className="h-2.5 w-2.5 text-sky-500" />
              </div>
            </div>

            <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-white p-1.5 shadow-sm">
              <div className="rounded-lg bg-gradient-to-br from-brand-600 to-brand-800 px-3 py-2.5 text-white">
                <p className="text-[8px] font-bold uppercase tracking-[0.12em] text-brand-200">Promo Desember</p>
                <p className="mt-1 text-[11px] font-extrabold leading-tight">Diskon 25% semua produk</p>
                <p className="mt-1 text-[8.5px] text-brand-100/90">Berlaku sampai 31 Desember</p>
                <span className="mt-2 inline-flex rounded-md bg-white/15 px-2 py-1 text-[8px] font-bold">Lihat katalog</span>
              </div>
              <div className="flex items-center justify-between px-1.5 pb-0.5 pt-1.5">
                <span className="text-[8px] text-ink-400">09.43</span>
                <span className="flex items-center gap-0.5 text-[8px] text-ink-400">
                  Terkirim otomatis <CheckCheck className="h-2.5 w-2.5 text-sky-500" />
                </span>
              </div>
            </div>

            <div className="flex w-fit items-center gap-1.5 rounded-lg rounded-tl-sm bg-white/80 px-2.5 py-2 shadow-sm">
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-400 [animation-delay:0ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-400 [animation-delay:150ms]" />
              <span className="h-1 w-1 animate-bounce rounded-full bg-ink-400 [animation-delay:300ms]" />
            </div>
          </div>

          <div className="flex items-center gap-2 bg-[#f0f2f5] px-2.5 py-2">
            <div className="flex flex-1 items-center rounded-full bg-white px-3 py-2 text-[9.5px] text-ink-400 shadow-sm">
              Tulis pesan
            </div>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#00a884] text-white shadow-sm">
              <Send className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>

      <div className="absolute -right-1 top-16 z-20 hidden w-[174px] animate-float rounded-xl border border-ink-200/80 bg-white p-3.5 shadow-float sm:block lg:-right-4">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[9px] font-semibold text-ink-400">Pesan terkirim</p>
            <p className="text-[15px] font-extrabold tracking-tight text-ink-900">12.480</p>
          </div>
          <span className="ml-auto rounded-full bg-brand-50 px-1.5 py-0.5 text-[8px] font-bold text-brand-600">+18%</span>
        </div>
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-ink-100">
          <div className="h-full w-[78%] rounded-full bg-gradient-to-r from-brand-400 to-brand-600" />
        </div>
        <p className="mt-1.5 text-[8px] text-ink-400">Bulan ini · 2 perangkat aktif</p>
      </div>

      <div className="absolute -left-2 bottom-14 z-20 hidden w-[196px] animate-float-slow rounded-xl border border-white/10 bg-ink-950 p-3 shadow-float sm:block lg:-left-10">
        <div className="flex items-center justify-between">
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[8px] font-bold text-brand-300">POST /send</span>
          <span className="flex items-center gap-1 text-[8px] font-semibold text-brand-400">
            <span className="h-1 w-1 rounded-full bg-brand-400" /> 200 OK
          </span>
        </div>
        <div className="mt-2 space-y-1 font-mono text-[8px] leading-relaxed">
          <p className="text-ink-500">"target": "628123...",</p>
          <p className="text-ink-300">"message": "Halo Kak!"</p>
          <p className="text-ink-500">"status": <span className="text-brand-300">true</span></p>
        </div>
        <p className="mt-2 border-t border-white/10 pt-1.5 text-[8px] text-ink-500">42 ms · terkirim 1,2 detik</p>
      </div>

      <div className="absolute left-3 top-6 z-20 hidden items-center gap-1.5 rounded-full border border-brand-200 bg-white px-2.5 py-1.5 shadow-card sm:flex lg:-left-2">
        <span className="relative flex h-2 w-2">
          <span className="absolute h-full w-full animate-ping rounded-full bg-brand-400 opacity-60" />
          <span className="relative h-2 w-2 rounded-full bg-brand-500" />
        </span>
        <span className="text-[9px] font-bold text-ink-600">QR terhubung</span>
      </div>
    </div>
  );
}

function ApiSection() {
  const [tab, setTab] = useState('cURL');
  const tabs = Object.keys(apiExamples);

  return (
    <section id="api" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:py-24">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-ink-950 px-6 py-12 shadow-float sm:px-10 lg:rounded-[2.5rem] lg:px-14 lg:py-16">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand-500/20 blur-[100px]" />
        <div className="pointer-events-none absolute inset-0 bg-dots-dark opacity-30" />
        <div className="relative grid items-center gap-12 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-400/20 bg-brand-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-300">
              <Code2 className="h-3 w-3" /> API-first
            </span>
            <h2 className="mt-5 text-3xl font-extrabold leading-tight tracking-[-0.03em] text-white sm:text-4xl">
              Integrasi semudah
              <span className="text-gradient-brand"> satu request.</span>
            </h2>
            <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-ink-400">
              Tidak perlu SDK rumit. Kirim JSON, dapatkan respons dalam milidetik. Cocok untuk notifikasi transaksi,
              OTP, pengingat, maupun promosi.
            </p>
            <ul className="mt-6 space-y-3">
              {[
                'Autentikasi per perangkat dengan token',
                'Dukungan teks, gambar, video, dokumen, dan audio',
                'Penjadwalan & jeda antar pesan otomatis',
                'Webhook untuk status pengiriman dan pesan masuk',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13px] text-ink-300">
                  <span className="mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-brand-500/15">
                    <Check className="h-3 w-3 text-brand-400" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-500 px-4 text-[13px] font-bold text-white transition hover:bg-brand-400"
              >
                Mulai integrasi <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#fitur"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 px-4 text-[13px] font-semibold text-ink-200 transition hover:bg-white/5"
              >
                Lihat semua fitur
              </a>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1 rounded-t-xl border border-b-0 border-white/10 bg-white/[0.04] px-2 py-1.5">
              {tabs.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTab(item)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-[11px] font-semibold transition',
                    tab === item ? 'bg-white/10 text-white' : 'text-ink-400 hover:text-ink-200',
                  )}
                >
                  {item}
                </button>
              ))}
              <span className="ml-auto hidden items-center gap-1 pr-2 text-[9px] font-semibold text-brand-400 sm:flex">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-400" /> API online
              </span>
            </div>
            <CodeBlock
              code={apiExamples[tab]}
              label={tab === 'cURL' ? 'bash' : tab.toLowerCase()}
              className="rounded-t-none border-t-0"
            />
            <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">respons</span>
                <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[9px] font-bold text-brand-300">200 OK</span>
              </div>
              <pre className="scroll-thin max-h-[180px] overflow-auto p-4 text-[11px] leading-relaxed text-ink-300">
                <code>{responseExample}</code>
              </pre>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-white text-ink-900">
      <Navbar />

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-b from-brand-50/80 via-white to-white" />
          <div className="absolute inset-0 bg-grid opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent_72%)]" />
          <div className="absolute -top-24 left-[12%] h-72 w-72 rounded-full bg-brand-200/40 blur-3xl" />
          <div className="absolute right-0 top-24 h-80 w-80 rounded-full bg-emerald-100/50 blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-7xl px-5 pb-16 pt-12 sm:px-8 lg:grid lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-8 lg:pb-24 lg:pt-16">
          <div className="relative z-10">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200/80 bg-white/80 px-3 py-1.5 text-[10.5px] font-bold text-brand-800 shadow-sm backdrop-blur">
              <span className="flex h-1.5 w-1.5">
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-brand-500 opacity-60" />
                <span className="-ml-1.5 h-1.5 w-1.5 rounded-full bg-brand-500" />
              </span>
              Platform WhatsApp gateway untuk bisnis Indonesia
              <ChevronRight className="h-3 w-3 text-brand-500" />
            </span>

            <h1 className="mt-6 max-w-xl text-[40px] font-extrabold leading-[1.08] tracking-[-0.045em] text-ink-950 sm:text-[52px] lg:text-[56px]">
              Satu API untuk semua
              <span className="mt-1 block">
                pesan WhatsApp <span className="text-gradient-brand">bisnis Anda.</span>
              </span>
            </h1>

            <p className="mt-5 max-w-lg text-[14.5px] leading-relaxed text-ink-500 sm:text-[15px]">
              Kirim notifikasi, OTP, promosi, dan balasan otomatis lewat WhatsApp tanpa scan berulang. Hubungkan sekali,
              otomatiskan selamanya — langsung dari dashboard atau API.
            </p>

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Link
                to="/register"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 text-[14px] font-bold text-white shadow-glow transition hover:bg-brand-700"
              >
                Mulai gratis sekarang
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-5 text-[14px] font-semibold text-ink-700 shadow-sm transition hover:border-ink-300 hover:bg-ink-50"
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-50 text-brand-600">
                  <Send className="h-3 w-3" />
                </span>
                Masuk ke dashboard
              </Link>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] font-medium text-ink-500">
              {['Gratis 500 pesan pertama', 'Tanpa kartu kredit', 'Aktif dalam 2 menit'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-brand-600" />
                  {item}
                </span>
              ))}
            </div>

            <div className="mt-9 flex items-center gap-6 border-t border-ink-200/70 pt-5">
              <div className="flex -space-x-2.5">
                {['Budi Santoso', 'Siti Rahmawati', 'Andi Pratama', 'Dewi Lestari'].map((name) => (
                  <Avatar key={name} name={name} size="sm" className="border-2 border-white text-[9px]" />
                ))}
              </div>
              <div>
                <div className="flex items-center gap-0.5 text-amber-400">
                  {[0, 1, 2, 3, 4].map((star) => (
                    <Star key={star} className="h-3 w-3 fill-current" />
                  ))}
                  <span className="ml-1.5 text-[10.5px] font-bold text-ink-700">4,9/5</span>
                </div>
                <p className="mt-0.5 text-[10.5px] text-ink-500">Dipercaya 2.400+ bisnis di seluruh Indonesia</p>
              </div>
            </div>
          </div>

          <PhoneMockup />
        </div>

        <div className="relative border-y border-ink-200/60 bg-white/60">
          <div className="mx-auto flex max-w-7xl flex-col items-center gap-5 px-5 py-6 sm:px-8 lg:flex-row lg:justify-between">
            <p className="shrink-0 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400">
              Dipercaya tim di
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-12">
              {logos.map((logo, index) => (
                <span
                  key={logo}
                  className={cn(
                    'text-[17px] tracking-tight text-ink-400 transition hover:text-ink-600',
                    index % 3 === 0 && 'font-extrabold',
                    index % 3 === 1 && 'font-semibold italic',
                    index % 3 === 2 && 'font-medium',
                  )}
                >
                  {logo}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="fitur" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-600">Fitur lengkap</span>
            <h2 className="mt-3 text-balance text-3xl font-extrabold tracking-[-0.035em] text-ink-950 sm:text-[40px]">
              Semua yang dibutuhkan untuk WhatsApp bisnis
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-pretty text-[13.5px] leading-relaxed text-ink-500">
              Dari pesan transaksi satu per satu sampai siaran ke ribuan kontak — semuanya dalam satu platform yang rapi.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="group relative rounded-2xl border border-ink-200/70 bg-white p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-ink-900/[0.04]"
                >
                  <span className={cn('grid h-10 w-10 place-items-center rounded-xl ring-1 ring-inset', feature.tone)}>
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <h3 className="mt-4 text-[15px] font-bold tracking-tight text-ink-900">{feature.title}</h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-500">{feature.description}</p>
                  <ArrowUpRight className="absolute right-5 top-5 h-4 w-4 text-ink-300 opacity-0 transition group-hover:opacity-100" />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section id="cara-kerja" className="scroll-mt-24 bg-ink-50/80 px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <div className="lg:sticky lg:top-24">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-600">Cara kerja</span>
              <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.035em] text-ink-950 sm:text-[40px]">
                Dari nol ke pesan pertama, dalam 2 menit.
              </h2>
              <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-ink-500">
                Tanpa instalasi rumit. Cukup daftar, hubungkan nomor WhatsApp, lalu kirim dari dashboard atau integrasikan
                API ke aplikasi Anda.
              </p>
              <Link
                to="/register"
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-ink-900 px-5 text-[13px] font-bold text-white transition hover:bg-ink-800"
              >
                Buat akun sekarang <ArrowRight className="h-4 w-4" />
              </Link>

              <div className="mt-10 grid grid-cols-3 gap-4 border-t border-ink-200 pt-6">
                {[
                  ['12 jt+', 'Pesan terkirim'],
                  ['2.400+', 'Bisnis aktif'],
                  ['99,9%', 'Uptime API'],
                ].map(([value, label]) => (
                  <div key={label}>
                    <p className="text-xl font-extrabold tracking-tight text-ink-900">{value}</p>
                    <p className="mt-0.5 text-[10.5px] text-ink-500">{label}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.number}
                    className="relative flex gap-5 rounded-2xl border border-ink-200/70 bg-white p-5 shadow-card sm:p-6"
                  >
                    <div className="flex flex-col items-center">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-900 text-brand-400">
                        <Icon className="h-5 w-5" />
                      </span>
                      {index < steps.length - 1 ? (
                        <span className="mt-2 hidden h-8 w-px bg-gradient-to-b from-ink-200 to-transparent sm:block" />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-extrabold tracking-[0.16em] text-brand-600">{step.number}</span>
                        <span className="h-px flex-1 bg-ink-100" />
                      </div>
                      <h3 className="mt-1.5 text-[16px] font-bold tracking-tight text-ink-900">{step.title}</h3>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-500">{step.description}</p>
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center gap-3 rounded-2xl border border-brand-200/70 bg-brand-50/70 px-5 py-4">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-brand-600 shadow-sm">
                  <MessageCircle className="h-4 w-4" />
                </span>
                <p className="text-[12px] font-semibold text-brand-900">
                  Butuh bantuan integrasi? Dokumentasi API lengkap sudah tersedia di dashboard.
                </p>
                <Link to="/login" className="ml-auto hidden shrink-0 text-[11px] font-bold text-brand-700 hover:text-brand-800 sm:block">
                  Lihat docs
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ApiSection />

      <section id="harga" className="scroll-mt-24 px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-600">Harga transparan</span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.035em] text-ink-950 sm:text-[40px]">
              Mulai gratis, upgrade saat tumbuh
            </h2>
            <p className="mt-3 text-[13.5px] leading-relaxed text-ink-500">
              Semua paket termasuk dashboard, API, webhook, dan auto-reply. Tanpa biaya setup tersembunyi.
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-7xl gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={cn(
                  'relative flex flex-col rounded-2xl border p-6 transition',
                  plan.highlight
                    ? 'border-ink-900 bg-ink-950 text-white shadow-float lg:-mt-3 lg:mb-3'
                    : 'border-ink-200/70 bg-white text-ink-900 shadow-card',
                )}
              >
                {plan.highlight ? (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-500 px-3 py-1 text-[9px] font-extrabold uppercase tracking-[0.12em] text-white shadow-sm">
                    Paling populer
                  </span>
                ) : null}
                <p className={cn('text-[13px] font-bold', plan.highlight ? 'text-brand-300' : 'text-brand-700')}>
                  {plan.name}
                </p>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-[34px] font-extrabold tracking-[-0.03em]">{plan.price}</span>
                  <span className={cn('text-[11px]', plan.highlight ? 'text-ink-400' : 'text-ink-500')}>
                    {plan.suffix}
                  </span>
                </div>
                <p className={cn('mt-1.5 text-[12px] leading-relaxed', plan.highlight ? 'text-ink-400' : 'text-ink-500')}>
                  {plan.description}
                </p>

                <ul className="mt-5 flex-1 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[12px]">
                      <span
                        className={cn(
                          'mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full',
                          plan.highlight ? 'bg-brand-500/15 text-brand-400' : 'bg-brand-50 text-brand-600',
                        )}
                      >
                        <Check className="h-2.5 w-2.5" />
                      </span>
                      <span className={plan.highlight ? 'text-ink-300' : 'text-ink-600'}>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  to="/register"
                  className={cn(
                    'mt-6 inline-flex h-11 w-full items-center justify-center rounded-xl text-[13px] font-bold transition',
                    plan.highlight
                      ? 'bg-brand-500 text-white hover:bg-brand-400'
                      : 'border border-ink-200 bg-white text-ink-800 hover:bg-ink-50',
                  )}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>

          <p className="mt-5 text-center text-[10.5px] text-ink-400">
            Harga belum termasuk PPN. Demo platform dapat di-hosting sendiri dengan kuota yang Anda atur.
          </p>
        </div>
      </section>

      <section className="border-y border-ink-200/60 bg-ink-50/60 px-5 py-20 sm:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-600">FAQ</span>
            <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.035em] text-ink-950">
              Pertanyaan yang sering diajukan
            </h2>
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-ink-500">
              Belum menemukan jawaban? Tim kami siap membantu integrasi dan operasional WhatsApp bisnis Anda.
            </p>
            <a
              href="mailto:hello@tristan.id"
              className="mt-5 inline-flex items-center gap-2 text-[12.5px] font-bold text-brand-700 hover:text-brand-800"
            >
              <Mail className="h-4 w-4" /> hello@tristan.id
            </a>
          </div>

          <div className="space-y-2.5">
            {faqs.map((faq) => (
              <details key={faq.q} className="group rounded-xl border border-ink-200/70 bg-white p-5 shadow-card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13.5px] font-bold text-ink-800 [&::-webkit-details-marker]:hidden">
                  {faq.q}
                  <Plus className="h-4 w-4 shrink-0 text-ink-400 transition group-open:rotate-45" />
                </summary>
                <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-500">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 py-20 sm:px-8">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-600 to-emerald-500 px-6 py-14 text-center shadow-glow sm:px-12">
          <div className="pointer-events-none absolute inset-0 bg-noise opacity-[0.08]" />
          <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-emerald-900/20 blur-3xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white">
              <Sparkles className="h-3 w-3" /> Gratis untuk 500 pesan pertama
            </span>
            <h2 className="mx-auto mt-5 max-w-2xl text-balance text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-[40px]">
              Siap mengotomatiskan WhatsApp bisnis Anda?
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-[13.5px] leading-relaxed text-brand-50/90">
              Bergabung dengan ribuan bisnis yang mengirim pesan lebih cepat, lebih rapi, dan lebih personal dengan Tristan.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-2.5 sm:flex-row">
              <Link
                to="/register"
                className="theme-keep-light inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-6 text-[14px] font-bold text-brand-700 shadow-sm transition hover:bg-brand-50"
              >
                Mulai gratis <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 text-[14px] font-semibold text-white transition hover:bg-white/15"
              >
                Masuk ke dashboard
              </Link>
            </div>
            <p className="mt-4 text-[10.5px] text-brand-100/80">Tanpa kartu kredit · Batal kapan saja</p>
          </div>
        </div>
      </section>

      <footer className="border-t border-ink-200/70 bg-white px-5 pb-8 pt-12 sm:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <Logo subtitle />
              <p className="mt-3 max-w-xs text-[12px] leading-relaxed text-ink-500">
                Platform WhatsApp gateway untuk mengirim pesan, siaran, dan balasan otomatis dari satu dashboard.
                Dibangun dengan Baileys dan teknologi open source.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <a
                  href="https://github.com"
                  target="_blank"
                  rel="noreferrer"
                  className="grid h-8 w-8 place-items-center rounded-lg border border-ink-200 text-ink-500 transition hover:bg-ink-50 hover:text-ink-800"
                  aria-label="Situs web"
                >
                  <Globe className="h-4 w-4" />
                </a>
                <a
                  href="mailto:hello@tristan.id"
                  className="grid h-8 w-8 place-items-center rounded-lg border border-ink-200 text-ink-500 transition hover:bg-ink-50 hover:text-ink-800"
                  aria-label="Email"
                >
                  <Mail className="h-4 w-4" />
                </a>
              </div>
            </div>

            {[
              {
                title: 'Produk',
                links: [
                  ['Fitur', '#fitur'],
                  ['Harga', '#harga'],
                  ['API', '#api'],
                  ['Cara kerja', '#cara-kerja'],
                ],
              },
              {
                title: 'Sumber daya',
                links: [
                  ['Dokumentasi API', '/login'],
                  ['Status layanan', '#api'],
                  ['FAQ', '#'],
                ],
              },
              {
                title: 'Perusahaan',
                links: [
                  ['Masuk', '/login'],
                  ['Daftar', '/register'],
                  ['Kebijakan privasi', '/kebijakan-privasi', true],
                  ['Syarat layanan', '/ketentuan-layanan', true],
                ],
              },
            ].map((column) => (
              <div key={column.title}>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">{column.title}</p>
                <ul className="mt-3 space-y-2">
                  {column.links.map(([label, href, plain]) => (
                    <li key={label}>
                      {href.startsWith('/') && !plain ? (
                        <Link to={href} className="text-[12px] text-ink-500 transition hover:text-ink-900">
                          {label}
                        </Link>
                      ) : (
                        <a href={href} className="text-[12px] text-ink-500 transition hover:text-ink-900">
                          {label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-col gap-3 border-t border-ink-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[10.5px] text-ink-400">
              © {new Date().getFullYear()} Tristan Whatsapp Gateway. Seluruh hak cipta dilindungi.
            </p>
            <p className="flex items-center gap-1.5 text-[10.5px] text-ink-400">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
              Semua sistem beroperasi normal
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}