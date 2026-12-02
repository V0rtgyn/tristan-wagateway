import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Webhook,
  WifiOff,
} from 'lucide-react';
import { api } from '../lib/api.js';
import {
  cn,
  connectionMeta,
  formatNumber,
  formatPhone,
  relativeTime,
} from '../lib/format.js';
import {
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Toggle,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

function formatPairingCode(code) {
  if (!code) return '';
  return code.match(/.{1,4}/g)?.join('-') || code;
}

function ConnectModal({ open, device, onClose, onConnected }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('qr');
  const [phone, setPhone] = useState('');
  const [pairingLoading, setPairingLoading] = useState(false);
  const notifiedRef = useRef(false);

  useEffect(() => {
    if (!open || !device) return undefined;
    let active = true;
    setData(null);
    setError('');
    setMode('qr');
    setPhone('');
    notifiedRef.current = false;

    const tick = async () => {
      try {
        const state = await api.deviceQr(device.id);
        if (active) setData((current) => ({ ...current, ...state }));
      } catch {
        // diamkan, percobaan berikutnya akan mencoba lagi
      }
    };

    api
      .connectDevice(device.id)
      .then((state) => {
        if (!active) return;
        setData(state);
        tick();
      })
      .catch((err) => {
        if (active) setError(err.message);
      });

    const interval = setInterval(tick, 2200);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [open, device?.id]);

  useEffect(() => {
    if (open && data?.status === 'connected' && !notifiedRef.current) {
      notifiedRef.current = true;
      onConnected?.(device?.name);
    }
  }, [open, data?.status, device?.name, onConnected]);

  const requestPairing = async (event) => {
    event.preventDefault();
    setPairingLoading(true);
    setError('');
    try {
      const state = await api.connectDevice(device.id, phone);
      setData((current) => ({ ...current, ...state }));
      setMode('pairing');
    } catch (err) {
      setError(err.message);
    } finally {
      setPairingLoading(false);
    }
  };

  const connected = data?.status === 'connected';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={connected ? 'Perangkat terhubung' : `Hubungkan ${device?.name || 'perangkat'}`}
      description={
        connected
          ? 'WhatsApp berhasil terhubung. Anda sudah bisa mengirim pesan.'
          : 'Pindai QR di bawah dengan WhatsApp Anda, atau gunakan kode pairing.'
      }
      size="md"
      footer={
        <Button variant="outline" onClick={onClose}>
          {connected ? 'Selesai' : 'Tutup'}
        </Button>
      }
    >
      {connected ? (
        <div className="flex flex-col items-center py-6 text-center">
          <span className="relative grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-brand-600 animate-pulse-ring">
            <CheckCircle2 className="h-10 w-10" />
          </span>
          <h3 className="mt-5 text-lg font-extrabold tracking-tight text-ink-900">Siap digunakan</h3>
          <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-ink-500">
            {device?.name} sudah terhubung ke WhatsApp{' '}
            {data?.phone ? `(${formatPhone(data.phone)})` : ''}.
          </p>
          <div className="mt-5 flex items-center gap-2 text-[11px] font-semibold text-brand-700">
            <ShieldCheck className="h-4 w-4" /> Sesi disimpan dan dipulihkan otomatis
          </div>
        </div>
      ) : (
        <div>
          {error ? (
            <Callout tone="rose" className="mb-4">
              {error}
            </Callout>
          ) : null}

          <div className="mb-5 flex rounded-xl border border-ink-200 bg-ink-50 p-1">
            <button
              type="button"
              onClick={() => setMode('qr')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-semibold transition',
                mode === 'qr' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700',
              )}
            >
              <QrCode className="h-3.5 w-3.5" /> Scan QR
            </button>
            <button
              type="button"
              onClick={() => setMode('pairing')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-semibold transition',
                mode === 'pairing' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700',
              )}
            >
              <KeyRound className="h-3.5 w-3.5" /> Kode pairing
            </button>
          </div>

          {mode === 'qr' ? (
            <div className="grid items-center gap-6 sm:grid-cols-[210px_1fr]">
              <div className="theme-keep-light mx-auto flex h-[210px] w-[210px] items-center justify-center rounded-2xl border border-ink-200 bg-white p-2 shadow-sm">
                {data?.qr ? (
                  <img src={data.qr} alt="QR code WhatsApp" className="h-full w-full rounded-xl" />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-ink-400">
                    <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
                    <span className="text-[11px]">Menyiapkan QR...</span>
                  </div>
                )}
              </div>
              <div>
                <p className="text-[12.5px] font-bold text-ink-800">Cara menghubungkan</p>
                <ol className="mt-2.5 space-y-2.5 text-[11.5px] leading-relaxed text-ink-500">
                  <li className="flex gap-2">
                    <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-ink-100 text-[9px] font-bold text-ink-600">1</span>
                    Buka WhatsApp di ponsel Anda.
                  </li>
                  <li className="flex gap-2">
                    <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-ink-100 text-[9px] font-bold text-ink-600">2</span>
                    Ketuk <strong className="text-ink-700">Perangkat tertaut</strong> → <strong className="text-ink-700">Tautkan perangkat</strong>.
                  </li>
                  <li className="flex gap-2">
                    <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-ink-100 text-[9px] font-bold text-ink-600">3</span>
                    Arahkan kamera ke QR di samping.
                  </li>
                </ol>
                <p className="mt-3 rounded-lg bg-ink-25 px-2.5 py-2 text-[10.5px] leading-relaxed text-ink-400">
                  QR diperbarui otomatis. Jangan tutup halaman ini sampai proses selesai.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid items-center gap-6 sm:grid-cols-[1fr_210px]">
              <div>
                {data?.pairingCode ? (
                  <>
                    <p className="text-[12px] font-semibold text-ink-500">Masukkan kode ini di WhatsApp:</p>
                    <div className="mt-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-4 text-center">
                      <p className="font-mono text-[26px] font-extrabold tracking-[0.08em] text-brand-800">
                        {formatPairingCode(data.pairingCode)}
                      </p>
                      <div className="mt-1 flex justify-center">
                        <CopyButton value={data.pairingCode} label="Salin kode" />
                      </div>
                    </div>
                    <ol className="mt-3 space-y-1.5 text-[11px] leading-relaxed text-ink-500">
                      <li>1. Buka WhatsApp → Perangkat tertaut.</li>
                      <li>2. Ketuk Tautkan dengan nomor telepon.</li>
                      <li>3. Masukkan kode di atas. Kode berlaku beberapa menit.</li>
                    </ol>
                  </>
                ) : (
                  <form onSubmit={requestPairing} className="space-y-3">
                    <Field label="Nomor WhatsApp" hint="contoh: 6281234567890">
                      <Input
                        type="tel"
                        required
                        value={phone}
                        onChange={(event) => setPhone(event.target.value)}
                        placeholder="628xxxxxxxxxx"
                      />
                    </Field>
                    <Button type="submit" variant="brand" className="w-full" loading={pairingLoading}>
                      Minta kode pairing
                    </Button>
                    <p className="text-[10.5px] leading-relaxed text-ink-400">
                      Gunakan nomor yang belum terhubung ke WhatsApp Web lain. Setelah kode diminta, buka WhatsApp →
                      Perangkat tertaut → Tautkan dengan nomor telepon.
                    </p>
                  </form>
                )}
              </div>
              <div className="hidden flex-col items-center gap-2 rounded-2xl border border-ink-100 bg-ink-25 p-5 text-center sm:flex">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-white text-brand-600 shadow-sm ring-1 ring-ink-100">
                  <Smartphone className="h-5 w-5" />
                </span>
                <p className="text-[11px] font-bold text-ink-700">Tidak perlu scan</p>
                <p className="text-[10px] leading-relaxed text-ink-400">
                  Kode pairing berguna jika kamera ponsel tidak bisa memindai QR.
                </p>
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center justify-center gap-2 border-t border-ink-100 pt-3 text-[10px] text-ink-400">
            <span className="flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-1.5 w-1.5 animate-ping rounded-full bg-amber-400 opacity-60" />
              <span className="relative h-1.5 w-1.5 rounded-full bg-amber-500" />
            </span>
            Menunggu koneksi dari WhatsApp...
          </div>
        </div>
      )}
    </Modal>
  );
}

function DeviceSettingsModal({ open, device, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEnabled, setWebhookEnabled] = useState(true);
  const [token, setToken] = useState('');
  const [secret, setSecret] = useState('');
  const [resetSecret, setResetSecret] = useState(false);
  const [rotateArmed, setRotateArmed] = useState(false);

  useEffect(() => {
    if (!open || !device) return;
    setName(device.name || '');
    setWebhookUrl(device.webhook_url || '');
    setWebhookEnabled(Boolean(device.webhook_url));
    setToken(device.token || '');
    setSecret(device.webhook_secret || '');
    setResetSecret(false);
    setRotateArmed(false);
  }, [open, device?.id, device?.token, device?.webhook_secret]);

  const save = useMutation({
    mutationFn: () =>
      api.updateDevice(device.id, {
        name,
        webhook_url: webhookEnabled ? webhookUrl.trim() : '',
        ...(resetSecret ? { reset_webhook_secret: true } : {}),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      setSecret(result.device.webhook_secret || '');
      setResetSecret(false);
      toast.success('Pengaturan perangkat disimpan.');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const rotate = useMutation({
    mutationFn: () => api.rotateDeviceToken(device.id),
    onSuccess: (result) => {
      setToken(result.token);
      setRotateArmed(false);
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      toast.success('Token API baru dibuat. Token lama tidak berlaku.');
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pengaturan perangkat"
      description={device?.phone ? formatPhone(device.phone) : 'Belum terhubung ke WhatsApp'}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button variant="brand" onClick={() => save.mutate()} loading={save.isPending}>
            Simpan perubahan
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Nama perangkat" hint="Hanya terlihat oleh Anda">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="CS Utama" />
        </Field>

        <div className="rounded-xl border border-ink-200 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Webhook className="h-4 w-4 text-ink-400" />
                <p className="text-[13px] font-bold text-ink-800">Webhook</p>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
                Kami mengirim POST JSON untuk setiap pesan terkirim, gagal, dan pesan masuk.
              </p>
            </div>
            <Toggle checked={webhookEnabled} onChange={setWebhookEnabled} label="Aktifkan webhook" />
          </div>
          {webhookEnabled ? (
            <div className="mt-3 space-y-3">
              <Input
                type="url"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                placeholder="https://domainanda.com/webhook/whatsapp"
              />
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">Webhook secret</p>
                <CopyButton value={secret} showValue />
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-ink-500">
                  <input
                    type="checkbox"
                    checked={resetSecret}
                    onChange={(event) => setResetSecret(event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                  />
                  Buat ulang secret saat menyimpan
                </label>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-ink-200 p-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-ink-400" />
            <p className="text-[13px] font-bold text-ink-800">Token API</p>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-400">
            Gunakan sebagai header <code className="rounded bg-ink-100 px-1 font-mono text-[10px]">Authorization</code>{' '}
            saat mengirim pesan lewat API.
          </p>
          <div className="mt-3">
            <CopyButton value={token} showValue />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant={rotateArmed ? 'danger' : 'outline'}
              size="sm"
              leftIcon={KeyRound}
              onClick={() => {
                if (!rotateArmed) {
                  setRotateArmed(true);
                  return;
                }
                rotate.mutate();
              }}
              loading={rotate.isPending}
            >
              {rotateArmed ? 'Ya, buat token baru' : 'Putar token'}
            </Button>
            {rotateArmed ? (
              <button
                type="button"
                onClick={() => setRotateArmed(false)}
                className="text-[11px] font-semibold text-ink-500 hover:text-ink-800"
              >
                Batal
              </button>
            ) : null}
            <span className="text-[10px] text-ink-400">Token lama langsung tidak berlaku.</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function DeviceCard({ device, onConnect, onSettings, onDelete, onLogout, loggingOut }) {
  const meta = connectionMeta(device.status);
  return (
    <Card className="flex flex-col overflow-hidden transition hover:border-ink-300/80 hover:shadow-md hover:shadow-ink-900/[0.03]">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-500 ring-1 ring-ink-100">
              <Smartphone className="h-5 w-5" />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white',
                  device.status === 'connected'
                    ? 'bg-brand-500'
                    : device.status === 'connecting'
                      ? 'bg-amber-500'
                      : 'bg-ink-300',
                )}
              />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14.5px] font-bold tracking-tight text-ink-900">{device.name}</p>
              <p className="mt-0.5 truncate text-[11.5px] text-ink-400">
                {device.phone ? formatPhone(device.phone) : 'Nomor belum terhubung'}
              </p>
            </div>
          </div>
          <Badge className={meta.className} dot={meta.dot}>
            {meta.label}
          </Badge>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-ink-25 px-3 py-2.5 ring-1 ring-ink-100">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">Total pesan</p>
            <p className="mt-0.5 text-[16px] font-extrabold tracking-tight text-ink-800">
              {formatNumber(device.total_messages)}
            </p>
          </div>
          <div className="rounded-xl bg-ink-25 px-3 py-2.5 ring-1 ring-ink-100">
            <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">Hari ini</p>
            <p className="mt-0.5 text-[16px] font-extrabold tracking-tight text-ink-800">
              {formatNumber(device.today_messages)}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-ink-400">Token API</span>
            <CopyButton value={device.token} label="Salin" />
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-ink-100 bg-ink-25 px-2.5 py-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-ink-500">
              {device.token.slice(0, 18)}••••••
            </code>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="truncate text-ink-400">
              {device.webhook_url ? 'Webhook aktif' : 'Webhook belum diatur'}
            </span>
            <span className="shrink-0 text-ink-400">
              {device.last_seen ? `Aktif ${relativeTime(device.last_seen)}` : 'Belum pernah terhubung'}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-auto flex items-center gap-1.5 border-t border-ink-100 bg-ink-25/70 px-3 py-2.5">
        {device.status === 'connected' ? (
          <>
            <Link to="/app/send" className={buttonClass({ variant: 'soft', size: 'sm' })}>
              <Send className="h-3.5 w-3.5" /> Kirim pesan
            </Link>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onLogout(device)}
              loading={loggingOut}
              className="text-ink-500 hover:text-rose-600"
            >
              <WifiOff className="h-3.5 w-3.5" /> Putuskan
            </Button>
          </>
        ) : (
          <Button variant="brand" size="sm" onClick={() => onConnect(device)} loading={device.status === 'connecting'}>
            <QrCode className="h-3.5 w-3.5" />
            {device.status === 'connecting' ? 'Menghubungkan...' : 'Hubungkan'}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onSettings(device)}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white hover:text-ink-700 hover:shadow-sm"
            title="Pengaturan perangkat"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(device)}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white hover:text-rose-600 hover:shadow-sm"
            title="Hapus perangkat"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Card>
  );
}

export default function Devices() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [connectId, setConnectId] = useState(null);
  const [settingsId, setSettingsId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [logoutTarget, setLogoutTarget] = useState(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['devices'],
    queryFn: api.devices,
    refetchInterval: 8000,
  });
  const devices = data?.items || [];
  const connectedCount = devices.filter((device) => device.status === 'connected').length;
  const connectDeviceObj = devices.find((device) => device.id === connectId) || null;
  const settingsDevice = devices.find((device) => device.id === settingsId) || null;

  const createDevice = useMutation({
    mutationFn: () => api.createDevice({ name: newName }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      setAddOpen(false);
      setNewName('');
      setConnectId(result.device.id);
      toast.success('Perangkat dibuat. Sekarang hubungkan ke WhatsApp.');
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteDevice = useMutation({
    mutationFn: () => api.deleteDevice(deleteTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast.success('Perangkat dihapus.');
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const logoutDevice = useMutation({
    mutationFn: () => api.logoutDevice(logoutTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast.success('Perangkat diputuskan dari WhatsApp.');
      setLogoutTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const handleConnected = (name) => {
    queryClient.invalidateQueries({ queryKey: ['devices'] });
    queryClient.invalidateQueries({ queryKey: ['stats'] });
    toast.success(`Perangkat ${name || ''} berhasil terhubung.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perangkat"
        description="Kelola nomor WhatsApp yang terhubung ke gateway. Setiap perangkat memiliki token API dan webhook sendiri."
        actions={
          <>
            <button
              type="button"
              onClick={() => refetch()}
              className="grid h-10 w-10 place-items-center rounded-xl border border-ink-200 bg-white text-ink-500 shadow-sm transition hover:bg-ink-50"
              title="Muat ulang"
            >
              <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
            </button>
            <Button variant="brand" leftIcon={Plus} onClick={() => setAddOpen(true)}>
              Tambah perangkat
            </Button>
          </>
        }
      />

      {connectedCount === 0 && !isLoading ? (
        <Callout tone="brand" title="Hubungkan WhatsApp dalam 3 langkah" icon={Smartphone}>
          Klik <strong>Hubungkan</strong> pada perangkat, pindai QR melalui WhatsApp → Perangkat tertaut, lalu mulai
          kirim pesan. Sesi tersimpan otomatis sehingga Anda tidak perlu scan ulang.
        </Callout>
      ) : null}

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <Card key={item} className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-xl" />
                <div className="space-y-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-9 rounded-lg" />
              <Skeleton className="h-8 rounded-lg" />
            </Card>
          ))}
        </div>
      ) : devices.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {devices.map((device) => (
            <DeviceCard
              key={device.id}
              device={device}
              onConnect={(item) => setConnectId(item.id)}
              onSettings={(item) => setSettingsId(item.id)}
              onDelete={setDeleteTarget}
              onLogout={setLogoutTarget}
              loggingOut={logoutDevice.isPending && logoutTarget?.id === device.id}
            />
          ))}
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-ink-300 bg-white/40 text-ink-400 transition hover:border-brand-300 hover:bg-brand-50/30 hover:text-brand-600"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-current/20 bg-white shadow-sm">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-[12px] font-bold">Tambah perangkat baru</span>
          </button>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={Smartphone}
            title="Belum ada perangkat"
            description="Tambahkan perangkat pertama Anda, lalu hubungkan dengan memindai QR dari WhatsApp."
            action={
              <Button variant="brand" leftIcon={Plus} onClick={() => setAddOpen(true)}>
                Tambah perangkat
              </Button>
            }
          />
        </Card>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Tambah perangkat"
        description="Beri nama untuk memudahkan pengelolaan. Anda bisa menghubungkan WhatsApp setelahnya."
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Batal
            </Button>
            <Button
              variant="brand"
              onClick={() => createDevice.mutate()}
              loading={createDevice.isPending}
              disabled={newName.trim().length < 2}
            >
              Buat perangkat
            </Button>
          </>
        }
      >
        <Field label="Nama perangkat" hint="Contoh: CS Utama, Marketing, Notifikasi">
          <Input
            autoFocus
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="CS Utama"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && newName.trim().length >= 2) createDevice.mutate();
            }}
          />
        </Field>
      </Modal>

      <ConnectModal
        open={Boolean(connectId && connectDeviceObj)}
        device={connectDeviceObj}
        onClose={() => {
          setConnectId(null);
          queryClient.invalidateQueries({ queryKey: ['devices'] });
        }}
        onConnected={handleConnected}
      />

      <DeviceSettingsModal
        open={Boolean(settingsId && settingsDevice)}
        device={settingsDevice}
        onClose={() => setSettingsId(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteDevice.mutate()}
        loading={deleteDevice.isPending}
        title="Hapus perangkat?"
        description={`Perangkat "${deleteTarget?.name || ''}" beserta sesi WhatsApp-nya akan dihapus. Riwayat pesan tetap tersimpan. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, hapus perangkat"
      />

      <ConfirmDialog
        open={Boolean(logoutTarget)}
        onClose={() => setLogoutTarget(null)}
        onConfirm={() => logoutDevice.mutate()}
        loading={logoutDevice.isPending}
        title="Putuskan perangkat?"
        description={`Sesi WhatsApp untuk "${logoutTarget?.name || ''}" akan dihentikan dan dihapus. Anda perlu memindai QR lagi untuk menghubungkan ulang.`}
        confirmLabel="Ya, putuskan"
      />
    </div>
  );
}