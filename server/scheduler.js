import { processDue } from './messaging.js';
import { sendRecap } from './recap.js';

let messageTimer = null;
let recapTimer = null;
let running = false;

/** Tanggal & jam di zona WIB (Asia/Jakarta). */
function wibNow(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const out = {};
  for (const p of fmt.formatToParts(date)) if (p.type !== 'literal') out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
  };
}

/**
 * Jalankan rekap otomatis:
 *  - harian : tiap hari setelah 03:00 WIB.
 *  - bulanan: tiap tanggal 16 ke atas (sekali per siklus 16–15).
 *
 * Idempoten lewat tabel recap_log, jadi restart layanan tidak mengirim ulang.
 * Pemeriksaan memakai "sudah lewat jam 03:00" (bukan "jam == 03") agar rekap
 * tetap terkirim bila server sempat mati/restart pada jam tersebut.
 */
async function runRecapTick() {
  if (running) return;
  running = true;
  try {
    const now = wibNow();

    if (now.day >= 16) {
      await sendRecap('monthly').catch((e) => console.error('[tristan] Rekap bulanan:', e.message));
    }

    if (now.hour >= 3) {
      // Rekap harian pagi ini merangkum hari yang baru selesai (kemarin),
      // bukan hari yang baru berjalan beberapa jam.
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      await sendRecap('daily', { date: yesterday }).catch((e) =>
        console.error('[tristan] Rekap harian:', e.message),
      );
    }
  } finally {
    running = false;
  }
}

export function startScheduler() {
  const tick = () => {
    processDue().catch((error) => console.error('[tristan] Scheduler:', error.message));
  };
  setTimeout(tick, 1200);
  messageTimer = setInterval(tick, 4000);

  // Cek rekap setiap menit; pengiriman difilter di dalam runRecapTick.
  setTimeout(() => runRecapTick(), 5000);
  recapTimer = setInterval(() => {
    runRecapTick().catch((error) => console.error('[tristan] Recap scheduler:', error.message));
  }, 60 * 1000);
}

export function stopScheduler() {
  if (messageTimer) {
    clearInterval(messageTimer);
    messageTimer = null;
  }
  if (recapTimer) {
    clearInterval(recapTimer);
    recapTimer = null;
  }
}
