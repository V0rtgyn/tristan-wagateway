import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Image as ImageIcon,
  Inbox,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api.js';
import {
  cn,
  formatDateTime,
  formatNumber,
  formatPhone,
  formatTime,
  relativeTime,
} from '../lib/format.js';
import {
  Avatar,
  Button,
  Callout,
  Card,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  StatusBadge,
  buttonClass,
  useToast,
} from '../components/ui.jsx';

const statusOptions = [
  { value: 'all', label: 'Semua status' },
  { value: 'scheduled', label: 'Terjadwal' },
  { value: 'sent', label: 'Terkirim' },
  { value: 'delivered', label: 'Diterima' },
  { value: 'read', label: 'Dibaca' },
  { value: 'failed', label: 'Gagal' },
  { value: 'canceled', label: 'Dibatalkan' },
  { value: 'received', label: 'Pesan masuk' },
];

const directionTabs = [
  { value: 'all', label: 'Semua' },
  { value: 'out', label: 'Keluar' },
  { value: 'in', label: 'Masuk' },
];

function MessageDetail({ message, open, onClose, onRetry, onCancel, retrying, canceling }) {
  if (!message) return null;
  const isOutbound = message.direction !== 'in';
  const canRetry = message.status === 'failed' && isOutbound;
  const canCancel = ['scheduled', 'pending'].includes(message.status) && isOutbound;
  const recipient = message.to_name || formatPhone(message.to_jid?.split('@')[0]);
  const isGroup = String(message.to_jid || '').endsWith('@g.us');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Detail pesan"
      description={`Dibuat ${formatDateTime(message.created_at)}`}
      size="lg"
      footer={
        <>
          {canCancel ? (
            <Button variant="outline" leftIcon={XCircle} onClick={onCancel} loading={canceling}>
              Batalkan pesan
            </Button>
          ) : null}
          {canRetry ? (
            <Button variant="brand" leftIcon={RotateCcw} onClick={onRetry} loading={retrying}>
              Kirim ulang
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-ink-100 bg-ink-25 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                isOutbound ? 'bg-brand-50 text-brand-600' : 'bg-violet-50 text-violet-600',
              )}
            >
              {isOutbound ? <Send className="h-[18px] w-[18px]" /> : <Inbox className="h-[18px] w-[18px]" />}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-bold text-ink-900">{recipient}</p>
              <p className="mt-0.5 truncate font-mono text-[10.5px] text-ink-400">{message.to_jid}</p>
              {isGroup ? (
                <span className="mt-1 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[9px] font-bold text-sky-700 ring-1 ring-inset ring-sky-200/60">
                  Grup WhatsApp
                </span>
              ) : null}
            </div>
          </div>
          <StatusBadge status={message.status} />
        </div>

        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
            {isOutbound ? 'Isi pesan keluar' : 'Isi pesan masuk'}
          </p>
          <div
            className={cn(
              'rounded-2xl border p-4',
              isOutbound ? 'border-brand-100 bg-brand-50/50' : 'border-violet-100 bg-violet-50/40',
            )}
          >
            {message.type !== 'text' ? (
              <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-ink-500">
                <ImageIcon className="h-3.5 w-3.5" />
                Media · {message.type}
                {message.media_url ? (
                  <a
                    href={message.media_url}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto font-bold text-brand-700 hover:text-brand-800"
                  >
                    Buka media
                  </a>
                ) : null}
              </div>
            ) : null}
            <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink-700">
              {message.body || <span className="italic text-ink-400">Tidak ada teks pesan.</span>}
            </p>
            <div className="mt-2 flex items-center justify-between text-[10px] text-ink-400">
              <span>{formatTime(message.sent_at || message.created_at)} WIB</span>
              <span className="capitalize">{message.type}</span>
            </div>
          </div>
        </div>

        {message.error ? (
          <Callout tone="rose" title="Pesan gagal dikirim">
            {message.error}
          </Callout>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            ['Perangkat', message.device_name || 'Perangkat dihapus', Smartphone],
            ['Kampanye', message.campaign_name || 'Pengiriman langsung', Send],
            ['Waktu dibuat', formatDateTime(message.created_at), Clock3],
            ['Jadwal kirim', message.scheduled_at ? formatDateTime(message.scheduled_at) : '—', CalendarClock],
            ['Waktu terkirim', message.sent_at ? formatDateTime(message.sent_at) : '—', ArrowUpRight],
            ['ID pesan', message.id, null],
          ].map(([label, value, Icon]) => (
            <div key={label} className="min-w-0 rounded-xl border border-ink-100 px-3.5 py-3">
              <p className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-400">
                {Icon ? <Icon className="h-3 w-3" /> : null}
                {label}
              </p>
              <p className="mt-1 truncate font-mono text-[11.5px] font-semibold text-ink-700" title={value}>
                {value}
              </p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-ink-100 pt-3">
          <span className="text-[10.5px] text-ink-400">Data pesan disimpan untuk audit pengiriman.</span>
          <CopyButton value={message.id} label="Salin ID" />
        </div>
      </div>
    </Modal>
  );
}

export default function Messages() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [direction, setDirection] = useState('all');
  const [status, setStatus] = useState('all');
  const [deviceId, setDeviceId] = useState('all');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const { data: devicesData } = useQuery({ queryKey: ['devices'], queryFn: api.devices });
  const devices = devicesData?.items || [];

  const params = useMemo(
    () => ({
      page,
      limit: 25,
      ...(direction !== 'all' ? { direction } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(deviceId !== 'all' ? { device_id: deviceId } : {}),
      ...(search ? { q: search } : {}),
    }),
    [page, direction, status, deviceId, search],
  );

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['messages', params],
    queryFn: () => api.messages(params),
    placeholderData: (previous) => previous,
    refetchInterval: 15_000,
  });

  const items = data?.items || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useEffect(() => {
    setPage(1);
  }, [direction, status, deviceId, search]);

  const retry = useMutation({
    mutationFn: (id) => api.retryMessage(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast.success('Pesan dijadwalkan ulang untuk dikirim.');
      setDetail(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const cancel = useMutation({
    mutationFn: (id) => api.cancelMessage(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      toast.success('Pesan dibatalkan.');
      setDetail(null);
      setCancelTarget(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const submitSearch = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
  };

  const clearFilters = () => {
    setDirection('all');
    setStatus('all');
    setDeviceId('all');
    setSearch('');
    setSearchInput('');
    setPage(1);
  };

  const hasFilters = direction !== 'all' || status !== 'all' || deviceId !== 'all' || Boolean(search);
  const detailItem = detail ? items.find((item) => item.id === detail) || null : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kotak Pesan"
        description="Pantau semua pesan keluar dan masuk dari seluruh perangkat. Cari, filter, dan kirim ulang pesan yang gagal."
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
            <Link to="/app/send" className={buttonClass({ variant: 'brand', size: 'md' })}>
              <Send className="h-4 w-4" />
              Kirim pesan
            </Link>
          </>
        }
      />

      <Card className="overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex rounded-xl border border-ink-200 bg-ink-50 p-1">
              {directionTabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setDirection(tab.value)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[11.5px] font-semibold transition',
                    direction === tab.value
                      ? 'bg-white text-ink-900 shadow-sm'
                      : 'text-ink-500 hover:text-ink-700',
                  )}
                >
                  {tab.value === 'in' ? <ArrowDownLeft className="h-3.5 w-3.5" /> : null}
                  {tab.value === 'out' ? <ArrowUpRight className="h-3.5 w-3.5" /> : null}
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <form onSubmit={submitSearch} className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Cari nomor atau isi pesan..."
                  className="w-full pl-10 pr-9 sm:w-64"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearch('');
                    }}
                    className="absolute right-2.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                    aria-label="Bersihkan pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </form>
              <Select value={status} onChange={(event) => setStatus(event.target.value)} className="sm:w-44">
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Select value={deviceId} onChange={(event) => setDeviceId(event.target.value)} className="sm:w-44">
                <option value="all">Semua perangkat</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {hasFilters ? (
            <div className="mt-2.5 flex items-center gap-2 text-[10.5px] text-ink-400">
              <span>Filter aktif</span>
              <button
                type="button"
                onClick={clearFilters}
                className="font-bold text-brand-700 hover:text-brand-800"
              >
                Reset semua
              </button>
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-5 py-3 sm:px-6">Tujuan</th>
                  <th className="px-4 py-3">Pesan</th>
                  <th className="px-4 py-3">Perangkat</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-5 py-3 text-right sm:px-6">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {items.map((message) => {
                  const isOutbound = message.direction !== 'in';
                  const recipient = message.to_name || formatPhone(message.to_jid?.split('@')[0]);
                  return (
                    <tr
                      key={message.id}
                      className="cursor-pointer transition hover:bg-ink-25/60"
                      onClick={() => setDetail(message.id)}
                    >
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center gap-2.5">
                          <div className="relative">
                            <Avatar name={message.to_name || message.to_jid} size="sm" />
                            <span
                              className={cn(
                                'absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full border-2 border-white text-white',
                                isOutbound ? 'bg-brand-500' : 'bg-violet-500',
                              )}
                            >
                              {isOutbound ? (
                                <ArrowUpRight className="h-2 w-2" />
                              ) : (
                                <ArrowDownLeft className="h-2 w-2" />
                              )}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-[180px] truncate text-[12.5px] font-bold text-ink-800">{recipient}</p>
                            <p className="text-[10px] text-ink-400">
                              {isOutbound ? 'Pesan keluar' : 'Pesan masuk'}
                              {message.campaign_name ? ` · ${message.campaign_name}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[320px] px-4 py-3.5">
                        <p className="line-clamp-2 text-[11.5px] leading-relaxed text-ink-500">
                          {message.body || <span className="italic text-ink-300">Media tanpa teks</span>}
                        </p>
                        {message.type !== 'text' ? (
                          <span className="mt-1 inline-flex items-center gap-1 rounded bg-ink-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-ink-500">
                            <ImageIcon className="h-2.5 w-2.5" /> {message.type}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="max-w-[140px] truncate text-[11.5px] font-semibold text-ink-600">
                          {message.device_name || '—'}
                        </p>
                        {message.device_phone ? (
                          <p className="text-[10px] text-ink-400">{formatPhone(message.device_phone)}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={message.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="text-[11px] font-semibold text-ink-500">
                          {relativeTime(message.sent_at || message.scheduled_at || message.created_at)}
                        </p>
                        <p className="mt-0.5 text-[10px] text-ink-400">
                          {formatTime(message.sent_at || message.created_at)} WIB
                        </p>
                      </td>
                      <td className="px-5 py-3.5 sm:px-6">
                        <div className="flex items-center justify-end gap-1">
                          {message.status === 'failed' && isOutbound ? (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                retry.mutate(message.id);
                              }}
                              className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-brand-50 hover:text-brand-600"
                              title="Kirim ulang"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setDetail(message.id);
                            }}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-ink-700"
                            title="Lihat detail"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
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
            icon={MessageSquare}
            title={hasFilters ? 'Tidak ada pesan yang cocok' : 'Belum ada pesan'}
            description={
              hasFilters
                ? 'Coba ubah filter status, perangkat, atau kata kunci pencarian.'
                : 'Pesan keluar dan masuk akan muncul di sini setelah Anda mulai mengirim.'
            }
            action={
              hasFilters ? (
                <Button variant="outline" onClick={clearFilters}>
                  Reset filter
                </Button>
              ) : (
                <Link to="/app/send" className={buttonClass({ variant: 'brand', size: 'sm' })}>
                  <Send className="h-3.5 w-3.5" /> Kirim pesan pertama
                </Link>
              )
            }
          />
        )}

        {!isLoading && items.length ? (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-ink-100 bg-ink-25/40 px-5 py-3 sm:flex-row sm:px-6">
            <p className="text-[11px] text-ink-400">
              Menampilkan <strong className="font-bold text-ink-600">{(page - 1) * 25 + 1}</strong>–
              <strong className="font-bold text-ink-600">{Math.min(page * 25, total)}</strong> dari{' '}
              <strong className="font-bold text-ink-600">{formatNumber(total)}</strong> pesan
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={page <= 1}
                className="grid h-8 w-8 place-items-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[72px] text-center text-[11px] font-semibold text-ink-600">
                {page} / {pages}
              </span>
              <button
                type="button"
                onClick={() => setPage((value) => Math.min(pages, value + 1))}
                disabled={page >= pages}
                className="grid h-8 w-8 place-items-center rounded-lg border border-ink-200 bg-white text-ink-500 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </Card>

      <MessageDetail
        message={detailItem}
        open={Boolean(detailItem)}
        onClose={() => setDetail(null)}
        onRetry={() => retry.mutate(detailItem.id)}
        onCancel={() => setCancelTarget(detailItem)}
        retrying={retry.isPending}
        canceling={cancel.isPending}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancel.mutate(cancelTarget.id)}
        loading={cancel.isPending}
        title="Batalkan pesan?"
        description="Pesan yang dijadwalkan akan dibatalkan dan tidak dikirim. Tindakan ini tidak dapat diurungkan."
        confirmLabel="Ya, batalkan pesan"
      />
    </div>
  );
}