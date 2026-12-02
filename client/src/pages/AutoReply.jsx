import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  MessageCircle,
  Pencil,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatDate, formatNumber, formatPhone, matchTypeLabel } from '../lib/format.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
  Toggle,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

const matchTypes = [
  { value: 'contains', label: 'Mengandung kata kunci' },
  { value: 'exact', label: 'Persis sama' },
  { value: 'starts_with', label: 'Diawali dengan' },
];

function AutoReplyFormModal({ open, rule, devices, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    device_id: rule?.device_id || devices.find((device) => device.status === 'connected')?.id || devices[0]?.id || '',
    keyword: rule?.keyword || '',
    match_type: rule?.match_type || 'contains',
    response: rule?.response || '',
    enabled: rule ? Boolean(rule.enabled) : true,
  });
  const editing = Boolean(rule);

  const save = useMutation({
    mutationFn: () => (editing ? api.updateAutoReply(rule.id, form) : api.createAutoReply(form)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['autoreplies'] });
      toast.success(editing ? 'Aturan auto-reply diperbarui.' : 'Aturan auto-reply dibuat.');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const fields = save.error?.fields || {};

  const submit = (event) => {
    event.preventDefault();
    if (!form.device_id) {
      toast.error('Pilih perangkat terlebih dahulu.');
      return;
    }
    if (!form.keyword.trim()) {
      toast.error('Kata kunci wajib diisi.');
      return;
    }
    if (!form.response.trim()) {
      toast.error('Balasan wajib diisi.');
      return;
    }
    save.mutate(form);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit aturan auto-reply' : 'Aturan auto-reply baru'}
      description="Balas pesan masuk secara otomatis ketika berisi kata kunci tertentu."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button variant="brand" type="submit" form="autoreply-form" loading={save.isPending}>
            {editing ? 'Simpan perubahan' : 'Buat aturan'}
          </Button>
        </>
      }
    >
      <form id="autoreply-form" onSubmit={submit} className="space-y-4">
        <Field label="Perangkat" required>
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kata kunci" hint="tidak peka huruf besar/kecil" error={fields.keyword} required>
            <Input
              value={form.keyword}
              onChange={(event) => setForm((current) => ({ ...current, keyword: event.target.value }))}
              placeholder="harga"
            />
          </Field>
          <Field label="Cara mencocokkan">
            <Select
              value={form.match_type}
              onChange={(event) => setForm((current) => ({ ...current, match_type: event.target.value }))}
            >
              {matchTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Balasan otomatis"
          hint={`${formatNumber(form.response.length)} karakter`}
          error={fields.response}
          required
        >
          <Textarea
            rows={6}
            value={form.response}
            onChange={(event) => setForm((current) => ({ ...current, response: event.target.value }))}
            placeholder="Halo Kak! Untuk info harga dan katalog terbaru, silakan balas dengan kata KATALOG ya."
          />
        </Field>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-ink-200 px-4 py-3">
          <div>
            <p className="text-[12px] font-bold text-ink-800">Aktifkan aturan</p>
            <p className="mt-0.5 text-[10.5px] text-ink-400">
              Aturan nonaktif tetap tersimpan, tetapi tidak akan membalas pesan.
            </p>
          </div>
          <Toggle
            checked={form.enabled}
            onChange={(value) => setForm((current) => ({ ...current, enabled: value }))}
            label="Aktifkan aturan auto-reply"
          />
        </div>

        <div className="rounded-xl bg-ink-25 p-3.5 ring-1 ring-ink-100">
          <p className="flex items-center gap-1.5 text-[10.5px] font-bold text-ink-600">
            <Sparkles className="h-3 w-3 text-brand-500" /> Contoh percakapan
          </p>
          <div className="mt-2 space-y-1.5">
            <div className="w-fit max-w-[80%] rounded-xl rounded-tl-sm bg-white px-3 py-2 text-[10.5px] text-ink-600 shadow-sm">
              Halo, mau tanya {form.keyword || 'harga'} produknya dong
            </div>
            <div className="ml-auto w-fit max-w-[85%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-[10.5px] text-ink-700 shadow-sm">
              {form.response || 'Balasan otomatis akan tampil di sini...'}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function AutoReply() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useQuery({ queryKey: ['autoreplies'], queryFn: () => api.autoReplies() });
  const { data: devicesData } = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const rules = data?.items || [];
  const devices = devicesData?.items || [];

  const stats = useMemo(() => {
    const active = rules.filter((rule) => Boolean(rule.enabled)).length;
    const deviceCount = new Set(rules.map((rule) => rule.device_id)).size;
    return { active, deviceCount };
  }, [rules]);

  const toggle = useMutation({
    mutationFn: ({ id, enabled }) => api.updateAutoReply(id, { enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['autoreplies'] });
    },
    onError: (error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteAutoReply(deleteTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['autoreplies'] });
      toast.success('Aturan auto-reply dihapus.');
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (rule) => {
    setEditing(rule);
    setFormOpen(true);
  };

  const noDevices = devices.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auto Reply"
        description="Balas pelanggan secara instan berdasarkan kata kunci. Hemat waktu tim CS dan berikan respons 24 jam."
        actions={
          <Button variant="brand" leftIcon={Plus} onClick={openCreate} disabled={noDevices}>
            Buat aturan
          </Button>
        }
      />

      {noDevices && !isLoading ? (
        <Card>
          <EmptyState
            icon={Smartphone}
            title="Tambahkan perangkat terlebih dahulu"
            description="Auto-reply berjalan di atas perangkat WhatsApp yang terhubung. Tambahkan satu perangkat untuk mulai."
            action={
              <Link to="/app/devices" className={buttonClass({ variant: 'brand', size: 'sm' })}>
                Tambah perangkat
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="flex items-center gap-3 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold text-ink-400">Total aturan</p>
                <p className="text-xl font-extrabold tracking-tight text-ink-900">{formatNumber(rules.length)}</p>
              </div>
            </Card>
            <Card className="flex items-center gap-3 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600">
                <Zap className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold text-ink-400">Aturan aktif</p>
                <p className="text-xl font-extrabold tracking-tight text-ink-900">{formatNumber(stats.active)}</p>
              </div>
            </Card>
            <Card className="flex items-center gap-3 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600">
                <Smartphone className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold text-ink-400">Perangkat terpakai</p>
                <p className="text-xl font-extrabold tracking-tight text-ink-900">
                  {formatNumber(stats.deviceCount)}
                  <span className="ml-1 text-[10px] font-semibold text-ink-400">/ {formatNumber(devices.length)}</span>
                </p>
              </div>
            </Card>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((item) => (
                <Skeleton key={item} className="h-28 rounded-2xl" />
              ))}
            </div>
          ) : rules.length ? (
            <div className="space-y-3">
              {rules.map((rule) => {
                const enabled = Boolean(rule.enabled);
                return (
                  <Card
                    key={rule.id}
                    className={cn(
                      'overflow-hidden transition',
                      enabled ? 'border-ink-200/70' : 'border-ink-200/50 bg-ink-25/40 opacity-80',
                    )}
                  >
                    <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:p-5">
                      <span
                        className={cn(
                          'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                          enabled ? 'bg-brand-50 text-brand-600' : 'bg-ink-100 text-ink-400',
                        )}
                      >
                        <MessageCircle className="h-[18px] w-[18px]" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg bg-ink-900 px-2.5 py-1 font-mono text-[11px] font-bold text-white">
                            {rule.keyword}
                          </span>
                          <Badge className="bg-sky-50 text-sky-700 ring-sky-600/15">
                            {matchTypeLabel(rule.match_type)}
                          </Badge>
                          <Badge
                            className={
                              enabled
                                ? 'bg-brand-50 text-brand-700 ring-brand-600/15'
                                : 'bg-ink-100 text-ink-500 ring-ink-500/10'
                            }
                            dot={enabled ? 'bg-brand-500' : 'bg-ink-400'}
                          >
                            {enabled ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                          <span className="ml-auto text-[10px] text-ink-400">{formatDate(rule.created_at)}</span>
                        </div>

                        <div className="mt-2.5 rounded-xl border border-ink-100 bg-ink-25 px-3 py-2.5">
                          <p className="line-clamp-3 whitespace-pre-wrap text-[11.5px] leading-relaxed text-ink-600">
                            {rule.response}
                          </p>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-ink-400">
                          <span className="flex items-center gap-1.5">
                            <Smartphone className="h-3 w-3" />
                            {rule.device_name || 'Perangkat dihapus'}
                            {rule.device_phone ? ` · ${formatPhone(rule.device_phone)}` : ''}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Zap className="h-3 w-3" /> Balasan terkirim otomatis
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
                        <Toggle
                          checked={enabled}
                          onChange={(value) => toggle.mutate({ id: rule.id, enabled: value })}
                          label={enabled ? 'Nonaktifkan aturan' : 'Aktifkan aturan'}
                        />
                        <button
                          type="button"
                          onClick={() => openEdit(rule)}
                          className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                          title="Edit aturan"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(rule)}
                          className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Hapus aturan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={Bot}
                title="Belum ada aturan auto-reply"
                description="Buat aturan pertama untuk membalas pertanyaan umum seperti harga, jam buka, atau cara pemesanan."
                action={
                  <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
                    Buat aturan pertama
                  </Button>
                }
              />
            </Card>
          )}
        </>
      )}

      {formOpen && devices.length ? (
        <AutoReplyFormModal
          open={formOpen}
          rule={editing}
          devices={devices}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Hapus aturan auto-reply?"
        description={`Aturan dengan kata kunci "${deleteTarget?.keyword || ''}" akan dihapus permanen.`}
        confirmLabel="Ya, hapus aturan"
      />
    </div>
  );
}