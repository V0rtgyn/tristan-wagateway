import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileUp,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatDate, formatNumber, formatPhone } from '../lib/format.js';
import {
  Avatar,
  Button,
  Callout,
  Card,
  ConfirmDialog,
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

function ContactFormModal({ open, contact, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    name: contact?.name || '',
    phone: contact?.phone || '',
    tags: contact?.tags || '',
  });
  const editing = Boolean(contact);

  const save = useMutation({
    mutationFn: () => (editing ? api.updateContact(contact.id, form) : api.createContact(form)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      toast.success(editing ? 'Kontak diperbarui.' : 'Kontak baru ditambahkan.');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const fields = save.error?.fields || {};

  const submit = (event) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Nama kontak minimal 2 karakter.');
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 8) {
      toast.error('Masukkan nomor WhatsApp yang valid.');
      return;
    }
    save.mutate(form);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit kontak' : 'Tambah kontak'}
      description="Kontak dapat dipakai saat mengirim pesan satuan maupun membuat siaran."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button variant="brand" type="submit" form="contact-form" loading={save.isPending}>
            {editing ? 'Simpan perubahan' : 'Tambah kontak'}
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={submit} className="space-y-4">
        <Field label="Nama lengkap" error={fields.name} required>
          <Input
            autoFocus
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="Budi Santoso"
          />
        </Field>
        <Field
          label="Nomor WhatsApp"
          hint="08xx atau 628xx"
          error={fields.phone}
          required
        >
          <Input
            type="tel"
            value={form.phone}
            onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
            placeholder="081234567890"
          />
        </Field>
        <Field label="Tag" hint="Pisahkan dengan koma, opsional">
          <Input
            value={form.tags}
            onChange={(event) => setForm((current) => ({ ...current, tags: event.target.value }))}
            placeholder="pelanggan, vip, leads"
          />
        </Field>
      </form>
    </Modal>
  );
}

function ImportModal({ open, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const fileInputRef = useRef(null);
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState(null);

  const importing = useMutation({
    mutationFn: () => api.importContacts({ csv }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      setResult(data);
      toast.success(`Impor selesai: ${data.imported} kontak ditambahkan.`);
      setCsv('');
      setFileName('');
    },
    onError: (error) => toast.error(error.message),
  });

  const sample = 'Budi Santoso,081234567890\nSiti Rahmawati,6281333334444';

  const close = () => {
    setResult(null);
    setFileName('');
    onClose();
  };

  const readFile = async (file) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Ukuran file maksimal 15 MB.');
      return;
    }
    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
      setResult(null);
    } catch {
      toast.error('Gagal membaca file. Pastikan file berformat CSV.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Impor kontak"
      description="Unggah file CSV Google Contacts, atau tempel data CSV/daftar nomor secara manual."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Tutup
          </Button>
          <Button
            variant="brand"
            leftIcon={Upload}
            onClick={() => importing.mutate()}
            loading={importing.isPending}
            disabled={!csv.trim()}
          >
            Impor kontak
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {result ? (
          <Callout tone="brand" title="Impor berhasil">
            {formatNumber(result.imported)} kontak baru ditambahkan.
            {result.skipped ? ` ${formatNumber(result.skipped)} nomor dilewati karena duplikat atau tidak valid.` : ''}
          </Callout>
        ) : null}

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            readFile(event.dataTransfer.files?.[0]);
          }}
          className={cn(
            'rounded-xl border border-dashed p-5 text-center transition',
            dragging ? 'border-brand-400 bg-brand-50/60' : 'border-ink-200 bg-ink-25',
          )}
        >
          <div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-white text-brand-600 ring-1 ring-ink-100">
            <FileUp className="h-5 w-5" />
          </div>
          <p className="mt-2.5 text-[11.5px] text-ink-600">
            Tarik file <span className="font-bold text-ink-800">CSV Google Contacts</span> ke sini, atau
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2.5"
            leftIcon={Upload}
            onClick={() => fileInputRef.current?.click()}
          >
            Pilih file CSV
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(event) => {
              readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          {fileName ? (
            <p className="mt-2 break-all text-[10.5px] text-ink-500">
              File terpilih: <span className="font-semibold text-ink-700">{fileName}</span>
            </p>
          ) : null}
        </div>

        <Field label="Data kontak" hint="Bisa juga tempel isi CSV langsung di sini">
          <Textarea
            rows={9}
            value={csv}
            onChange={(event) => setCsv(event.target.value)}
            placeholder={sample}
            className="font-mono text-[12px]"
          />
        </Field>

        <div className="rounded-xl border border-ink-100 bg-ink-25 p-3.5">
          <p className="text-[11px] font-bold text-ink-700">Format yang didukung</p>
          <ul className="mt-2 space-y-1 text-[10.5px] leading-relaxed text-ink-500">
            <li>
              <span className="font-semibold text-ink-700">Google Contacts (CSV)</span> — ekspor langsung dari Google
              Contacts, termasuk kolom <code className="rounded bg-white px-1 font-mono text-[9.5px] ring-1 ring-ink-100">Given Name</code>,{' '}
              <code className="rounded bg-white px-1 font-mono text-[9.5px] ring-1 ring-ink-100">Phone 1 - Value</code>, dan seterusnya.
            </li>
            <li>
              <code className="rounded bg-white px-1 font-mono text-[9.5px] ring-1 ring-ink-100">Nama, Nomor</code>{' '}
              — satu kontak per baris. Pemisah koma, titik koma, atau tab didukung.
            </li>
            <li>
              Nomor saja juga bisa. Nama akan diisi otomatis dari nomor. Nomor lokal 08xx otomatis dikonversi ke format
              628xx. Maksimal 5.000 baris per impor.
            </li>
          </ul>
          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setCsv(sample);
                setFileName('');
              }}
              className="inline-flex items-center gap-1 text-[10.5px] font-bold text-brand-700 hover:text-brand-800"
            >
              <Download className="h-3 w-3" /> Gunakan contoh data
            </button>
            <a
              href="https://contacts.google.com"
              target="_blank"
              rel="noreferrer"
              className="text-[10.5px] font-bold text-ink-500 hover:text-ink-700"
            >
              Ekspor dari Google Contacts →
            </a>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function Contacts() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['contacts'],
    queryFn: () => api.contacts({ limit: 1000 }),
  });
  const contacts = data?.items || [];

  const allTags = useMemo(() => {
    const tags = new Set();
    for (const contact of contacts) {
      if (!contact.tags) continue;
      for (const item of contact.tags.split(',')) {
        const trimmed = item.trim();
        if (trimmed) tags.add(trimmed);
      }
    }
    return [...tags].sort((a, b) => a.localeCompare(b));
  }, [contacts]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return contacts.filter((contact) => {
      const matchTag =
        tag === 'all' ||
        (contact.tags || '')
          .split(',')
          .map((item) => item.trim())
          .includes(tag);
      const matchSearch =
        !term || contact.name.toLowerCase().includes(term) || (digits && contact.phone.includes(digits));
      return matchTag && matchSearch;
    });
  }, [contacts, search, tag]);

  const remove = useMutation({
    mutationFn: () => api.deleteContact(deleteTarget.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contacts'] });
      toast.success('Kontak dihapus.');
      setDeleteTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (contact) => {
    setEditing(contact);
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kontak"
        description="Buku alamat pelanggan dan leads. Gunakan tag untuk mengelompokkan audiens siaran."
        actions={
          <>
            <Button variant="outline" leftIcon={Upload} onClick={() => setImportOpen(true)}>
              Impor
            </Button>
            <Button variant="brand" leftIcon={UserPlus} onClick={openCreate}>
              Tambah kontak
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nama atau nomor..."
                className="w-full pl-10 pr-9 lg:w-72"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                  aria-label="Bersihkan pencarian"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTag('all')}
                className={cn(
                  'rounded-full px-3 py-1.5 text-[10.5px] font-semibold transition',
                  tag === 'all'
                    ? 'bg-ink-900 text-white'
                    : 'border border-ink-200 bg-white text-ink-500 hover:bg-ink-50',
                )}
              >
                Semua tag
              </button>
              {allTags.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setTag(item)}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-[10.5px] font-semibold transition',
                    tag === item
                      ? 'bg-ink-900 text-white'
                      : 'border border-ink-200 bg-white text-ink-500 hover:bg-ink-50',
                  )}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : filtered.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                    <th className="px-5 py-3 sm:px-6">Kontak</th>
                    <th className="px-4 py-3">Nomor WhatsApp</th>
                    <th className="px-4 py-3">Tag</th>
                    <th className="px-4 py-3">Ditambahkan</th>
                    <th className="px-5 py-3 text-right sm:px-6">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {filtered.map((contact) => (
                    <tr key={contact.id} className="transition hover:bg-ink-25/60">
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={contact.name} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-bold text-ink-800">{contact.name}</p>
                            <p className="text-[10px] text-ink-400">Kontak tersimpan</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-mono text-[11.5px] text-ink-600">{formatPhone(contact.phone)}</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex max-w-[220px] flex-wrap gap-1">
                          {(contact.tags || '')
                            .split(',')
                            .map((item) => item.trim())
                            .filter(Boolean)
                            .map((item) => (
                              <span
                                key={item}
                                className="rounded-full bg-ink-100 px-2 py-0.5 text-[9.5px] font-semibold text-ink-500"
                              >
                                {item}
                              </span>
                            ))}
                          {!contact.tags ? <span className="text-[10.5px] text-ink-300">—</span> : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[10.5px] text-ink-400">
                        {formatDate(contact.created_at)}
                      </td>
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center justify-end gap-0.5">
                          <Link
                            to="/app/send"
                            state={{ targets: contact.phone }}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-brand-50 hover:text-brand-600"
                            title="Kirim pesan"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(contact)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                            title="Edit kontak"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(contact)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-rose-50 hover:text-rose-600"
                            title="Hapus kontak"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-ink-100 bg-ink-25/40 px-5 py-3 text-[11px] text-ink-400 sm:px-6">
              <span>
                Menampilkan <strong className="font-bold text-ink-600">{formatNumber(filtered.length)}</strong> dari{' '}
                <strong className="font-bold text-ink-600">{formatNumber(contacts.length)}</strong> kontak
              </span>
              <Link to="/app/broadcast" className="font-bold text-brand-700 hover:text-brand-800">
                Buat siaran dari kontak
              </Link>
            </div>
          </>
        ) : (
          <EmptyState
            icon={Users}
            title={search || tag !== 'all' ? 'Kontak tidak ditemukan' : 'Belum ada kontak'}
            description={
              search || tag !== 'all'
                ? 'Coba kata kunci atau tag lain.'
                : 'Tambahkan kontak satu per satu, atau impor daftar pelanggan Anda sekaligus.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button variant="brand" leftIcon={Plus} onClick={openCreate}>
                  Tambah kontak
                </Button>
                <Button variant="outline" leftIcon={Upload} onClick={() => setImportOpen(true)}>
                  Impor kontak
                </Button>
              </div>
            }
          />
        )}
      </Card>

      <Callout tone="slate">
        Data kontak hanya dapat dilihat oleh akun Anda. Nomor dinormalisasi ke format internasional sebelum disimpan
        sehingga siap dipakai untuk pengiriman dan siaran.
      </Callout>

      {formOpen ? (
        <ContactFormModal
          open={formOpen}
          contact={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      ) : null}

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        title="Hapus kontak?"
        description={`Kontak "${deleteTarget?.name || ''}" akan dihapus dari buku alamat. Riwayat pesan tetap tersimpan.`}
        confirmLabel="Ya, hapus kontak"
      />
    </div>
  );
}