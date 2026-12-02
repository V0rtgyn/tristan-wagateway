import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Search, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, formatPhone } from '../lib/format.js';
import { Avatar, Button, EmptyState, Input, Modal, Skeleton } from './ui.jsx';

export default function ContactPicker({ open, onClose, onSelect, selectedPhones = [] }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(new Set());

  const { data, isLoading } = useQuery({
    queryKey: ['contacts', 'picker'],
    queryFn: () => api.contacts({ limit: 1000 }),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelected(new Set(selectedPhones));
  }, [open]);

  const contacts = data?.items || [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return contacts;
    const digits = term.replace(/\D/g, '');
    return contacts.filter(
      (contact) =>
        contact.name.toLowerCase().includes(term) ||
        (digits && contact.phone.includes(digits)),
    );
  }, [contacts, search]);

  const toggle = (contact) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(contact.phone)) next.delete(contact.phone);
      else next.add(contact.phone);
      return next;
    });
  };

  const confirm = () => {
    const chosen = contacts.filter((contact) => selected.has(contact.phone));
    onSelect?.(chosen);
    onClose?.();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pilih kontak"
      description="Pilih satu atau beberapa kontak untuk menambahkan nomornya ke tujuan."
      size="md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button variant="brand" onClick={confirm} disabled={!selected.size}>
            Tambahkan {selected.size ? `(${selected.size})` : ''}
          </Button>
        </>
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <Input
          autoFocus
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nama atau nomor..."
          className="pl-10"
        />
      </div>

      <div className="scroll-thin mt-3 max-h-[380px] space-y-1 overflow-y-auto pr-1">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : filtered.length ? (
          filtered.map((contact) => {
            const active = selected.has(contact.phone);
            return (
              <button
                key={contact.id}
                type="button"
                onClick={() => toggle(contact)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition',
                  active
                    ? 'border-brand-200 bg-brand-50/70'
                    : 'border-transparent hover:border-ink-100 hover:bg-ink-25',
                )}
              >
                <span
                  className={cn(
                    'grid h-5 w-5 shrink-0 place-items-center rounded-md border transition',
                    active ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300 bg-white',
                  )}
                >
                  {active ? <Check className="h-3 w-3" /> : null}
                </span>
                <Avatar name={contact.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-bold text-ink-800">{contact.name}</p>
                  <p className="text-[10.5px] text-ink-400">{formatPhone(contact.phone)}</p>
                </div>
                {contact.tags ? (
                  <span className="hidden shrink-0 rounded-full bg-ink-100 px-2 py-0.5 text-[9px] font-semibold text-ink-500 sm:block">
                    {contact.tags.split(',')[0]}
                  </span>
                ) : null}
              </button>
            );
          })
        ) : (
          <EmptyState
            icon={Users}
            title={search ? 'Kontak tidak ditemukan' : 'Belum ada kontak'}
            description={search ? 'Coba kata kunci lain.' : 'Tambahkan kontak terlebih dahulu dari menu Kontak.'}
            className="py-8"
          />
        )}
      </div>

      {filtered.length ? (
        <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-3 text-[11px] text-ink-400">
          <span>
            {filtered.length} kontak · {selected.size} dipilih
          </span>
          {filtered.length ? (
            <button
              type="button"
              onClick={() => setSelected(new Set(filtered.map((contact) => contact.phone)))}
              className="font-bold text-brand-700 hover:text-brand-800"
            >
              Pilih semua
            </button>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}