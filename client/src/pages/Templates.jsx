import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Variable,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatDate, formatNumber } from '../lib/format.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Textarea,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

const categoryMeta = {
  sapaan: { label: 'Sapaan', className: 'bg-brand-50 text-brand-700 ring-brand-600/15' },
  promo: { label: 'Promo', className: 'bg-amber-50 text-amber-700 ring-amber-600/15' },
  transaksi: { label: 'Transaksi', className: 'bg-sky-50 text-sky-700 ring-sky-600/15' },
  pengingat: { label: 'Pengingat', className: 'bg-violet-50 text-violet-700 ring-violet-600/15' },
  umum: { label: 'Umum', className: 'bg-ink-100 text-ink-600 ring-ink-500/10' },
};

const categories = ['umum', 'sapaan', 'promo', 'transaksi', 'pengingat'];

const variables = [
  { token: '{{nama}}', label: 'Nama penerima' },
  { token: '{{phone}}', label: 'Nomor penerima' },
];

function TemplateFormModal({ open, template, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', category: 'umum', body: '' });

  const editing = Boolean(template);

  const save = useMutation({
    mutationFn: () =>
      editing ? api.updateTemplate(template.id, form) : api.createTemplate(form),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['templates'] });
      toast.success(editing ? 'Template diperbarui.' : 'Template baru dibuat.');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const fields = save.error?.fields || {};

  const insertVariable = (token) => {
    setForm((current) => ({ ...current, body: `${current.body}${current.body ? ' ' : ''}${token}` }));
  };

  const submit = (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Nama template minimal 2 karakter.');
      return;
    }
    if (!form.body.trim()) {
      toast.error('Isi template wajib diisi.');
      return;
    }
    save.mutate(form);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit template' : 'Template baru'}
      description="Simpan pesan yang sering dipakai agar bisa dikirim ulang dalam hitungan detik."
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button variant="brand" type="submit" form="template-form" loading={save.isPending}>
            {editing ? 'Simpan perubahan' : 'Buat template'}
          </Button>
        </>
      }
    >
      <form id="template-form" onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field label="Nama template" error={fields.name} required>
              <Input
                autoFocus
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Sapaan pelanggan baru"
              />
            </Field>
            <Field label="Kategori">
              <select
                value={form.category}
                onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                className="w-full rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-sm text-ink-900 outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10"
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {categoryMeta[category]?.label || category}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Isi pesan"
            hint={`${formatNumber(form.body.length)} karakter`}
            error={fields.body}
            required
          >
            <Textarea
              rows={9}
              value={form.body}
              onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
              placeholder="Halo Kak {{nama}}! Terima kasih sudah menghubungi kami. Ada yang bisa dibantu?"
            />
          </Field>

          <div>
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
              <Variable className="h-3 w-3" /> Sisipkan variabel
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {variables.map((variable) => (
                <button
                  key={variable.token}
                  type="button"
                  onClick={() => insertVariable(variable.token)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-ink-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  title={variable.label}
                >
                  {variable.token}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">
              Variabel otomatis diganti saat mengirim siaran. Untuk pengiriman satuan, isi manual atau biarkan apa adanya.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">Pratinjau</p>
          <div className="overflow-hidden rounded-2xl border border-ink-200 bg-ink-25">
            <div className="flex items-center gap-2 border-b border-ink-100 bg-white px-3 py-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white">
                TS
              </span>
              <div>
                <p className="text-[11px] font-bold text-ink-800">Tristan Store</p>
                <p className="text-[9px] text-ink-400">online</p>
              </div>
            </div>
            <div className="chat-canvas min-h-[180px] px-2.5 py-3">
              <div className="ml-auto max-w-[94%] rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 shadow-sm">
                <p className="whitespace-pre-wrap break-words text-[10.5px] leading-relaxed text-ink-800">
                  {form.body || 'Isi pesan akan tampil di sini...'}
                </p>
                <p className="mt-1 text-right text-[8px] text-ink-400">10.24</p>
              </div>
            </div>
          </div>
          <div className="rounded-xl bg-brand-50/70 p-3">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold text-brand-800">
              <Sparkles className="h-3 w-3" /> Tips
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-brand-800/70">
              Gunakan bahasa singkat, jelas, dan personal. Sertakan satu ajakan tindakan agar pelanggan mudah merespons.
            </p>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function Templates() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useQuery({ queryKey: ['templates'], queryFn: api.templates });
  const templates = data?.items || [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return templates.filter((template) => {
      const matchCategory = category === 'all' || template.category === category;
      const matchSearch =
        !term ||
        template.name.toLowerCase().includes(term) ||
        template.body.toLowerCase().includes(term);
      return matchCategory && matchSearch;
    });
  }, [templates, search, category]);

  const remove = useMutation({
    mutationFn: () => api.deleteTemplate(deleteTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['templates'] });
      toast.success('Template dihapus.');
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (template) => {
    setEditing(template);
    setFormOpen(true);
  };

  const usedCategories = ['all', ...new Set(templates.map((template) => template.category))];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Template"
        description="Simpan pesan yang sering dipakai dengan variabel personalisasi. Kirim ulang lebih cepat dari dashboard maupun saat membuat siaran."
        actions={
          <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
            Buat template
          </Button>
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {usedCategories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={cn(
                'rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition',
                category === item
                  ? 'bg-ink-900 text-white'
                  : 'border border-ink-200 bg-white text-ink-500 hover:bg-ink-50 hover:text-ink-700',
              )}
            >
              {item === 'all' ? `Semua (${templates.length})` : categoryMeta[item]?.label || item}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari template..."
            className="w-full pl-10 sm:w-64"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <Card key={item} className="space-y-4 p-5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-20 rounded-xl" />
              <Skeleton className="h-8 rounded-lg" />
            </Card>
          ))}
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((template) => {
            const meta = categoryMeta[template.category] || categoryMeta.umum;
            const hasName = template.body.includes('{{nama}}') || template.body.includes('{{name}}');
            const hasPhone = template.body.includes('{{phone}}');
            return (
              <Card
                key={template.id}
                className="flex flex-col overflow-hidden transition hover:border-ink-300/80 hover:shadow-md hover:shadow-ink-900/[0.03]"
              >
                <div className="flex-1 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink-50 text-ink-500 ring-1 ring-ink-100">
                      <FileText className="h-4 w-4" />
                    </span>
                    <Badge className={meta.className}>{meta.label}</Badge>
                  </div>
                  <h3 className="mt-3 text-[14px] font-bold tracking-tight text-ink-900">{template.name}</h3>
                  <div className="mt-2 rounded-xl border border-ink-100 bg-ink-25 p-3">
                    <p className="line-clamp-4 whitespace-pre-wrap text-[11.5px] leading-relaxed text-ink-500">
                      {template.body}
                    </p>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {hasName ? (
                      <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-brand-700">
                        {'{{nama}}'}
                      </span>
                    ) : null}
                    {hasPhone ? (
                      <span className="rounded bg-brand-50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-brand-700">
                        {'{{phone}}'}
                      </span>
                    ) : null}
                    <span className="ml-auto text-[9.5px] text-ink-400">
                      {formatNumber(template.body.length)} karakter · {formatDate(template.created_at)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 border-t border-ink-100 bg-ink-25/70 px-3 py-2.5">
                  <Link
                    to="/app/send"
                    state={{ message: template.body }}
                    className={buttonClass({ variant: 'soft', size: 'sm' })}
                  >
                    <Send className="h-3.5 w-3.5" /> Gunakan
                  </Link>
                  <div className="ml-auto flex items-center gap-0.5">
                    <CopyButton value={template.body} className="px-2" />
                    <button
                      type="button"
                      onClick={() => openEdit(template)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white hover:text-ink-700 hover:shadow-sm"
                      title="Edit template"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(template)}
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white hover:text-rose-600 hover:shadow-sm"
                      title="Hapus template"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}

          <button
            type="button"
            onClick={openCreate}
            className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-ink-300 bg-white/40 text-ink-400 transition hover:border-brand-300 hover:bg-brand-50/30 hover:text-brand-600"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-current/20 bg-white shadow-sm">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-[12px] font-bold">Buat template baru</span>
          </button>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={FileText}
            title={search || category !== 'all' ? 'Template tidak ditemukan' : 'Belum ada template'}
            description={
              search || category !== 'all'
                ? 'Coba kata kunci atau kategori lain.'
                : 'Buat template untuk menyimpan pesan yang sering Anda gunakan.'
            }
            action={
              <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
                Buat template
              </Button>
            }
          />
        </Card>
      )}

      {formOpen ? (
        <TemplateFormModal
          open={formOpen}
          template={editing}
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
        title="Hapus template?"
        description={`Template "${deleteTarget?.name || ''}" akan dihapus permanen. Pesan yang sudah masuk antrean tidak terpengaruh.`}
        confirmLabel="Ya, hapus template"
      />
    </div>
  );
}