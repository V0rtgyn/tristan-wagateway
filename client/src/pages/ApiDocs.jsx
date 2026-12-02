import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Braces,
  Check,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  LockKeyhole,
  Radio,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Webhook,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatPhone } from '../lib/format.js';
import {
  Badge,
  Button,
  Callout,
  Card,
  CodeBlock,
  CopyButton,
  PageHeader,
  Select,
  Skeleton,
  buttonClass,
} from '../components/ui.jsx';

const navItems = [
  { id: 'mulai', label: 'Mulai cepat', icon: BookOpen },
  { id: 'autentikasi', label: 'Autentikasi', icon: KeyRound },
  { id: 'kirim', label: 'Kirim pesan', icon: Send },
  { id: 'perangkat', label: 'Cek perangkat', icon: Smartphone },
  { id: 'parameter', label: 'Parameter', icon: Layers },
  { id: 'webhook', label: 'Webhook', icon: Webhook },
  { id: 'error', label: 'Error & batas', icon: ShieldCheck },
];

const endpointRows = [
  ['POST', '/send', 'Kirim pesan (utama)'],
  ['POST', '/api/v1/send', 'Alias endpoint kirim pesan'],
  ['GET', '/api/v1/device', 'Status perangkat & koneksi'],
];

const parameterRows = [
  ['target', 'string', 'Ya', 'Nomor tujuan atau ID grup. Pisahkan dengan koma untuk banyak nomor.'],
  ['message', 'string', 'Ya (teks)', 'Isi pesan teks yang akan dikirim.'],
  ['type', 'string', 'Tidak', 'text (default), image, video, audio, atau document.'],
  ['url', 'string', 'Ya (media)', 'URL http(s) media yang dapat diakses server.'],
  ['file', 'string', 'Tidak', 'Alias dari url untuk kompatibilitas.'],
  ['schedule', 'string', 'Tidak', 'Jadwal ISO 8601, mis. 2026-12-31T10:00:00+07:00.'],
  ['delay', 'number', 'Tidak', 'Jeda antar penerima dalam detik (0–3600, default 3 untuk banyak nomor).'],
  ['countryCode', 'string', 'Tidak', 'Kode negara untuk nomor lokal. Default 62 (Indonesia).'],
  ['recipients', 'array', 'Tidak', 'Alternatif target: [{ "phone": "628...", "name": "Budi" }].'],
];

const webhookEvents = [
  ['message.sent', 'Pesan berhasil dikirim ke WhatsApp.'],
  ['message.failed', 'Pengiriman gagal, berisi alasan error.'],
  ['message.incoming', 'Pesan masuk dari pelanggan.'],
  ['device.connected', 'Perangkat berhasil terhubung.'],
  ['device.disconnected', 'Koneksi perangkat terputus.'],
  ['device.logged_out', 'Sesi perangkat keluar dari WhatsApp.'],
  ['device.error', 'Terjadi kesalahan pada koneksi perangkat.'],
];

const errorRows = [
  ['200 / 201', 'Pesan masuk antrean pengiriman.'],
  ['400', 'Parameter tidak valid, nomor salah, atau perangkat belum terhubung.'],
  ['401', 'Token perangkat tidak dikirim atau tidak valid.'],
  ['404', 'Endpoint tidak ditemukan.'],
  ['429', 'Melewati batas 120 permintaan per menit.'],
  ['500', 'Kesalahan internal server.'],
];

function Section({ id, icon: Icon, title, description, children }) {
  return (
    <section id={id} className="scroll-mt-24">
      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink-50 text-ink-500 ring-1 ring-ink-100">
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-ink-900">{title}</h2>
              {description ? <p className="mt-0.5 text-[11.5px] text-ink-400">{description}</p> : null}
            </div>
          </div>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </Card>
    </section>
  );
}

function MethodBadge({ method }) {
  return (
    <span
      className={cn(
        'inline-flex w-14 justify-center rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-bold',
        method === 'GET' ? 'bg-sky-50 text-sky-700' : 'bg-brand-50 text-brand-700',
      )}
    >
      {method}
    </span>
  );
}

