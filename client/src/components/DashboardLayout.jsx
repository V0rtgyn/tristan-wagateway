import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  ChevronDown,
  Code2,
  CreditCard,
  Crown,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Send,
  Settings,
  ShieldAlert,
  Smartphone,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, connectionMeta } from '../lib/format.js';
import { Avatar, Button, useToast } from './ui.jsx';
import { Logo } from './Logo.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const navigation = [
  {
    section: 'Owner',
    ownerOnly: true,
    items: [{ to: '/app/owner', label: 'Panel Owner', icon: Crown, end: true }],
  },
  {
    section: 'Utama',
    items: [
      { to: '/app', label: 'Ringkasan', icon: LayoutDashboard, end: true },
      { to: '/app/billing', label: 'Paket & Pembayaran', icon: CreditCard },
      { to: '/app/devices', label: 'Perangkat', icon: Smartphone },
    ],
  },
  {
    section: 'Pesan',
    items: [
      { to: '/app/send', label: 'Kirim Pesan', icon: Send },
      { to: '/app/broadcast', label: 'Siaran', icon: Megaphone },
      { to: '/app/messages', label: 'Kotak Pesan', icon: MessageSquare },
      { to: '/app/templates', label: 'Template', icon: FileText },
      { to: '/app/contacts', label: 'Kontak', icon: Users },
    ],
  },
  {
    section: 'Otomasi',
    items: [
      { to: '/app/autoreply', label: 'Auto Reply', icon: Bot },
      { to: '/app/api', label: 'Dokumentasi API', icon: Code2 },
    ],
  },
];

const pageTitles = {
  '/app': 'Ringkasan',
  '/app/owner': 'Panel Owner',
  '/app/devices': 'Perangkat',
  '/app/send': 'Kirim Pesan',
  '/app/broadcast': 'Siaran',
  '/app/messages': 'Kotak Pesan',
  '/app/templates': 'Template',
  '/app/contacts': 'Kontak',
  '/app/autoreply': 'Auto Reply',
  '/app/api': 'Dokumentasi API',
  '/app/billing': 'Paket & Pembayaran',
  '/app/settings': 'Pengaturan',
};

