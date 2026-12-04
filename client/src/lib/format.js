export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(Number(value) || 0);
}

const CURRENCY_FORMAT = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function formatCurrency(value) {
  return CURRENCY_FORMAT.format(Number(value) || 0);
}

export function formatCurrencyShort(value) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${(abs / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  }
  return `${sign}Rp${abs}`;
}

const DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

const DATE_LONG_FORMAT = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

const TIME_FORMAT = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Jakarta',
});

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FORMAT.format(date);
}

export function formatDateLong(value = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_LONG_FORMAT.format(date);
}

export function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return TIME_FORMAT.format(date);
}

export function formatDateTime(value) {
  if (!value) return '—';
  return `${formatDate(value)} · ${formatTime(value)} WIB`;
}

export function isSameDay(a, b) {
  const first = new Date(a);
  const second = new Date(b);
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

export function relativeTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const formatter = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' });

  if (abs < 45 * 1000) return diff < 0 ? 'baru saja' : 'dalam hitungan detik';
  if (abs < 60 * 60 * 1000) return formatter.format(Math.round(diff / (60 * 1000)), 'minute');
  if (abs < 24 * 60 * 60 * 1000) return formatter.format(Math.round(diff / (60 * 60 * 1000)), 'hour');
  if (abs < 7 * 24 * 60 * 60 * 1000) {
    return formatter.format(Math.round(diff / (24 * 60 * 60 * 1000)), 'day');
  }
  return formatDateTime(date);
}

export function formatPhone(phone) {
  if (!phone) return '—';
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return '—';
  if (!digits.startsWith('62')) return `+${digits}`;
  const rest = digits.slice(2);
  if (rest.length <= 3) return `+62 ${rest}`;
  const first = rest.slice(0, 3);
  const middle = rest.slice(3, 7);
  const last = rest.slice(7);
  return `+62 ${first}${middle ? `-${middle}` : ''}${last ? `-${last}` : ''}`;
}

export function phoneFromJid(jid) {
  if (!jid) return '';
  return String(jid).split('@')[0].split(':')[0];
}

