import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Eye,
  Megaphone,
  Plus,
  Send,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api.js';
import {
  campaignMeta,
  cn,
  formatDate,
  formatDateTime,
  formatNumber,
  formatPhone,
  relativeTime,
  statusMeta,
} from '../lib/format.js';
import ContactPicker from '../components/ContactPicker.jsx';
import {
  Avatar,
  Badge,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
  Toggle,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

function localDateTimeValue(offsetMinutes = 0) {
  const date = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function parseTargetsText(text) {
  return text
    .split(/[\s,;\n]+/)
    .map((item) => item.trim())
    .filter((item) => item.replace(/\D/g, '').length >= 8);
}

function CampaignDetailModal({ campaign, open, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['campaign-messages', campaign?.id],
    queryFn: () => api.messages({ campaign_id: campaign.id, limit: 100 }),
    enabled: open && Boolean(campaign?.id),
  });
  const items = data?.items || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={campaign?.name || 'Detail siaran'}
      description={campaign ? `Dibuat ${formatDateTime(campaign.created_at)}` : ''}
      size="xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          Tutup
        </Button>
      }
    >
      {campaign ? (
        <div className="space-y-5">
          <div className="rounded-xl border border-ink-100 bg-ink-25 p-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">Pesan siaran</p>
            <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-700">{campaign.message}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Total penerima', formatNumber(campaign.total), 'text-ink-900'],
              ['Terkirim', formatNumber(campaign.sent), 'text-brand-600'],
              ['Gagal', formatNumber(campaign.failed), 'text-rose-600'],
              ['Sisa', formatNumber(Math.max(0, campaign.total - campaign.sent - campaign.failed)), 'text-amber-600'],
            ].map(([label, value, color]) => (
              <div key={label} className="rounded-xl border border-ink-100 p-3">
                <p className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">{label}</p>
                <p className={cn('mt-1 text-xl font-extrabold tracking-tight', color)}>{value}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 text-[11.5px] sm:grid-cols-3">
            <div>
              <p className="font-semibold text-ink-400">Perangkat</p>
              <p className="mt-0.5 font-semibold text-ink-700">{campaign.device_name || 'Perangkat dihapus'}</p>
            </div>
            <div>
              <p className="font-semibold text-ink-400">Jadwal mulai</p>
              <p className="mt-0.5 font-semibold text-ink-700">{formatDateTime(campaign.scheduled_at)}</p>
            </div>
            <div>
              <p className="font-semibold text-ink-400">Jeda antar pesan</p>
              <p className="mt-0.5 font-semibold text-ink-700">{campaign.delay} detik</p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] font-bold text-ink-800">Status penerima</p>
              <span className="text-[10px] text-ink-400">
                {items.length} dari {formatNumber(campaign.total)} ditampilkan
              </span>
            </div>
            <div className="scroll-thin max-h-[320px] overflow-y-auto rounded-xl border border-ink-100">
              {isLoading ? (
                <div className="space-y-2 p-3">
                  {[0, 1, 2].map((item) => (
                    <Skeleton key={item} className="h-12 rounded-lg" />
                  ))}
                </div>
              ) : items.length ? (
                <table className="w-full text-left">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b border-ink-100 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
                      <th className="px-3 py-2.5">Penerima</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {items.map((message) => (
                      <tr key={message.id}>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <Avatar name={message.to_name || message.to_jid} size="xs" />
                            <div className="min-w-0">
                              <p className="truncate text-[11.5px] font-semibold text-ink-700">
                                {message.to_name || formatPhone(message.to_jid?.split('@')[0])}
                              </p>
                              <p className="truncate text-[9.5px] text-ink-400">
                                {message.error || formatPhone(message.to_jid?.split('@')[0])}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={message.status} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-[10px] text-ink-400">
                          {message.sent_at ? relativeTime(message.sent_at) : relativeTime(message.scheduled_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <EmptyState
                  icon={Users}
                  title="Belum ada penerima"
                  description="Pesan penerima akan muncul di sini."
                  className="py-8"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export default function Broadcast() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState('manual');
  const [form, setForm] = useState({
    name: '',
    device_id: '',
    message: '',
    targets: '',
    delay: 5,
    scheduleEnabled: false,
    scheduleAt: '',
  });
  const [selectedContacts, setSelectedContacts] = useState([]);
  const [templateId, setTemplateId] = useState('');

  const { data: campaignsData, isLoading } = useQuery({
    queryKey: ['campaigns'],
    queryFn: api.campaigns,
    refetchInterval: 10000,
  });
  const { data: devicesData } = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const { data: templatesData } = useQuery({ queryKey: ['templates'], queryFn: api.templates });

  const campaigns = campaignsData?.items || [];
  const devices = devicesData?.items || [];
  const templates = templatesData?.items || [];
  const detailCampaign = campaigns.find((campaign) => campaign.id === detailId) || null;

  useEffect(() => {
    if (!form.device_id && devices.length) {
      const connected = devices.find((device) => device.status === 'connected');
      setForm((current) => ({ ...current, device_id: connected?.id || devices[0].id }));
    }
  }, [devices, form.device_id]);

  const manualTargets = useMemo(() => parseTargetsText(form.targets), [form.targets]);
  const recipientCount = mode === 'contacts' ? selectedContacts.length : new Set(manualTargets).size;
  const estimatedMinutes = recipientCount > 1 ? Math.ceil(((recipientCount - 1) * (Number(form.delay) || 0)) / 60) : 0;

  const activeCount = campaigns.filter((campaign) => ['scheduled', 'processing'].includes(campaign.status)).length;
  const totalSent = campaigns.reduce((sum, campaign) => sum + (campaign.sent || 0), 0);
  const totalRecipients = campaigns.reduce((sum, campaign) => sum + (campaign.total || 0), 0);

  const createCampaign = useMutation({
    mutationFn: api.createCampaign,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      toast.success(`Siaran dibuat untuk ${formatNumber(result.count)} penerima.`);
      setCreateOpen(false);
      resetForm();
    },
    onError: (error) => toast.error(error.message),
  });

  const cancelCampaign = useMutation({
    mutationFn: () => api.cancelCampaign(cancelTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      toast.success('Siaran dibatalkan.');
      setCancelTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const resetForm = () => {
    setForm({
      name: '',
      device_id: devices.find((device) => device.status === 'connected')?.id || devices[0]?.id || '',
      message: '',
      targets: '',
      delay: 5,
      scheduleEnabled: false,
      scheduleAt: '',
    });
    setSelectedContacts([]);
    setMode('manual');
    setTemplateId('');
  };

  const openCreate = () => {
    resetForm();
    setCreateOpen(true);
  };

  const submit = (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Nama siaran minimal 2 karakter.');
      return;
    }
    if (!form.device_id) {
      toast.error('Pilih perangkat pengirim.');
      return;
    }
    if (!recipientCount) {
      toast.error('Pilih minimal satu penerima.');
      return;
    }
    if (!form.message.trim()) {
      toast.error('Isi pesan wajib diisi.');
      return;
    }
    if (form.scheduleEnabled && !form.scheduleAt) {
      toast.error('Tentukan jadwal siaran.');
      return;
    }

    createCampaign.mutate({
      name: form.name,
      device_id: form.device_id,
      message: form.message,
      delay: Number(form.delay) || 5,
      ...(mode === 'contacts'
        ? { recipients: selectedContacts.map((contact) => ({ phone: contact.phone, name: contact.name })) }
        : { targets: form.targets }),
      ...(form.scheduleEnabled && form.scheduleAt
        ? { schedule_at: new Date(form.scheduleAt).toISOString() }
        : {}),
    });
  };

  const chooseTemplate = (event) => {
    const id = event.target.value;
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (template) setForm((current) => ({ ...current, message: template.body }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Siaran"
        description="Kirim pesan ke banyak kontak sekaligus dengan jeda otomatis, personalisasi nama, dan penjadwalan."
        actions={
          <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
            Buat siaran
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
            <Megaphone className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10.5px] font-semibold text-ink-400">Total siaran</p>
            <p className="text-xl font-extrabold tracking-tight text-ink-900">{formatNumber(campaigns.length)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600">
            <Clock3 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10.5px] font-semibold text-ink-400">Sedang berjalan</p>
            <p className="text-xl font-extrabold tracking-tight text-ink-900">{formatNumber(activeCount)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10.5px] font-semibold text-ink-400">Pesan terkirim</p>
            <p className="text-xl font-extrabold tracking-tight text-ink-900">
              {formatNumber(totalSent)}
              <span className="ml-1 text-[10px] font-semibold text-ink-400">/ {formatNumber(totalRecipients)}</span>
            </p>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Daftar siaran</h2>
            <p className="mt-0.5 text-[11.5px] text-ink-400">Pantau progres dan status setiap kampanye</p>
          </div>
          <span className="hidden rounded-full bg-ink-100 px-2.5 py-1 text-[10px] font-bold text-ink-500 sm:block">
            {campaigns.length} total
          </span>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((item) => (
              <Skeleton key={item} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : campaigns.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-5 py-3 sm:px-6">Siaran</th>
                  <th className="px-4 py-3">Perangkat</th>
                  <th className="w-[190px] px-4 py-3">Progres</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Jadwal</th>
                  <th className="px-5 py-3 text-right sm:px-6">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {campaigns.map((campaign) => {
                  const meta = campaignMeta(campaign.status);
                  const done = campaign.sent + campaign.failed;
                  const percent = campaign.total ? Math.round((done / campaign.total) * 100) : 0;
                  const isActive = ['scheduled', 'processing'].includes(campaign.status);
                  return (
                    <tr key={campaign.id} className="transition hover:bg-ink-25/50">
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                            <Megaphone className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-bold text-ink-800">{campaign.name}</p>
                            <p className="line-clamp-2 mt-0.5 max-w-[280px] text-[10.5px] leading-relaxed text-ink-400">
                              {campaign.message}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-[11.5px] font-semibold text-ink-600">{campaign.device_name || '—'}</p>
                        {campaign.device_phone ? (
                          <p className="text-[10px] text-ink-400">{formatPhone(campaign.device_phone)}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-ink-600">
                            {formatNumber(done)}/{formatNumber(campaign.total)}
                          </span>
                          <span className="text-ink-400">{percent}%</span>
                        </div>
                        <ProgressBar
                          value={done}
                          max={campaign.total || 1}
                          className="mt-1.5"
                          barClassName={campaign.failed ? 'bg-amber-500' : undefined}
                        />
                        {campaign.failed ? (
                          <p className="mt-1 text-[9px] font-semibold text-rose-500">{campaign.failed} gagal</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge className={meta.className} dot={meta.dot}>
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-[11px] font-semibold text-ink-600">
                          {campaign.scheduled_at ? relativeTime(campaign.scheduled_at) : '—'}
                        </p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {campaign.scheduled_at ? formatDate(campaign.scheduled_at) : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailId(campaign.id)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                            title="Lihat detail"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(campaign)}
                              className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                              title="Batalkan siaran"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Megaphone}
            title="Belum ada siaran"
            description="Buat siaran pertama untuk mengirim pesan ke banyak kontak sekaligus dengan jeda otomatis."
            action={
              <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
                Buat siaran pertama
              </Button>
            }
          />
        )}
      </Card>

      <Callout tone="slate" icon={CalendarClock} title="Penjadwalan & personalisasi">
        Gunakan <code className="rounded bg-white px-1 font-mono text-[10px]">{"{{nama}}"}</code> di isi pesan untuk
        menyapa penerima dengan nama depan, dan{' '}
        <code className="rounded bg-white px-1 font-mono text-[10px]">{"{{phone}}"}</code> untuk nomor penerima. Pesan
        akan dikirim satu per satu sesuai jeda yang Anda pilih.
      </Callout>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat siaran baru"
        description="Kirim pesan ke banyak penerima dengan progres dan status yang bisa dipantau."
        size="xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button
              variant="brand"
              type="submit"
              form="broadcast-form"
              loading={createCampaign.isPending}
              disabled={!recipientCount || !form.message.trim()}
              rightIcon={ArrowRight}
            >
              {form.scheduleEnabled ? 'Jadwalkan siaran' : `Kirim ke ${formatNumber(recipientCount)} penerima`}
            </Button>
          </>
        }
      >
        <form id="broadcast-form" onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama siaran" hint="Untuk membedakan kampanye">
              <Input
                autoFocus
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Promo Akhir Tahun"
              />
            </Field>
            <Field label="Perangkat pengirim">
              <Select
                value={form.device_id}
                onChange={(event) => setForm((current) => ({ ...current, device_id: event.target.value }))}
              >
                <option value="">Pilih perangkat...</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name} — {device.status === 'connected' ? 'terhubung' : 'terputus'}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[13px] font-semibold text-ink-700">
                Penerima <span className="text-rose-500">*</span>
              </p>
              <span className="text-[10.5px] text-ink-400">{recipientCount} penerima</span>
            </div>
            <div className="mb-3 flex rounded-xl border border-ink-200 bg-ink-50 p-1">
              <button
                type="button"
                onClick={() => setMode('manual')}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[11.5px] font-semibold transition',
                  mode === 'manual' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700',
                )}
              >
                <Send className="h-3.5 w-3.5" /> Input manual
              </button>
              <button
                type="button"
                onClick={() => setMode('contacts')}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[11.5px] font-semibold transition',
                  mode === 'contacts' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-700',
                )}
              >
                <Users className="h-3.5 w-3.5" /> Dari kontak
              </button>
            </div>

            {mode === 'manual' ? (
              <Textarea
                rows={3}
                value={form.targets}
                onChange={(event) => setForm((current) => ({ ...current, targets: event.target.value }))}
                placeholder="628123456789, 628987654321, 08123456789..."
              />
            ) : (
              <div className="rounded-xl border border-ink-200 p-3">
                {selectedContacts.length ? (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {selectedContacts.map((contact) => (
                      <span
                        key={contact.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1 pl-2 pr-1 text-[10.5px] font-semibold text-brand-800 ring-1 ring-inset ring-brand-200/60"
                      >
                        {contact.name}
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedContacts((current) => current.filter((item) => item.id !== contact.id))
                          }
                          className="grid h-4 w-4 place-items-center rounded-full bg-white text-brand-600 hover:bg-brand-100"
                          aria-label={`Hapus ${contact.name}`}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mb-2 text-[11px] text-ink-400">
                    Pilih kontak dari buku alamat. Nama penerima akan dipakai untuk personalisasi.
                  </p>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={Users}
                  onClick={() => setPickerOpen(true)}
                  className="w-full"
                >
                  {selectedContacts.length ? 'Ubah pilihan kontak' : 'Pilih kontak'}
                </Button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <Field
              label="Isi pesan"
              hint="Gunakan {{nama}} untuk personalisasi"
            >
              <Textarea
                rows={5}
                value={form.message}
                onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))}
                placeholder="Halo Kak {{nama}}, promo akhir tahun sudah dimulai! Diskon 25% untuk semua produk."
              />
            </Field>
            <div className="space-y-4">
              <Field label="Template">
                <Select value={templateId} onChange={chooseTemplate}>
                  <option value="">Pilih template...</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Jeda antar pesan" hint="detik">
                <Input
                  type="number"
                  min={1}
                  max={3600}
                  value={form.delay}
                  onChange={(event) => setForm((current) => ({ ...current, delay: event.target.value }))}
                />
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-ink-200 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-800">
                  <Clock3 className="h-3.5 w-3.5 text-ink-400" /> Jadwalkan siaran
                </p>
                <p className="mt-0.5 text-[10.5px] text-ink-400">
                  {form.scheduleEnabled
                    ? 'Siaran akan mulai otomatis pada waktu yang dipilih.'
                    : 'Biarkan nonaktif untuk memulai sekarang.'}
                </p>
              </div>
              <Toggle
                checked={form.scheduleEnabled}
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    scheduleEnabled: value,
                    scheduleAt: value && !current.scheduleAt ? localDateTimeValue(10) : current.scheduleAt,
                  }))
                }
                label="Jadwalkan siaran"
              />
            </div>
            {form.scheduleEnabled ? (
              <Input
                type="datetime-local"
                className="mt-3"
                min={localDateTimeValue(-1)}
                value={form.scheduleAt}
                onChange={(event) => setForm((current) => ({ ...current, scheduleAt: event.target.value }))}
              />
            ) : null}
          </div>

          {recipientCount > 1 ? (
            <Callout tone="brand" className="py-3">
              Perkiraan durasi pengiriman: <strong>{estimatedMinutes || 1} menit</strong> untuk {recipientCount}{' '}
              penerima dengan jeda {form.delay} detik. Progress dapat dipantau di halaman ini.
            </Callout>
          ) : null}
        </form>
      </Modal>

      <ContactPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(contacts) => setSelectedContacts(contacts)}
        selectedPhones={selectedContacts.map((contact) => contact.phone)}
      />

      <CampaignDetailModal
        campaign={detailCampaign}
        open={Boolean(detailId && detailCampaign)}
        onClose={() => setDetailId(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelCampaign.mutate()}
        loading={cancelCampaign.isPending}
        title="Batalkan siaran?"
        description={`Pesan yang belum terkirim pada siaran "${cancelTarget?.name || ''}" akan dibatalkan. Pesan yang sudah terkirim tidak dapat ditarik kembali.`}
        confirmLabel="Ya, batalkan siaran"
      />
    </div>
  );
}