export default function ApiDocs() {
  const [deviceId, setDeviceId] = useState('');
  const [tab, setTab] = useState('cURL');

  const { data: devicesData, isLoading } = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const devices = devicesData?.items || [];

  useEffect(() => {
    if (!deviceId && devices.length) setDeviceId(devices[0].id);
  }, [devices, deviceId]);

  const selectedDevice = devices.find((device) => device.id === deviceId) || null;
  const token = selectedDevice?.token || 'TOKEN_PERANGKAT';
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://gateway.tristan.id';

  const examples = useMemo(() => {
    const payload = `{
  "target": "628123456789",
  "message": "Halo Kak! Pesanan #TRX-88213 sudah dikirim hari ini."
}`;
    return {
      cURL: `curl -X POST "${baseUrl}/send" \\\n  -H "Authorization: ${token}" \\\n  -H "Content-Type: application/json" \\\n  -d '${payload.replace(/\n/g, '\n  ')}'`,
      JavaScript: `const response = await fetch('${baseUrl}/send', {
  method: 'POST',
  headers: {
    'Authorization': '${token}',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    target: '628123456789',
    message: 'Halo Kak! Pesanan #TRX-88213 sudah dikirim hari ini.',
  }),
});

const data = await response.json();
console.log(data.status); // true`,
      PHP: `<?php
$payload = json_encode([
  'target' => '628123456789',
  'message' => 'Halo Kak! Pesanan #TRX-88213 sudah dikirim hari ini.',
]);

$ch = curl_init('${baseUrl}/send');
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_HTTPHEADER, [
  'Authorization: ${token}',
  'Content-Type: application/json',
]);
curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
$response = curl_exec($ch);`,
    };
  }, [baseUrl, token]);

  const deviceExample = `curl "${baseUrl}/api/v1/device" \\
  -H "Authorization: ${token}"`;

  const successResponse = `{
  "status": true,
  "message": "Pesan berhasil masuk antrean pengiriman.",
  "count": 1,
  "schedule": "2026-12-02T13:30:00.000Z",
  "data": [
    { "id": "msg_8f3a...", "target": "628123456789@s.whatsapp.net" }
  ]
}`;

  const errorResponse = `{
  "status": false,
  "reason": "Perangkat belum terhubung ke WhatsApp."
}`;

  const webhookPayload = `{
  "event": "message.sent",
  "device": {
    "id": "dev_...",
    "name": "CS Utama",
    "phone": "6281234567890",
    "status": "connected"
  },
  "data": {
    "id": "msg_...",
    "direction": "out",
    "type": "text",
    "target": "628123456789@s.whatsapp.net",
    "message": "Halo Kak!",
    "status": "sent",
    "sent_at": "2026-12-02T06:30:00.000Z"
  },
  "timestamp": "2026-12-02T06:30:01.000Z"
}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dokumentasi API"
        description="Integrasikan pengiriman WhatsApp ke aplikasi Anda dengan satu HTTP request. API kompatibel dengan pola Fonnte."
        actions={
          <Button variant="outline" leftIcon={ExternalLink} onClick={() => window.open('/api/health', '_blank')}>
            Cek status API
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-4">
            <Card className="p-4">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-400">Token perangkat</p>
              {isLoading ? (
                <Skeleton className="mt-2 h-9 rounded-lg" />
              ) : devices.length ? (
                <>
                  <Select
                    value={deviceId}
                    onChange={(event) => setDeviceId(event.target.value)}
                    className="mt-2"
                  >
                    {devices.map((device) => (
                      <option key={device.id} value={device.id}>
                        {device.name}
                      </option>
                    ))}
                  </Select>
                  <div className="mt-2">
                    <CopyButton value={token} showValue />
                  </div>
                  {selectedDevice ? (
                    <p className="mt-2 flex items-center gap-1.5 text-[10px] text-ink-400">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          selectedDevice.status === 'connected' ? 'bg-brand-500' : 'bg-amber-500',
                        )}
                      />
                      {selectedDevice.status === 'connected'
                        ? 'Terhubung'
                        : 'Belum terhubung — jadwalkan atau hubungkan dulu'}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
                  Belum ada perangkat.{' '}
                  <Link to="/app/devices" className="font-bold text-brand-700">
                    Tambahkan dulu
                  </Link>
                  .
                </p>
              )}
            </Card>

            <nav className="space-y-0.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-900"
                  >
                    <Icon className="h-3.5 w-3.5 text-ink-400" />
                    {item.label}
                  </a>
                );
              })}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 space-y-6">
          <div className="relative overflow-hidden rounded-2xl bg-ink-950 p-6 text-white shadow-float sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-500/20 blur-[80px]" />
            <div className="pointer-events-none absolute inset-0 bg-grid-dark opacity-30" />
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-400/20 bg-brand-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-300">
                <Braces className="h-3 w-3" /> REST API v1
              </span>
              <h2 className="mt-4 max-w-lg text-2xl font-extrabold leading-tight tracking-[-0.03em] sm:text-3xl">
                Kirim pesan WhatsApp lewat <span className="text-gradient-brand">satu endpoint.</span>
              </h2>
              <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-ink-400">
                Autentikasi memakai token perangkat. Kirim JSON, terima respons dalam milidetik — cocok untuk notifikasi
                transaksi, OTP, pengingat, dan promosi.
              </p>

              <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
                <div className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5">
                  <Globe className="h-4 w-4 shrink-0 text-brand-400" />
                  <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink-200">{baseUrl}</code>
                  <CopyButton value={baseUrl} tone="dark" />
                </div>
                <Link
                  to="/app/devices"
                  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 text-[12.5px] font-bold text-white transition hover:bg-brand-400"
                >
                  <Smartphone className="h-4 w-4" /> Kelola token
                </Link>
              </div>
            </div>
          </div>

          <Section
            id="mulai"
            icon={Terminal}
            title="Mulai cepat"
            description="Tiga langkah untuk mengirim pesan pertama lewat API."
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ['01', 'Salin token perangkat', 'Buka menu Perangkat lalu salin token API dari kartu perangkat.'],
                ['02', 'Siapkan request', 'Gunakan endpoint POST /send dengan header Authorization.'],
                ['03', 'Kirim & pantau', 'Pesan masuk antrean. Status diperbarui otomatis dan bisa dipantau di Kotak Pesan.'],
              ].map(([number, title, description]) => (
                <div key={number} className="rounded-xl border border-ink-100 bg-ink-25/60 p-4">
                  <span className="text-[10px] font-extrabold tracking-[0.14em] text-brand-600">{number}</span>
                  <p className="mt-1.5 text-[12px] font-bold text-ink-800">{title}</p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-ink-500">{description}</p>
                </div>
              ))}
            </div>

            {!devices.length && !isLoading ? (
              <Callout tone="amber" className="mt-4" title="Belum ada perangkat">
                Tambahkan dan hubungkan perangkat WhatsApp terlebih dahulu agar API dapat mengirim pesan.{' '}
                <Link to="/app/devices" className="font-bold underline underline-offset-2">
                  Tambah perangkat
                </Link>
              </Callout>
            ) : null}
          </Section>

          <Section
            id="autentikasi"
            icon={LockKeyhole}
            title="Autentikasi"
            description="Setiap request wajib menyertakan token perangkat pada header Authorization."
          >
            <div className="space-y-3">
              <CodeBlock
                label="http"
                code={`Authorization: ${selectedDevice?.token || 'TOKEN_PERANGKAT'}\nContent-Type: application/json`}
              />
              <ul className="space-y-2 text-[12px] leading-relaxed text-ink-500">
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  Token mewakili satu perangkat. Setiap perangkat memiliki token, status, dan webhook sendiri.
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  Jangan bagikan token. Jika bocor, putar token dari halaman Perangkat — token lama langsung tidak
                  berlaku.
                </li>
                <li className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                  Prefiks <code className="rounded bg-ink-100 px-1 font-mono text-[10.5px]">Bearer</code> juga
                  diterima untuk kemudahan integrasi.
                </li>
              </ul>
            </div>
          </Section>

          <Section
            id="kirim"
            icon={Send}
            title="Kirim pesan"
            description="Endpoint utama untuk mengirim pesan teks atau media."
          >
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-100 bg-ink-25 px-3.5 py-2.5">
              <MethodBadge method="POST" />
              <code className="font-mono text-[12px] font-bold text-ink-800">/send</code>
              <Badge className="bg-brand-50 text-brand-700 ring-brand-600/15">utama</Badge>
              <span className="ml-auto hidden text-[10px] text-ink-400 sm:block">juga tersedia di /api/v1/send</span>
            </div>

            <div className="mt-3 flex items-center gap-1 rounded-t-xl border border-b-0 border-ink-200 bg-ink-25 px-2 py-1.5">
              {Object.keys(examples).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTab(item)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-[11px] font-semibold transition',
                    tab === item ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800',
                  )}
                >
                  {item}
                </button>
              ))}
              <span className="ml-auto hidden items-center gap-1 pr-1 text-[9px] font-semibold text-ink-400 sm:flex">
                <Radio className="h-2.5 w-2.5 text-brand-500" /> siap tempel
              </span>
            </div>
            <CodeBlock
              code={examples[tab]}
              label={tab === 'cURL' ? 'bash' : tab === 'PHP' ? 'php' : 'javascript'}
              className="rounded-t-none border-t-0"
            />

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <Check className="h-3 w-3 text-brand-500" /> Respons sukses
                </p>
                <CodeBlock code={successResponse} label="json" />
              </div>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <Copy className="h-3 w-3 text-rose-500" /> Respons gagal
                </p>
                <CodeBlock code={errorResponse} label="json" />
              </div>
            </div>
          </Section>

          <Section
            id="perangkat"
            icon={Smartphone}
            title="Cek perangkat"
            description="Pastikan perangkat terhubung sebelum mengirim pesan penting."
          >
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-100 bg-ink-25 px-3.5 py-2.5">
              <MethodBadge method="GET" />
              <code className="font-mono text-[12px] font-bold text-ink-800">/api/v1/device</code>
            </div>
            <div className="mt-3">
              <CodeBlock code={deviceExample} label="bash" />
            </div>
            <div className="mt-3">
              <CodeBlock
                label="json"
                code={`{
  "status": true,
  "data": {
    "id": "${selectedDevice?.id || 'dev_...'}",
    "name": "${selectedDevice?.name || 'CS Utama'}",
    "phone": "${selectedDevice?.phone || '6281234567890'}",
    "connected": ${selectedDevice?.status === 'connected' ? 'true' : 'false'},
    "status": "${selectedDevice?.status || 'disconnected'}"
  }
}`}
              />
            </div>
            {selectedDevice?.phone ? (
              <p className="mt-2 text-[10.5px] text-ink-400">
                Perangkat terpilih: <strong className="text-ink-600">{selectedDevice.name}</strong> ·{' '}
                {formatPhone(selectedDevice.phone)}
              </p>
            ) : null}
          </Section>

          <Section
            id="parameter"
            icon={Layers}
            title="Parameter request"
            description="Semua parameter dikirim sebagai JSON pada body request."
          >
            <div className="overflow-x-auto rounded-xl border border-ink-100">
              <table className="w-full min-w-[680px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-25/60 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
                    <th className="px-4 py-2.5">Parameter</th>
                    <th className="px-4 py-2.5">Tipe</th>
                    <th className="px-4 py-2.5">Wajib</th>
                    <th className="px-4 py-2.5">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {parameterRows.map(([name, type, required, description]) => (
                    <tr key={name} className="align-top">
                      <td className="px-4 py-2.5">
                        <code className="font-mono text-[11px] font-bold text-ink-800">{name}</code>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[10.5px] text-ink-400">{type}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[9px] font-bold',
                            required.startsWith('Ya')
                              ? 'bg-brand-50 text-brand-700'
                              : 'bg-ink-100 text-ink-500',
                          )}
                        >
                          {required}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] leading-relaxed text-ink-500">{description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Callout tone="slate" className="mt-4">
              Untuk mengirim ke grup, gunakan ID grup yang diakhiri{' '}
              <code className="rounded bg-white px-1 font-mono text-[10.5px]">@g.us</code>. Untuk banyak penerima
              sekaligus, kirim <code className="rounded bg-white px-1 font-mono text-[10.5px]">target</code> dipisah
              koma atau gunakan array <code className="rounded bg-white px-1 font-mono text-[10.5px]">recipients</code>.
            </Callout>
          </Section>

          <Section
            id="webhook"
            icon={Webhook}
            title="Webhook"
            description="Terima notifikasi realtime untuk setiap perubahan status pesan dan perangkat."
          >
            <p className="text-[12px] leading-relaxed text-ink-500">
              Atur URL webhook pada pengaturan perangkat. Kami mengirim POST JSON dengan tanda tangan HMAC-SHA256 pada
              header <code className="rounded bg-ink-100 px-1 font-mono text-[10.5px]">X-Tristan-Signature</code>.
            </p>

            <div className="mt-3 grid gap-3">
              <CodeBlock
                label="http headers"
                code={`POST https://domainanda.com/webhook/whatsapp
Content-Type: application/json
X-Tristan-Event: message.sent
X-Tristan-Signature: <hmac-sha256-dari-body>`}
              />
              <CodeBlock code={webhookPayload} label="json" />
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-ink-100">
              <table className="w-full min-w-[460px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-25/60 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
                    <th className="px-4 py-2.5">Event</th>
                    <th className="px-4 py-2.5">Kapan dikirim</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {webhookEvents.map(([event, description]) => (
                    <tr key={event}>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <code className="font-mono text-[10.5px] font-semibold text-ink-700">{event}</code>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-ink-500">{description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                Verifikasi signature (Node.js)
              </p>
              <CodeBlock
                label="javascript"
                code={`import crypto from 'node:crypto';

const signature = crypto
  .createHmac('sha256', process.env.TRISTAN_WEBHOOK_SECRET)
  .update(rawBody)
  .digest('hex');

const valid = signature === req.headers['x-tristan-signature'];`}
              />
            </div>
          </Section>

          <Section
            id="error"
            icon={ShieldCheck}
            title="Error & batas permintaan"
            description="API publik dibatasi 120 permintaan per menit per alamat IP."
          >
            <div className="overflow-x-auto rounded-xl border border-ink-100">
              <table className="w-full min-w-[480px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-25/60 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
                    <th className="w-24 px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Arti</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {errorRows.map(([status, description]) => (
                    <tr key={status}>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 font-mono text-[10px] font-bold',
                            status.startsWith('2')
                              ? 'bg-brand-50 text-brand-700'
                              : status.startsWith('4')
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-rose-50 text-rose-700',
                          )}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-ink-500">{description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">
              Pada endpoint publik, setiap error mengembalikan bentuk{' '}
              <code className="rounded bg-ink-100 px-1 font-mono text-[10px]">{'{ "status": false, "reason": "..." }'}</code>.
              Periksa field reason untuk mengetahui penyebabnya.
            </p>
          </Section>

          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-brand-200/70 bg-gradient-to-r from-brand-50 via-white to-white p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-[14px] font-bold text-ink-900">Butuh bantuan integrasi?</p>
              <p className="mt-1 max-w-lg text-[11.5px] leading-relaxed text-ink-500">
                Pelajari contoh lengkap atau hubungi tim kami. Anda juga bisa menguji pengiriman langsung dari dashboard
                sebelum menghubungkan API ke aplikasi produksi.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Link to="/app/send" className={buttonClass({ variant: 'outline', size: 'sm' })}>
                Uji kirim pesan
              </Link>
              <a
                href="mailto:hello@tristan.id"
                className={buttonClass({ variant: 'brand', size: 'sm' })}
              >
                Hubungi kami <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}