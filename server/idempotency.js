/**
 * Idempotensi API internal (`Idempotency-Key`) — lihat
 * `shared-contracts/idempotency.md`.
 *
 * Hanya respons 2xx yang disimpan; klaim dilepas bila pemrosesan gagal agar
 * retry dengan kunci sama tetap diproses. Kunci + scope + fingerprint unik;
 * payload berbeda dengan kunci sama ditolak 422.
 */
import crypto from 'node:crypto';
import { db } from './db.js';
import { httpError } from './utils.js';

const TTL_MS = 24 * 60 * 60 * 1000;
const STALE_MS = 60 * 1000;
const MAX_BODY = 64 * 1024;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function cleanup(now) {
  // 1% permintaan: buang baris kedaluwarsa tanpa biaya tiap request.
  if (Math.random() < 0.01) {
    db.prepare('DELETE FROM idempotency_keys WHERE expires_at < ?').run(now);
  }
}

/** Alias rute (`/send` dan `/api/v1/send`) berbagi ruang kunci yang sama. */
function canonicalScope(req) {
  const route = `${req.baseUrl}${req.path}`.replace(/\/+$/, '');
  return `${req.method} ${route.endsWith('/send') ? '/send' : route}`;
}

/** Ringkasan respons besar agar replay tidak menyimpan data penerima berkepanjangan. */
function summarize(body) {
  return {
    status: body?.status,
    ok: body?.ok,
    message: body?.message,
    count: body?.count,
    skipped_duplicates: body?.skipped_duplicates,
    schedule: body?.schedule,
    truncated: true,
  };
}

export function idempotencyGuard(req, res, next) {
  const key = String(req.get('idempotency-key') || '').trim();
  if (!key) {
    req.idempotencyState = 'absent';
    return next();
  }
  if (!KEY_RE.test(key)) throw httpError(400, 'Idempotency-Key tidak valid.');

  const scope = canonicalScope(req);
  const fingerprint = crypto
    .createHash('sha256')
    .update(`${req.method}\n${req.rawBody ?? ''}`)
    .digest('hex');
  const now = Date.now();
  cleanup(now);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const inserted = db
      .prepare(`
        INSERT INTO idempotency_keys (key, scope, fingerprint, state, created_at, expires_at)
        VALUES (?, ?, ?, 'in_progress', ?, ?)
        ON CONFLICT(key, scope) DO NOTHING`)
      .run(key, scope, fingerprint, now, now + TTL_MS);
    if (inserted.changes === 1) {
      req.idempotencyState = 'new';
      break;
    }

    const row = db
      .prepare('SELECT * FROM idempotency_keys WHERE key = ? AND scope = ?')
      .get(key, scope);
    if (!row) continue;
    if (row.expires_at <= now) {
      db.prepare('DELETE FROM idempotency_keys WHERE key = ? AND scope = ?').run(key, scope);
      continue;
    }

    if (row.state === 'in_progress' && now - row.created_at > STALE_MS) {
      // Klaim macet (proses mati saat memproses) — ambil alih hanya bila memang basi.
      db.prepare("DELETE FROM idempotency_keys WHERE key = ? AND scope = ? AND state = 'in_progress' AND created_at < ?")
        .run(key, scope, now - STALE_MS);
      continue;
    }

    if (row.state === 'completed') {
      if (row.fingerprint !== fingerprint) {
        throw httpError(422, 'Idempotency-Key sudah dipakai untuk payload berbeda.');
      }
      req.idempotencyState = 'replay';
      res.setHeader('Idempotent-Replay', 'true');
      res.status(row.response_status || 200).type('application/json').send(row.response_body || '{}');
      return;
    }

    req.idempotencyState = 'busy';
    res.setHeader('Retry-After', '1');
    throw httpError(409, 'Permintaan dengan Idempotency-Key ini sedang diproses.');
  }

  const originalJson = res.json.bind(res);
  let saved = false;
  res.json = (body) => {
    try {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        let text = JSON.stringify(body);
        if (text.length > MAX_BODY) text = JSON.stringify(summarize(body));
        if (text.length <= MAX_BODY) {
          db.prepare(`
            UPDATE idempotency_keys
            SET state = 'completed', response_status = ?, response_body = ?
            WHERE key = ? AND scope = ?`)
            .run(res.statusCode, text, key, scope);
          saved = true;
        }
      }
    } catch {
      // penyimpanan idempotensi tidak boleh menggagalkan respons
    }
    return originalJson(body);
  };
  res.on('finish', () => {
    if (saved) return;
    try {
      db.prepare('DELETE FROM idempotency_keys WHERE key = ? AND scope = ?').run(key, scope);
    } catch {
      // abaikan
    }
  });
  return next();
}