function SidebarContent({ onNavigate, mobile = false, user }) {
  const location = useLocation();
  const isAdmin = Boolean(user?.is_admin);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.06] px-5">
        <Link to="/app" onClick={onNavigate} className="rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30">
          <Logo onDark subtitle />
        </Link>
        {mobile ? (
          <button
            type="button"
            onClick={onNavigate}
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-5">
        {navigation
          .filter((group) => !group.ownerOnly || isAdmin)
          .map((group) => (
          <div key={group.section} className="mb-5 last:mb-0">
            <p className="mb-2 px-3 text-[9px] font-bold uppercase tracking-[0.18em] text-ink-500">
              {group.section}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.end
                  ? location.pathname === item.to
                  : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={cn(
                      'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors',
                      active
                        ? 'bg-white/[0.08] text-white'
                        : 'text-ink-400 hover:bg-white/[0.05] hover:text-ink-100',
                    )}
                  >
                    {active ? (
                      <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-400" />
                    ) : null}
                    <Icon
                      className={cn(
                        'h-[17px] w-[17px] shrink-0 transition-colors',
                        active ? 'text-brand-400' : 'text-ink-500 group-hover:text-ink-300',
                      )}
                      strokeWidth={2}
                    />
                    <span className="flex-1">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}

        <div className="mt-1 border-t border-white/[0.06] pt-4">
          <NavLink
            to="/app/settings"
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors',
                isActive
                  ? 'bg-white/[0.08] text-white'
                  : 'text-ink-400 hover:bg-white/[0.05] hover:text-ink-100',
              )
            }
          >
            <Settings
              className={cn(
                'h-[17px] w-[17px] shrink-0 transition-colors',
                location.pathname === '/app/settings'
                  ? 'text-brand-400'
                  : 'text-ink-500 group-hover:text-ink-300',
              )}
              strokeWidth={2}
            />
            Pengaturan
          </NavLink>
        </div>
      </nav>

      <div className="shrink-0 space-y-3 px-3 pb-4">
        <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-gradient-to-br from-brand-500/[0.13] to-white/[0.02] p-4">
          <div className="absolute -right-5 -top-6 h-20 w-20 rounded-full bg-brand-500/20 blur-2xl" />
          <div className="relative">
            <span className="mb-2 grid h-8 w-8 place-items-center rounded-lg bg-white/[0.08] text-brand-300">
              <LifeBuoy className="h-4 w-4" />
            </span>
            <p className="text-[12.5px] font-bold text-white">Butuh bantuan?</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-400">
              Pelajari cara menghubungkan perangkat dan memakai API.
            </p>
            <Link
              to="/app/api"
              onClick={onNavigate}
              className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-brand-300 hover:text-brand-200"
            >
              Buka dokumentasi <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
        <div className="flex items-center justify-between px-2">
          <span className="text-[10px] font-semibold text-ink-600">Tristan Gateway</span>
          <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-ink-500">
            v1.0
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DashboardLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: meData } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    staleTime: 60_000,
  });
  const user = meData?.user;

  const { data: deviceData } = useQuery({
    queryKey: ['devices'],
    queryFn: api.devices,
    staleTime: 15_000,
    refetchInterval: 20_000,
  });
  const devices = deviceData?.items || [];
  const connectedCount = devices.filter((device) => device.status === 'connected').length;
  const gatewayMeta = connectionMeta(connectedCount > 0 ? 'connected' : 'disconnected');

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      queryClient.clear();
      navigate('/');
      toast.success('Anda telah keluar dari akun.');
    },
    onError: (error) => toast.error(error.message),
  });

  useEffect(() => {
    setMobileOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const currentTitle = pageTitles[location.pathname] || 'Dashboard';

  return (
    <div className="min-h-screen bg-ink-50">
      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-ink-950/55 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Tutup menu navigasi"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-[264px] bg-ink-950 shadow-2xl transition-transform duration-300 lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-brand-500/[0.06] to-transparent" />
        <SidebarContent onNavigate={() => setMobileOpen(false)} mobile user={user} />
      </aside>

      <div className="min-h-screen lg:pl-[264px]">
        <header className="sticky top-0 z-30 border-b border-ink-200/70 bg-white/85 backdrop-blur-xl">
          <div className="flex h-[68px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-ink-200 bg-white text-ink-600 transition hover:bg-ink-50 lg:hidden"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <p className="hidden text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400 sm:block">
                  Tristan Workspace
                </p>
                <h2 className="truncate text-[15px] font-bold text-ink-800">{currentTitle}</h2>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/app/devices"
                className={cn(
                  'hidden items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold ring-1 ring-inset transition hover:opacity-80 sm:inline-flex',
                  gatewayMeta.className,
                )}
              >
                <span className={cn('relative flex h-1.5 w-1.5')}>
                  <span className={cn('absolute inline-flex h-full w-full rounded-full', gatewayMeta.dot)} />
                  {connectedCount > 0 ? (
                    <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-50', gatewayMeta.dot)} />
                  ) : null}
                </span>
                {connectedCount > 0 ? `${connectedCount} perangkat aktif` : 'Belum terhubung'}
              </Link>

              <Link
                to="/app/api"
                className="hidden h-9 items-center gap-2 rounded-lg px-3 text-[12px] font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-ink-800 md:inline-flex"
              >
                <BookOpen className="h-4 w-4" />
                Docs
              </Link>

              <ThemeToggle />

              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((open) => !open)}
                  className="flex items-center gap-2 rounded-lg p-1 pr-1.5 transition hover:bg-ink-100"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                >
                  <Avatar name={user?.name || 'Tristan User'} size="sm" />
                  <span className="hidden max-w-[120px] truncate text-[12.5px] font-semibold text-ink-700 md:block">
                    {user?.name || 'Pengguna'}
                  </span>
                  <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 md:block" />
                </button>

                {profileOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-[calc(100%+8px)] w-60 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-float animate-toast"
                  >
                    <div className="border-b border-ink-100 px-4 py-3">
                      <p className="truncate text-[13px] font-bold text-ink-900">{user?.name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-ink-500">{user?.email}</p>
                    </div>
                    <div className="p-1.5">
                      {user?.is_admin ? (
                        <Link
                          to="/app/owner"
                          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-ink-600 transition hover:bg-ink-50 hover:text-ink-900"
                          role="menuitem"
                        >
                          <Crown className="h-4 w-4 text-amber-500" />
                          Panel Owner
                        </Link>
                      ) : null}
                      <Link
                        to="/app/settings"
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-ink-600 transition hover:bg-ink-50 hover:text-ink-900"
                        role="menuitem"
                      >
                        <UserRound className="h-4 w-4 text-ink-400" />
                        Profil & pengaturan
                      </Link>
                      <Link
                        to="/app/api"
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-ink-600 transition hover:bg-ink-50 hover:text-ink-900"
                        role="menuitem"
                      >
                        <Code2 className="h-4 w-4 text-ink-400" />
                        Dokumentasi API
                      </Link>
                    </div>
                    <div className="border-t border-ink-100 p-1.5">
                      <button
                        type="button"
                        onClick={() => logout.mutate()}
                        disabled={logout.isPending}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-rose-600 transition hover:bg-rose-50"
                        role="menuitem"
                      >
                        <LogOut className="h-4 w-4" />
                        {logout.isPending ? 'Keluar...' : 'Keluar'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {user?.is_admin && !user?.twofa_enabled ? (
            <div className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                Akun admin wajib mengaktifkan 2FA. Fitur dasbor akan terkunci sampai 2FA aktif.
              </span>
              <Link
                to="/app/settings"
                className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-amber-700"
              >
                Aktifkan 2FA
              </Link>
            </div>
          ) : null}
          <div key={location.pathname} className="animate-page">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}