export function initials(name) {
  if (!name) return '?';
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function truncate(value, length = 60) {
  const text = String(value || '');
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}

export function statusMeta(status) {
  const map = {
    sent: {
      label: 'Terkirim',
      className: 'bg-brand-50 text-brand-700 ring-brand-600/15',
      dot: 'bg-brand-500',
    },
    delivered: {
      label: 'Diterima',
      className: 'bg-teal-50 text-teal-700 ring-teal-600/15',
      dot: 'bg-teal-500',
    },
    read: {
      label: 'Dibaca',
      className: 'bg-sky-50 text-sky-700 ring-sky-600/15',
      dot: 'bg-sky-500',
    },
    scheduled: {
      label: 'Terjadwal',
      className: 'bg-amber-50 text-amber-700 ring-amber-600/15',
      dot: 'bg-amber-500',
    },
    pending: {
      label: 'Menunggu',
      className: 'bg-amber-50 text-amber-700 ring-amber-600/15',
      dot: 'bg-amber-500',
    },
    sending: {
      label: 'Mengirim',
      className: 'bg-sky-50 text-sky-700 ring-sky-600/15',
      dot: 'bg-sky-500',
    },
    failed: {
      label: 'Gagal',
      className: 'bg-rose-50 text-rose-700 ring-rose-600/15',
      dot: 'bg-rose-500',
    },
    canceled: {
      label: 'Dibatalkan',
      className: 'bg-ink-100 text-ink-600 ring-ink-500/10',
      dot: 'bg-ink-400',
    },
    received: {
      label: 'Masuk',
      className: 'bg-violet-50 text-violet-700 ring-violet-600/15',
      dot: 'bg-violet-500',
    },
    done: {
      label: 'Selesai',
      className: 'bg-brand-50 text-brand-700 ring-brand-600/15',
      dot: 'bg-brand-500',
    },
    processing: {
      label: 'Berjalan',
      className: 'bg-sky-50 text-sky-700 ring-sky-600/15',
      dot: 'bg-sky-500',
    },
    success: {
      label: 'Berhasil',
      className: 'bg-brand-50 text-brand-700 ring-brand-600/15',
      dot: 'bg-brand-500',
    },
    expired: {
      label: 'Kedaluwarsa',
      className: 'bg-amber-50 text-amber-700 ring-amber-600/15',
      dot: 'bg-amber-500',
    },
  };
  return map[status] || {
    label: status || 'Tidak diketahui',
    className: 'bg-ink-100 text-ink-600 ring-ink-500/10',
    dot: 'bg-ink-400',
  };
}

export function connectionMeta(status) {
  const map = {
    connected: { label: 'Terhubung', className: 'bg-brand-50 text-brand-700 ring-brand-600/15', dot: 'bg-brand-500' },
    connecting: { label: 'Menghubungkan', className: 'bg-amber-50 text-amber-700 ring-amber-600/15', dot: 'bg-amber-500' },
    disconnected: { label: 'Terputus', className: 'bg-ink-100 text-ink-600 ring-ink-500/10', dot: 'bg-ink-400' },
  };
  return map[status] || map.disconnected;
}

export function campaignMeta(status) {
  const map = {
    scheduled: { label: 'Terjadwal', className: 'bg-amber-50 text-amber-700 ring-amber-600/15', dot: 'bg-amber-500' },
    processing: { label: 'Berjalan', className: 'bg-sky-50 text-sky-700 ring-sky-600/15', dot: 'bg-sky-500' },
    done: { label: 'Selesai', className: 'bg-brand-50 text-brand-700 ring-brand-600/15', dot: 'bg-brand-500' },
    canceled: { label: 'Dibatalkan', className: 'bg-ink-100 text-ink-600 ring-ink-500/10', dot: 'bg-ink-400' },
  };
  return map[status] || map.scheduled;
}

export function matchTypeLabel(type) {
  return (
    {
      contains: 'Mengandung',
      exact: 'Persis sama',
      starts_with: 'Diawali dengan',
    }[type] || type
  );
}

export const PLAN_ORDER = ['free', 'starter', 'pro', 'business', 'enterprise'];

export function planRank(plan) {
  const index = PLAN_ORDER.indexOf(String(plan || '').trim());
  return index === -1 ? 0 : index;
}

export function planMeta(plan) {
  const map = {
    free: {
      name: 'Gratis',
      price: 'Rp0',
      messageLimit: 500,
      deviceLimit: 1,
      description: 'Untuk mencoba dan kebutuhan personal.',
    },
    starter: {
      name: 'Starter',
      price: 'Rp39.000',
      messageLimit: 3000,
      deviceLimit: 2,
      description: 'Untuk personal, freelancer, dan UMKM yang baru mulai.',
    },
    pro: {
      name: 'Pro',
      price: 'Rp99.000',
      messageLimit: 10000,
      deviceLimit: 3,
      description: 'Untuk bisnis yang mulai tumbuh.',
    },
    business: {
      name: 'Bisnis',
      price: 'Rp299.000',
      messageLimit: 1000000,
      deviceLimit: 10,
      description: 'Untuk tim dengan volume tinggi.',
    },
    enterprise: {
      name: 'Enterprise',
      price: 'Rp999.000',
      messageLimit: 5000000,
      deviceLimit: 25,
      description: 'Untuk korporat, agency, dan operasional multi-cabang.',
    },
  };
  return map[plan] || map.free;
}

export function chartDayLabel(dateString) {
  const date = new Date(`${dateString}T12:00:00Z`);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat('id-ID', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date()),
  );
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

export function timeAgoShort(value) {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60 * 1000) return 'baru saja';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} mnt lalu`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} jam lalu`;
  if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)} hari lalu`;
  return formatDate(value);
}