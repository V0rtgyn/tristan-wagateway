import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Megaphone,
  MessageCircle,
  Plus,
  Send,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api.js';
import {
  campaignMeta,
  chartDayLabel,
  cn,
  formatDate,
  formatDateLong,
  formatNumber,
  formatPhone,
  greeting,
  relativeTime,
  statusMeta,
  timeAgoShort,
} from '../lib/format.js';
import {
  Avatar,
  buttonClass,
  Callout,
  Card,
  EmptyState,
  ProgressBar,
  Skeleton,
  StatusBadge,
} from '../components/ui.jsx';

function StatCard({ icon: Icon, tone, label, value, hint, loading }) {
  if (loading) {
    return (
      <Card className="p-5">
        <div className="flex items-start justify-between">
          <div className="w-full space-y-2.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-20" />
          </div>
          <Skeleton className="h-10 w-10 rounded-xl" />
        </div>
        <Skeleton className="mt-4 h-3 w-32" />
      </Card>
    );
  }

  return (
    <Card className="group relative overflow-hidden p-5 transition hover:border-ink-300/80 hover:shadow-md hover:shadow-ink-900/[0.03]">
      <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-ink-50 opacity-0 transition group-hover:opacity-100" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold text-ink-500">{label}</p>
          <p className="mt-2 text-[27px] font-extrabold leading-none tracking-[-0.03em] text-ink-900">{value}</p>
        </div>
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset', tone)}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <div className="relative mt-3.5 flex items-center gap-1.5 text-[11px] leading-relaxed text-ink-500">{hint}</div>
    </Card>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 shadow-float">
      <p className="text-[10px] font-semibold text-ink-400">{formatDate(label)}</p>
      <div className="mt-1.5 space-y-1">
        {payload.map((item) => (
          <div key={item.dataKey} className="flex items-center justify-between gap-5 text-[11.5px]">
            <span className="flex items-center gap-1.5 text-ink-500">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: item.dataKey === 'sent' ? '#10b981' : '#f43f5e' }}
              />
              {item.dataKey === 'sent' ? 'Terkirim' : 'Gagal'}
            </span>
            <span className="font-bold text-ink-800">{formatNumber(item.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StatSkeletons() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <StatCard key={item} loading />
      ))}
    </div>
  );
}

