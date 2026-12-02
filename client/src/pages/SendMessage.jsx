import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Clock3,
  MessageSquare,
  Send,
  Smartphone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatNumber, formatPhone } from '../lib/format.js';
import PhonePreview from '../components/PhonePreview.jsx';
import ContactPicker from '../components/ContactPicker.jsx';
import {
  Button,
  Callout,
  Card,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
  Textarea,
  Toggle,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

const messageTypes = [
  { value: 'text', label: 'Teks' },
  { value: 'image', label: 'Gambar' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'document', label: 'Dokumen' },
];

function localDateTimeValue(offsetMinutes = 0) {
  const date = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default function SendMessage() {
  const { data: devicesData, isLoading: devicesLoading } = useQuery({
    queryKey: ['devices'],
    queryFn: api.devices,
  });
  const { data: templatesData } = useQuery({
    queryKey: ['templates'],
    queryFn: api.templates,
  });
  const queryClient = useQueryClient();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [deviceId, setDeviceId] = useState('');
  const [targets, setTargets] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState('text');
  const [mediaUrl, setMediaUrl] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [delay, setDelay] = useState(3);
  const [pickerOpen, setPickerOpen] = useState(false);

  const devices = devicesData?.items || [];
  const templates = templatesData?.items || [];
  const selectedDevice = devices.find((device) => device.id === deviceId);

  useEffect(() => {
    if (!deviceId && devices.length) {
      const connected = devices.find((device) => device.status === 'connected');
      setDeviceId(connected?.id || devices[0].id);
    }
  }, [devices, deviceId]);

  useEffect(() => {
    const state = location.state;
    if (!state) return;
    if (state.targets) setTargets(state.targets);
    if (state.message) setMessage(state.message);
    if (state.type) setType(state.type);
    navigate(location.pathname, { replace: true, state: null });
  }, []);

  const targetList = useMemo(
    () =>
      targets
        .split(/[\s,;\n]+/)
        .map((item) => item.trim())
        .filter((item) => item.replace(/\D/g, '').length >= 8),
    [targets],
  );
  const uniqueTargets = useMemo(() => new Set(targetList).size, [targetList]);
  const firstContactLabel = targetList[0] ? formatPhone(targetList[0]) : '';
  const isConnected = selectedDevice?.status === 'connected';

  const send = useMutation({
    mutationFn: api.sendMessage,
    onSuccess: (result) => {
      toast.success(
        result.count > 1
          ? `${result.count} pesan berhasil masuk antrean.`
          : 'Pesan berhasil masuk antrean pengiriman.',
      );
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      setTargets('');
      setMessage('');
      setMediaUrl('');
      setTemplateId('');
      setScheduleEnabled(false);
      setScheduleAt('');
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!deviceId) {
      toast.error('Pilih perangkat pengirim terlebih dahulu.');
      return;
    }
    if (!uniqueTargets) {
      toast.error('Masukkan minimal satu nomor tujuan yang valid.');
      return;
    }
    if (type === 'text' && !message.trim()) {
      toast.error('Isi pesan tidak boleh kosong.');
      return;
    }
    if (type !== 'text' && !mediaUrl.trim()) {
      toast.error('URL media wajib diisi untuk tipe pesan ini.');
      return;
    }
    if (scheduleEnabled && !scheduleAt) {
      toast.error('Pilih tanggal dan jam pengiriman.');
      return;
    }

    send.mutate({
      device_id: deviceId,
      targets,
      message,
      type,
      media_url: type === 'text' ? undefined : mediaUrl.trim(),
      delay: Number(delay) || 0,
      ...(scheduleEnabled && scheduleAt ? { schedule_at: new Date(scheduleAt).toISOString() } : {}),
    });
  };

  const addContacts = (contacts) => {
    const existing = targets
      .split(/[\s,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    const merged = [...new Set([...existing, ...contacts.map((contact) => contact.phone)])];
    setTargets(merged.join('\n'));
  };

  const selectTemplate = (event) => {
    const id = event.target.value;
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (template) setMessage(template.body);
  };

  if (!devicesLoading && !devices.length) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Kirim Pesan"
          description="Kirim pesan teks atau media ke satu maupun banyak nomor sekaligus."
        />
        <Card>
          <EmptyState
            icon={Smartphone}
            title="Belum ada perangkat"
            description="Tambahkan dan hubungkan perangkat WhatsApp terlebih dahulu sebelum mengirim pesan."
            action={
              <Link to="/app/devices" className={buttonClass({ variant: 'brand' })}>
                <Smartphone className="h-4 w-4" /> Tambah perangkat
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kirim Pesan"
        description="Kirim pesan teks atau media ke satu maupun banyak nomor sekaligus. Nomor lokal otomatis dinormalisasi ke format internasional."
        actions={
          <Link to="/app/messages" className={buttonClass({ variant: 'outline', size: 'md' })}>
            <MessageSquare className="h-4 w-4" />
            Riwayat pesan
          </Link>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="space-y-4">
          {selectedDevice && !isConnected ? (
            <Callout tone="amber" icon={Smartphone} title="Perangkat belum terhubung">
              <div className="flex flex-wrap items-center gap-2">
                Pesan yang dijadwalkan akan gagal jika perangkat tetap terputus.
                <Link to="/app/devices" className="font-bold text-amber-800 underline underline-offset-2">
                  Hubungkan sekarang
                </Link>
              </div>
            </Callout>
          ) : null}

          <form onSubmit={submit}>
            <Card className="overflow-hidden">
              <div className="border-b border-ink-100 px-5 py-4 sm:px-6">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <Send className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Detail pengiriman</h2>
                    <p className="text-[11px] text-ink-400">Satu pesan untuk satu atau banyak tujuan</p>
                  </div>
                </div>
              </div>

              <div className="space-y-5 p-5 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Perangkat pengirim" htmlFor="device">
                    <Select
                      id="device"
                      value={deviceId}
                      onChange={(event) => setDeviceId(event.target.value)}
                    >
                      <option value="">Pilih perangkat...</option>
                      {devices.map((device) => (
                        <option key={device.id} value={device.id}>
                          {device.name} — {device.status === 'connected' ? 'terhubung' : 'terputus'}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Jeda antar nomor" hint="Detik">
                    <Input
                      type="number"
                      min={0}
                      max={3600}
                      value={delay}
                      onChange={(event) => setDelay(event.target.value)}
                    />
                  </Field>
                </div>

                {selectedDevice ? (
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-ink-400">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        isConnected ? 'bg-brand-500' : 'bg-amber-500',
                      )}
                    />
                    {isConnected ? 'Perangkat siap mengirim' : 'Perangkat sedang tidak terhubung'}
                    {selectedDevice.phone ? <span>· {formatPhone(selectedDevice.phone)}</span> : null}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="targets" className="text-[13px] font-semibold text-ink-700">
                      Nomor tujuan <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setPickerOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-brand-700 transition hover:bg-brand-50"
                    >
                      <Users className="h-3.5 w-3.5" /> Pilih dari kontak
                    </button>
                  </div>
                  <Textarea
                    id="targets"
                    rows={3}
                    value={targets}
                    onChange={(event) => setTargets(event.target.value)}
                    placeholder={'628123456789\n08123456789, 628987654321'}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-400">
                    <span>
                      {uniqueTargets > 0 ? (
                        <>
                          <strong className="font-bold text-brand-700">{uniqueTargets}</strong> nomor valid terdeteksi
                        </>
                      ) : (
                        'Pisahkan dengan koma, spasi, atau baris baru. Nomor lokal 08xx otomatis menjadi 628xx.'
                      )}
                    </span>
                    {targets ? (
                      <button
                        type="button"
                        onClick={() => setTargets('')}
                        className="inline-flex items-center gap-1 font-semibold text-ink-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" /> Bersihkan
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tipe pesan" htmlFor="type">
                    <Select id="type" value={type} onChange={(event) => setType(event.target.value)}>
                      {messageTypes.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Gunakan template" htmlFor="template">
                    <Select id="template" value={templateId} onChange={selectTemplate}>
                      <option value="">Pilih template...</option>
                      {templates.map((template) => (
                        <option key={template.id} value={template.id}>
                          {template.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label="Isi pesan" htmlFor="message" hint={`${formatNumber(message.length)} karakter`}>
                  <Textarea
                    id="message"
                    rows={type === 'text' ? 7 : 4}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder={
                      type === 'text'
                        ? 'Halo Kak! Pesanan #TRX-88213 sudah dikirim hari ini. Terima kasih sudah berbelanja.'
                        : 'Tulis keterangan untuk media (opsional)...'
                    }
                  />
                </Field>

                {type !== 'text' ? (
                  <Field
                    label="URL media"
                    hint="http(s) yang dapat diakses server"
                    required
                  >
                    <Input
                      type="url"
                      value={mediaUrl}
                      onChange={(event) => setMediaUrl(event.target.value)}
                      placeholder="https://domainanda.com/gambar-produk.jpg"
                    />
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-400">
                      Untuk mengirim dari file lokal, unggah terlebih dahulu ke penyimpanan publik atau gunakan data URI.
                    </p>
                  </Field>
                ) : null}

                <div className="grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-2">
                  <div className="rounded-xl border border-ink-200 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-800">
                          <Clock3 className="h-3.5 w-3.5 text-ink-400" /> Jadwalkan
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-ink-400">Kirim nanti secara otomatis</p>
                      </div>
                      <Toggle
                        checked={scheduleEnabled}
                        onChange={(value) => {
                          setScheduleEnabled(value);
                          if (value && !scheduleAt) setScheduleAt(localDateTimeValue(10));
                        }}
                        label="Jadwalkan pengiriman"
                      />
                    </div>
                    {scheduleEnabled ? (
                      <Input
                        type="datetime-local"
                        className="mt-3"
                        value={scheduleAt}
                        min={localDateTimeValue(-1)}
                        onChange={(event) => setScheduleAt(event.target.value)}
                      />
                    ) : null}
                  </div>
                  <div className="rounded-xl bg-ink-25 p-3.5 ring-1 ring-ink-100">
                    <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">Ringkasan</p>
                    <div className="mt-2 space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between">
                        <span className="text-ink-500">Tujuan</span>
                        <span className="font-bold text-ink-800">{formatNumber(uniqueTargets)} nomor</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-500">Tipe</span>
                        <span className="font-bold text-ink-800">
                          {messageTypes.find((item) => item.value === type)?.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-500">Waktu</span>
                        <span className="font-bold text-ink-800">
                          {scheduleEnabled ? 'Terjadwal' : 'Sekarang'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-ink-100 bg-ink-25/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-[10.5px] text-ink-400">
                  Pastikan nomor tujuan sudah terdaftar di WhatsApp. Pengiriman massal tanpa jeda berisiko dibatasi
                  WhatsApp.
                </p>
                <Button
                  type="submit"
                  variant="brand"
                  size="lg"
                  loading={send.isPending}
                  className="w-full sm:w-auto"
                  rightIcon={ArrowRight}
                >
                  {scheduleEnabled ? 'Jadwalkan pesan' : 'Kirim sekarang'}
                </Button>
              </div>
            </Card>
          </form>
        </div>

        <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
          <PhonePreview
            device={selectedDevice}
            message={message}
            type={type}
            mediaUrl={mediaUrl}
            contactLabel={firstContactLabel}
          />

          <Card className="p-4">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-50 text-amber-600">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <p className="text-[12px] font-bold text-ink-800">Tips pengiriman aman</p>
            </div>
            <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-ink-500">
              <li>• Gunakan jeda minimal 3 detik saat mengirim ke banyak nomor.</li>
              <li>• Personalisasi pesan agar tidak terlihat seperti spam.</li>
              <li>• Pantau status pengiriman di Kotak Pesan dan tanggapi balasan pelanggan.</li>
            </ul>
          </Card>
        </div>
      </div>

      <ContactPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={addContacts}
        selectedPhones={targetList}
      />
    </div>
  );
}