#!/usr/bin/env node
/**
 * Pemantau adopsi `X-Tristan-Signature` v1 pada `/send` (Fase 2.2 butir 3).
 *   node scripts/signature-monitor.mjs [--days=1] [--strict]
 *
 * Membaca `wa_send_stats` (diisi middleware `logSignature`) dan melaporkan
 * persentase trafik per mode. Ambang (env, persen):
 *   MONITOR_LEGACY_MAX_PCT=1       (target strict: legacy < 1%)
 *   MONITOR_INVALID_MAX_PCT=0.5    (tanda tangan v1 tidak valid)
 *   MONITOR_MIN_SAMPLE=50          (sampel minimum sebelum menilai)
 * Pelanggaran dicatat sebagai baris `[ALERT]` di journal + status file
 * `/root/wagateway/data/signature-monitor.json`. Dengan `--strict` keluar 1
 * bila ada pelanggaran (untuk CI/pemeriksaan manual).
 */
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../server/db.js';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const daysArg = args.find((a) => a.startsWith('--days='));
const days = Math.max(1, Math.min(30, Number(daysArg ? daysArg.split('=')[1] : 1) || 1));
const legacyMax = Number(process.env.MONITOR_LEGACY_MAX_PCT ?? 1);
const invalidMax = Number(process.env.MONITOR_INVALID_MAX_PCT ?? 0.5);
const minSample = Number(process.env.MONITOR_MIN_SAMPLE ?? 50);
const statusFile = process.env.MONITOR_STATUS_FILE
  || path.join(process.env.DATA_DIR || '/root/wagateway/data', 'signature-monitor.json');

const rows = db.prepare(`
  SELECT signature_mode AS mode, status_class AS status, SUM(count) AS count
  FROM wa_send_stats
  WHERE day >= date('now', ?)
  GROUP BY signature_mode, status_class`).all(`-${days - 1} days`);

const byMode = {};
let total = 0;
for (const row of rows) {
  const count = Number(row.count) || 0;
  byMode[row.mode] = (byMode[row.mode] || 0) + count;
  total += count;
}
const pct = (n) => (total ? Number(((n / total) * 100).toFixed(3)) : 0);
const legacy = byMode.legacy || 0;
const v1 = byMode.v1 || 0;
const invalid = byMode['v1-invalid'] || 0;
const enough = total >= minSample;
const alerts = [];
if (enough && pct(legacy) > legacyMax) {
  alerts.push(`legacy ${pct(legacy)}% > ${legacyMax}%`);
}
if (enough && pct(invalid) > invalidMax) {
  alerts.push(`v1-invalid ${pct(invalid)}% > ${invalidMax}%`);
}

const report = {
  at: new Date().toISOString(),
  days,
  total,
  sample_sufficient: enough,
  modes: { v1, legacy, 'v1-invalid': invalid },
  pct: { v1: pct(v1), legacy: pct(legacy), 'v1-invalid': pct(invalid) },
  thresholds: { legacy_max_pct: legacyMax, invalid_max_pct: invalidMax, min_sample: minSample },
  alert: alerts.length > 0,
  alerts,
};

try {
  fs.mkdirSync(path.dirname(statusFile), { recursive: true });
  fs.writeFileSync(statusFile, `${JSON.stringify(report, null, 2)}\n`);
} catch {
  // status file opsional
}
console.log(JSON.stringify(report));
if (alerts.length) console.warn(`[ALERT] signature monitor: ${alerts.join('; ')}`);
process.exit(strict && alerts.length ? 1 : 0);