export default function Overview() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['stats'],
    queryFn: api.stats,
    refetchInterval: 15000,
  });

  const { data: meData } = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 });
  const firstName = meData?.user?.name?.split(' ')[0] || 'Kak';
  const totals = data?.totals || {};
  const deviceSummary = data?.devices || {};
  const deviceTotals = { total: deviceSummary.total || 0, connected: deviceSummary.connected || 0 };
  const chart = data?.chart || [];
  const devices = deviceSummary.items || [];
  const campaigns = data?.campaigns || [];
  const recent = data?.recent || [];

  const upcomingCampaignNames = campaigns[0]?.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-400">
            <CalendarClock className="h-3.5 w-3.5" />
            {formatDateLong(new Date())}
            {isFetching && !isLoading ? (
              <span className="ml-1 flex items-center gap-1 text-[10px] text-ink-300">
                <span className="h-1 w-1 animate-pulse rounded-full bg-brand-500" /> memperbarui
              </span>
            ) : null}
          </div>
          <h1 className="mt-2 text-[26px] font-extrabold tracking-tight text-ink-950 sm:text-[30px]">
            {greeting()}, {firstName}
          </h1>
          <p className="mt-1 text-[13.5px] text-ink-500">
            Berikut ringkasan aktivitas WhatsApp bisnis Anda hari ini.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/app/devices" className={buttonClass({ variant: 'outline', size: 'md' })}>
            <Smartphone className="h-4 w-4" />
            Kelola perangkat
          </Link>
          <Link to="/app/send" className={buttonClass({ variant: 'brand', size: 'md' })}>
            <Send className="h-4 w-4" />
            Kirim pesan
          </Link>
        </div>
      </div>

      {isError ? (
        <Callout tone="rose" title="Gagal memuat ringkasan">
          <div className="flex flex-wrap items-center gap-3">
            Periksa koneksi ke server lalu coba lagi.
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-rose-600 ring-1 ring-rose-200"
            >
              Muat ulang
            </button>
          </div>
        </Callout>
      ) : null}

      {deviceTotals.total === 0 && !isLoading ? (
        <div className="relative overflow-hidden rounded-2xl border border-brand-200/70 bg-gradient-to-r from-brand-50 via-white to-white p-5">
          <div className="pointer-events-none absolute -right-6 -top-10 h-40 w-40 rounded-full bg-brand-100/60 blur-2xl" />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-sm">
                <Plus className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[14px] font-bold text-ink-900">Hubungkan WhatsApp pertama Anda</p>
                <p className="mt-0.5 text-[12px] text-ink-500">
                  Tambahkan perangkat lalu pindai QR untuk mulai mengirim pesan.
                </p>
              </div>
            </div>
            <Link to="/app/devices" className={buttonClass({ variant: 'brand', size: 'sm' })}>
              Tambah perangkat <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <StatSkeletons />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={MessageCircle}
            tone="bg-brand-50 text-brand-700 ring-brand-100"
            label="Total pesan terkirim"
            value={formatNumber(totals.sent)}
            hint={
              <>
                <span className="font-semibold text-brand-600">{formatNumber(totals.sent_this_month)}</span>
                kirim bulan ini
              </>
            }
          />
          <StatCard
            icon={CheckCircle2}
            tone="bg-sky-50 text-sky-700 ring-sky-100"
            label="Terkirim hari ini"
            value={formatNumber(totals.today_sent)}
            hint={
              totals.today_failed > 0 ? (
                <>
                  <XCircle className="h-3 w-3 text-rose-500" />
                  <span className="font-semibold text-rose-600">{formatNumber(totals.today_failed)}</span> gagal dikirim
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                  Tidak ada kegagalan pengiriman
                </>
              )
            }
          />
          <StatCard
            icon={Smartphone}
            tone="bg-violet-50 text-violet-700 ring-violet-100"
            label="Perangkat aktif"
            value={`${formatNumber(deviceTotals.connected)}/${formatNumber(deviceTotals.total)}`}
            hint={
              deviceTotals.connected > 0 ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Gateway siap menerima pesan
                </>
              ) : (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Hubungkan perangkat untuk mulai
                </>
              )
            }
          />
          <StatCard
            icon={Clock3}
            tone="bg-amber-50 text-amber-700 ring-amber-100"
            label="Antrean terjadwal"
            value={formatNumber(totals.scheduled)}
            hint={
              upcomingCampaignNames ? (
                <>
                  <Megaphone className="h-3 w-3" />
                  <span className="truncate">{upcomingCampaignNames}</span>
                </>
              ) : (
                'Tidak ada pesan dalam antrean'
              )
            }
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Card className="overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Aktivitas pesan</h2>
              <p className="mt-0.5 text-[11.5px] text-ink-400">7 hari terakhir</p>
            </div>
            <div className="flex items-center gap-3 pt-1 text-[10.5px] font-semibold text-ink-500">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Terkirim
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Gagal
              </span>
            </div>
          </div>
          <div className="px-2 pb-3 pt-4 sm:px-4">
            {isLoading ? (
              <Skeleton className="mx-3 h-[270px] rounded-xl" />
            ) : (
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="sentFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="failedFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#fb7185" stopOpacity={0.16} />
                        <stop offset="100%" stopColor="#fb7185" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeDasharray="3 5" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={chartDayLabel}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10.5, fill: 'var(--chart-tick)', fontWeight: 500 }}
                      dy={8}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                      width={34}
                      tick={{ fontSize: 10, fill: 'var(--chart-tick-muted)' }}
                    />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'var(--chart-cursor)', strokeDasharray: '4 4' }} />
                    <Area
                      type="monotone"
                      dataKey="failed"
                      stroke="#fb7185"
                      strokeWidth={1.8}
                      fill="url(#failedFill)"
                      dot={false}
                      activeDot={{ r: 3.5, strokeWidth: 2, stroke: 'var(--chart-dot)' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sent"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      fill="url(#sentFill)"
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--chart-dot)' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Status perangkat</h2>
                <p className="mt-0.5 text-[11.5px] text-ink-400">
                  {deviceTotals.connected || 0} dari {deviceTotals.total || 0} terhubung
                </p>
              </div>
              <Link
                to="/app/devices"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-700 hover:text-brand-800"
              >
                Kelola <ChevronRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="p-2.5">
              {isLoading ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-12 rounded-xl" />
                  <Skeleton className="h-12 rounded-xl" />
                </div>
              ) : devices.length ? (
                <div className="space-y-1">
                  {devices.slice(0, 3).map((device) => {
                    const meta = statusMeta(device.status === 'connected' ? 'sent' : device.status === 'connecting' ? 'scheduled' : 'canceled');
                    return (
                      <Link
                        key={device.id}
                        to="/app/devices"
                        className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-ink-25"
                      >
                        <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-50 text-ink-500 ring-1 ring-ink-100">
                          <Smartphone className="h-4 w-4" />
                          <span
                            className={cn(
                              'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                              device.status === 'connected'
                                ? 'bg-brand-500'
                                : device.status === 'connecting'
                                  ? 'bg-amber-500'
                                  : 'bg-ink-300',
                            )}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-bold text-ink-800">{device.name}</p>
                          <p className="truncate text-[10.5px] text-ink-400">
                            {device.phone ? formatPhone(device.phone) : 'Belum terhubung'}
                          </p>
                        </div>
                        <span className={cn('rounded-full px-2 py-0.5 text-[9.5px] font-bold ring-1 ring-inset', meta.className)}>
                          {device.status === 'connected' ? 'Aktif' : device.status === 'connecting' ? 'Proses' : 'Offline'}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={Smartphone}
                  title="Belum ada perangkat"
                  description="Tambahkan perangkat untuk mulai mengirim pesan."
                  className="py-8"
                  action={
                    <Link to="/app/devices" className={buttonClass({ variant: 'brand', size: 'sm' })}>
                      <Plus className="h-3.5 w-3.5" /> Tambah perangkat
                    </Link>
                  }
                />
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-ink-400" />
                <h2 className="text-[14px] font-bold tracking-tight text-ink-900">Siaran mendatang</h2>
              </div>
              <Link to="/app/broadcast" className="text-[11px] font-bold text-brand-700 hover:text-brand-800">
                Semua
              </Link>
            </div>
            <div className="p-3">
              {isLoading ? (
                <Skeleton className="h-20 rounded-xl" />
              ) : campaigns.length ? (
                <div className="space-y-2">
                  {campaigns.map((campaign) => {
                    const meta = campaignMeta(campaign.status);
                    return (
                      <Link
                        key={campaign.id}
                        to="/app/broadcast"
                        className="block rounded-xl border border-ink-100 p-3 transition hover:border-ink-200 hover:bg-ink-25"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-[12px] font-bold text-ink-800">{campaign.name}</p>
                          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ring-1 ring-inset', meta.className)}>
                            {meta.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[10px] text-ink-400">
                          <span>{formatNumber(campaign.total)} penerima · {campaign.device_name || 'Perangkat dihapus'}</span>
                          <span>{campaign.scheduled_at ? timeAgoShort(campaign.scheduled_at) : '—'}</span>
                        </div>
                        <ProgressBar
                          value={campaign.sent + campaign.failed}
                          max={campaign.total || 1}
                          className="mt-2"
                          barClassName={campaign.failed ? 'bg-amber-500' : undefined}
                        />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-xl bg-ink-25 px-3 py-3">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-white text-ink-400 ring-1 ring-ink-100">
                    <Megaphone className="h-4 w-4" />
                  </span>
                  <p className="text-[11px] text-ink-500">
                    Belum ada siaran terjadwal.{' '}
                    <Link to="/app/broadcast" className="font-bold text-brand-700">
                      Buat sekarang
                    </Link>
                  </p>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-[15px] font-bold tracking-tight text-ink-900">Pesan terbaru</h2>
            <p className="mt-0.5 text-[11.5px] text-ink-400">Termasuk pesan masuk dan pengiriman terakhir</p>
          </div>
          <Link
            to="/app/messages"
            className="inline-flex items-center gap-1 text-[11.5px] font-bold text-brand-700 hover:text-brand-800"
          >
            Lihat semua <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : recent.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-25/60 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-400">
                  <th className="px-5 py-3 sm:px-6">Penerima</th>
                  <th className="px-5 py-3">Pesan</th>
                  <th className="px-5 py-3">Perangkat</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right sm:px-6">Waktu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {recent.map((message) => (
                  <tr key={message.id} className="transition hover:bg-ink-25/60">
                    <td className="px-5 py-3 sm:px-6">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={message.to_name || message.to_jid} size="xs" />
                        <div className="min-w-0">
                          <p className="max-w-[150px] truncate text-[12px] font-semibold text-ink-800">
                            {message.to_name || formatPhone(message.to_jid?.split('@')[0])}
                          </p>
                          <p className="text-[10px] text-ink-400">
                            {message.direction === 'in' ? 'Pesan masuk' : 'Keluar'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[300px] px-5 py-3">
                      <p className="line-clamp-2 text-[11.5px] leading-relaxed text-ink-500">{message.body || '—'}</p>
                    </td>
                    <td className="px-5 py-3 text-[11.5px] text-ink-500">{message.device_name || '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={message.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-[10.5px] text-ink-400 sm:px-6">
                      {relativeTime(message.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={MessageCircle}
            title="Belum ada aktivitas pesan"
            description="Pesan keluar dan masuk akan muncul di sini."
            action={
              <Link to="/app/send" className={buttonClass({ variant: 'brand', size: 'sm' })}>
                Kirim pesan pertama
              </Link>
            }
          />
        )}
      </Card>
    </div>
  );
}