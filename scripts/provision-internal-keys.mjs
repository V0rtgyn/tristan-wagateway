#!/usr/bin/env node
/**
 * Siapkan berkas kunci HMAC internal Wagateway (mode 600, aditif).
 *   node scripts/provision-internal-keys.mjs [--force]
 *
 * Kunci per layanan: hosting, ppob, smm, pay — 32 byte acak (hex 64).
 * Kunci yang sudah ada dipertahankan kecuali --force atau `--add <kid>`.
 * Penulisan atomik (tmp + rename) agar pembacaan berjalan tidak terputus.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FILE = process.env.TRISTAN_INTERNAL_KEYS_FILE
  || '/root/.tristan-secrets/wagateway/internal-hmac-keys.json';
const KIDS = ['hosting', 'ppob', 'smm', 'pay'];
const args = process.argv.slice(2);
const force = args.includes('--force');
const addIdx = args.indexOf('--add');
const only = addIdx !== -1 ? args.slice(addIdx + 1) : null;

let keys = {};
if (fs.existsSync(FILE) && !force) {
  try {
    keys = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (err) {
    console.error(`Berkas kunci tidak valid (${FILE}): ${err.message}`);
    process.exit(1);
  }
}

const targets = only?.length ? only : KIDS;
if (force && !only) keys = {};
for (const kid of targets) {
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(kid) || kid === 'default') {
    console.error(`kid tidak valid: ${kid}`);
    process.exit(1);
  }
  if (!keys[kid]) keys[kid] = crypto.randomBytes(32).toString('hex');
}

fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
const tmp = `${FILE}.tmp-${process.pid}`;
fs.writeFileSync(tmp, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
fs.renameSync(tmp, FILE);
console.log(`Kunci internal tersimpan di ${FILE}: ${Object.keys(keys).join(', ')}`);
