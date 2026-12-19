import { db } from './db.js';
import { getSocket } from './devices.js';
import { fireWebhook } from './webhook.js';
import {
  acquireSlot,
  isDuplicate,
  isRateLimitError,
  isTransientError,
  noteRateLimited,
  noteSent,
  pacing as pacingConfig,
} from './pacing.js';
import {
  extractMessageContent,
  jidToPhone,
  nowIso,
  uid,
} from './utils.js';
import { renderTemplate } from './recipients.js';
import { maybeRunSyncCommand } from './rlsync.js';
import { saveIncomingMedia, ocrImage, extractAmountsFromOcr } from './media.js';
import { recordExpense, hasExpenseIntent } from './expenses.js';
import { extractExpenseRows } from './expense_table.js';
import { fetchMedia } from './ssrf.js';
import { isOutgoingId, noteOutgoingId } from './outgoing.js';

const inFlight = new Set();
const autoReplyCooldown = new Map();

function deviceById(id) {
  // Nama/nomor perangkat + email akun pengirim untuk placeholder pengirim.
  return (
    db
      .prepare(
        `SELECT d.id, d.name, d.phone, u.email AS sender_email
         FROM devices d JOIN users u ON u.id = d.user_id WHERE d.id = ?`,
      )
      .get(id) || null
  );
}
/** Batas penjadwalan ulang otomatis sebelum pesan benar-benar ditandai gagal. */
const MAX_REQUEUE = Math.max(1, Number(process.env.WA_PACE_MAX_RETRY) || 6);

function rowToMessage(row, device) {
  return {
    id: row.id,
    device: device ? { id: device.id, name: device.name, phone: device.phone } : null,
    direction: row.direction,
    type: row.type,
    target: row.to_jid,
    target_phone: jidToPhone(row.to_jid),
    name: row.to_name,
    message: row.body,
    media_url: row.media_url,
    status: row.status,
    error: row.error,
    scheduled_at: row.scheduled_at,
    sent_at: row.sent_at,
    created_at: row.created_at,
    campaign_id: row.campaign_id,
  };
}

async function mediaSource(url) {
  if (!url) return null;
  if (/^data:[^;]+;base64,/i.test(url)) {
    const base64 = url.split(',')[1];
    return Buffer.from(base64, 'base64');
  }
  // Diunduh sendiri (bukan { url } ke Baileys) agar tujuan diperiksa terhadap SSRF.
  return fetchMedia(url);
}

async function buildContent(row) {
  const media = row.media_url ? await mediaSource(row.media_url) : null;
  const caption = row.body || undefined;
  const fileName = (() => {
    try {
      return decodeURIComponent(new URL(row.media_url).pathname.split('/').pop() || 'dokumen');
    } catch {
      return 'dokumen';
    }
  })();

  switch (row.type) {
    case 'image':
      if (!media) throw new Error('URL gambar tidak tersedia.');
      return { image: media, caption };
    case 'video':
      if (!media) throw new Error('URL video tidak tersedia.');
      return { video: media, caption };
    case 'audio':
      if (!media) throw new Error('URL audio tidak tersedia.');
      return { audio: media, ptt: false };
    case 'document':
      if (!media) throw new Error('URL dokumen tidak tersedia.');
      return { document: media, fileName, caption };
    default:
      return { text: row.body || '' };
  }
}

export function refreshCampaign(campaignId) {
  if (!campaignId) return;
  const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId);
  if (!campaign) return;

  const counts = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('sent', 'delivered', 'read') THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN status IN ('scheduled', 'sending', 'pending') THEN 1 ELSE 0 END) AS pending
      FROM messages WHERE campaign_id = ?
    `)
    .get(campaignId);

  let status = campaign.status;
  if (status !== 'canceled') {
    if (!counts.pending) status = 'done';
    else if (campaign.scheduled_at && new Date(campaign.scheduled_at).getTime() <= Date.now()) status = 'processing';
    else status = 'scheduled';
  }

  db.prepare(
    'UPDATE campaigns SET sent = ?, failed = ?, total = ?, status = ? WHERE id = ?',
  ).run(counts.sent || 0, counts.failed || 0, counts.total || 0, status, campaignId);
}

async function markFailed(row, device, errorMessage) {
  db.prepare(`
    UPDATE messages
    SET status = 'failed', error = ?, sent_at = NULL
    WHERE id = ?
  `).run(String(errorMessage).slice(0, 500), row.id);

  refreshCampaign(row.campaign_id);
  const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(row.id);
  if (device) {
    fireWebhook(device, 'message.failed', {
      ...rowToMessage(updated, device),
      error: String(errorMessage).slice(0, 500),
    }).catch(() => {});
  }
  return updated;
}

async function deferMessage(row, device, delayMs, reason) {
  const attempts = (row.attempts || 0) + 1;
  if (attempts > MAX_REQUEUE) {
    return markFailed(row, device, `Gagal setelah ${attempts} percobaan: ${reason}`);
  }
  const scheduledAt = new Date(Date.now() + Math.max(1000, delayMs)).toISOString();
  db.prepare(`
    UPDATE messages
    SET status = 'scheduled', error = ?, scheduled_at = ?, attempts = ?
    WHERE id = ?
  `).run(String(reason).slice(0, 500), scheduledAt, attempts, row.id);

  refreshCampaign(row.campaign_id);
  const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(row.id);
  if (device) {
    fireWebhook(device, 'message.deferred', {
      ...rowToMessage(updated, device),
      reason: String(reason).slice(0, 500),
    }).catch(() => {});
  }
  return updated;
}

export async function processMessage(messageId) {
  if (inFlight.has(messageId)) return;
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
  if (!row || row.direction !== 'out') return;
  if (!['scheduled', 'pending', 'sending'].includes(row.status)) return;

  if (row.scheduled_at && new Date(row.scheduled_at).getTime() > Date.now() + 2500 && row.status !== 'sending') {
    return;
  }

  inFlight.add(messageId);
  try {
    const device = row.device_id
      ? db.prepare('SELECT * FROM devices WHERE id = ?').get(row.device_id)
      : null;
    if (!device) {
      await markFailed(row, null, 'Perangkat tidak ditemukan atau sudah dihapus.');
      return;
    }

    const sock = getSocket(device.id);
    if (!sock) {
      await markFailed(row, device, 'Perangkat tidak terhubung ke WhatsApp.');
      return;
    }

    const claimed = db
      .prepare("UPDATE messages SET status = 'sending' WHERE id = ? AND status IN ('scheduled', 'pending', 'sending')")
      .run(row.id);
    if (claimed.changes === 0) return;

    // Ritme: jeda acak, pemanasan, cooldown, kuota, jeda penerima, dan mundur
    // saat WhatsApp membatasi laju. Bila belum boleh kirim, pesan ditunda
    // (bukan digagalkan) lalu dicoba lagi pada jadwal baru.
    const slot = await acquireSlot(device.id, {
      jid: row.to_jid,
      campaign: Boolean(row.campaign_id),
    });
    if (slot.deferMs) {
      await deferMessage(row, device, slot.deferMs, `Ditunda: ${slot.reason}`);
      return;
    }

    try {
      const content = await buildContent(row);
      if (row.type === 'text' && !row.body?.trim()) {
        throw new Error('Isi pesan kosong.');
      }
      const result = await sock.sendMessage(row.to_jid, content);
      noteOutgoingId(result?.key?.id);
      const sentAt = nowIso();
      db.prepare(`
        UPDATE messages
        SET status = 'sent', error = NULL, sent_at = ?, wa_message_id = ?, attempts = 0
        WHERE id = ?
      `).run(sentAt, result?.key?.id || null, row.id);

      noteSent(
        device.id,
        row.to_jid,
        `${row.type}|${row.media_url || ''}|${row.body || ''}`,
      );

      refreshCampaign(row.campaign_id);
      const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(row.id);
      fireWebhook(device, 'message.sent', rowToMessage(updated, device)).catch(() => {});
    } catch (error) {
      const message = error?.message || 'Gagal mengirim pesan.';
      if (isRateLimitError(error)) {
        // WhatsApp membalas batas laju: mundur eksponensial untuk seluruh
        // perangkat, lalu jadwalkan ulang pesan ini (jangan ditandai gagal).
        const backoff = noteRateLimited(device.id);
        await deferMessage(row, device, backoff, `Batas laju WhatsApp; mundur ${Math.round(backoff / 1000)} dtk`);
      } else if (isTransientError(error)) {
        await deferMessage(row, device, 15000 + Math.random() * 20000, message);
      } else {
        await markFailed(row, device, message);
      }
    }
  } finally {
    inFlight.delete(messageId);
  }
}

let running = false;
let rerun = false;

export async function processDue() {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  try {
    do {
      rerun = false;
      const due = db
        .prepare(`
          SELECT id FROM messages
          WHERE direction = 'out'
            AND status IN ('scheduled', 'pending')
            AND (scheduled_at IS NULL OR scheduled_at <= ?)
          ORDER BY scheduled_at ASC
          LIMIT 30
        `)
        .all(nowIso());

      // Kirim paralel antar-perangkat (tiap perangkat tetap berurutan lewat
      // kunci ritme); satu nomor yang sedang cooldown tidak memblokir nomor lain.
      await Promise.allSettled(due.map((item) => processMessage(item.id)));

      db.prepare(`
        UPDATE campaigns
        SET status = 'done'
        WHERE status NOT IN ('canceled', 'done')
          AND id IN (
            SELECT campaign_id FROM messages
            WHERE campaign_id IS NOT NULL
            GROUP BY campaign_id
            HAVING SUM(CASE WHEN status IN ('scheduled', 'sending', 'pending') THEN 1 ELSE 0 END) = 0
          )
      `).run();
    } while (rerun);
  } catch (error) {
    console.error('[tristan] Kesalahan scheduler:', error.message);
  } finally {
    running = false;
  }
}

export function scheduleMessages({
  userId,
  deviceId,
  campaignId = null,
  recipients,
  body,
  type = 'text',
  mediaUrl = null,
  startAt = new Date(),
  delaySeconds = 0,
  vars = null,
  dedupe = true,
}) {
  const start = startAt instanceof Date ? startAt : new Date(startAt || Date.now());
  const createdAt = nowIso();
  const insert = db.prepare(`
    INSERT INTO messages (
      id, user_id, device_id, campaign_id, direction, type, to_jid, to_name,
      body, media_url, status, scheduled_at, created_at
    ) VALUES (
      @id, @user_id, @device_id, @campaign_id, 'out', @type, @to_jid, @to_name,
      @body, @media_url, 'scheduled', @scheduled_at, @created_at
    )
  `);

  // Rotasi perangkat: `deviceId` boleh array (semua perangkat terhubung milik
  // pengirim) agar volume tinggi tersebar ke beberapa nomor.
  const deviceList = (Array.isArray(deviceId) ? deviceId : [deviceId]).filter(Boolean);
  // Pencegah duplikat hanya relevan untuk jadwal dekat; jadwal jauh (mis.
  // siaran besok pagi) tidak memengaruhi jendela hari ini.
  const dedupeActive = start.getTime() <= Date.now() + pacingConfig.dedupeWindowMs;

  const rows = [];
  let skipped = 0;
  const transaction = db.transaction(() => {
    for (let index = 0; index < recipients.length; index += 1) {
      const recipient = recipients[index];
      const scheduledAt = new Date(
        start.getTime() + index * Math.max(0, delaySeconds) * 1000,
      );
      const rowDeviceId = deviceList[rows.length % deviceList.length];
      const deviceRow = rowDeviceId ? deviceById(rowDeviceId) : null;
      // Render placeholder saat diantrekan. Waktu dipakai dari scheduled_at
      // (waktu rencana kirim) supaya tanggal/waktu sesuai jadwal siaran.
      const renderedBody = renderTemplate(recipient.body ?? body, {
        recipient,
        device: deviceRow,
        sender: { email: deviceRow?.sender_email },
        vars: recipient.vars ? { ...(vars || {}), ...recipient.vars } : vars,
        now: scheduledAt,
      });
      const row = {
        id: uid('msg'),
        user_id: userId,
        device_id: rowDeviceId,
        campaign_id: campaignId,
        type,
        to_jid: recipient.jid,
        to_name: recipient.name || null,
        body: renderedBody,
        media_url: mediaUrl,
        scheduled_at: scheduledAt.toISOString(),
        created_at: createdAt,
      };

      // Lewati isi identik ke penerima sama dari perangkat sama dalam jendela
      // waktu — pelindung dari pengiriman ulang tak sengaja (blast ganda).
      if (
        dedupe &&
        dedupeActive &&
        isDuplicate(
          row.device_id,
          row.to_jid,
          `${type}|${mediaUrl || ''}|${row.body || ''}`,
        )
      ) {
        skipped += 1;
        continue;
      }

      insert.run(row);
      rows.push(row);
    }
  });
  transaction();
  rows.skipped = skipped;
  return rows;
}

export function cancelMessage(id, userId) {
  const row = db.prepare('SELECT * FROM messages WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) return null;
  if (!['scheduled', 'pending'].includes(row.status)) return row;
  db.prepare("UPDATE messages SET status = 'canceled' WHERE id = ?").run(id);
  refreshCampaign(row.campaign_id);
  return db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
}

export function retryMessage(id, userId) {
  const row = db.prepare('SELECT * FROM messages WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) return null;
  if (!['failed', 'canceled'].includes(row.status)) return row;
  db.prepare(`
    UPDATE messages
    SET status = 'scheduled', error = NULL, scheduled_at = ?, sent_at = NULL
    WHERE id = ?
  `).run(nowIso(), id);
  refreshCampaign(row.campaign_id);
  return db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
}

function matchesRule(body, keyword, matchType) {
  const source = body.toLowerCase();
  const target = keyword.toLowerCase();
  if (matchType === 'exact') return source.trim() === target.trim();
  if (matchType === 'starts_with') return source.trimStart().startsWith(target);
  return source.includes(target);
}

async function maybeAutoReply(device, remoteJid, text, pushName) {
  if (!text || !remoteJid.endsWith('@s.whatsapp.net')) return;
  const socks = getSocket(device.id);
  if (!socks) return;

  const rules = db
    .prepare('SELECT * FROM auto_replies WHERE device_id = ? AND enabled = 1 ORDER BY created_at ASC')
    .all(device.id);
  if (!rules.length) return;

  const rule = rules.find((item) => matchesRule(text, item.keyword, item.match_type));
  if (!rule) return;

  const cooldownKey = `${device.id}:${remoteJid}`;
  const last = autoReplyCooldown.get(cooldownKey) || 0;
  if (Date.now() - last < 15000) return;
  autoReplyCooldown.set(cooldownKey, Date.now());

  const reply = renderTemplate(rule.response, {
    recipient: { name: pushName || jidToPhone(remoteJid), phone: jidToPhone(remoteJid) },
    device,
  });
  try {
    const sent = await socks.sendMessage(remoteJid, { text: reply });
    noteOutgoingId(sent?.key?.id);
    const now = nowIso();
    db.prepare(`
      INSERT INTO messages (
        id, user_id, device_id, campaign_id, direction, type, to_jid, to_name,
        body, status, wa_message_id, scheduled_at, sent_at, created_at
      ) VALUES (?, ?, ?, NULL, 'out', 'text', ?, ?, ?, 'sent', ?, ?, ?, ?)
    `).run(
      uid('msg'),
      device.user_id,
      device.id,
      remoteJid,
      pushName || jidToPhone(remoteJid),
      reply,
      sent?.key?.id || null,
      now,
      now,
      now,
    );
  } catch (error) {
    console.error('[tristan] Auto-reply gagal:', error.message);
  }
}

export async function handleIncoming(deviceId, payload) {
  const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(deviceId);
  if (!device) return;

  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  for (const incoming of messages.slice(0, 50)) {
    const key = incoming?.key;
    if (!incoming?.message || !key?.remoteJid) continue;

    // Pesan dari nomor perangkat sendiri (key.fromMe) juga diproses: admin
    // kadang mengirim gambar nota + teks "pengeluaran" dari nomor perangkat
    // itu sendiri ke grup. Echo ini ditunda sebentar agar pesan yang benar-
    // benar dikirim gateway (rekap/auto-reply) sempat tercatat di outgoingIds
    // atau tabel messages, lalu disimpan dengan arah 'self'.
    const isSelf = Boolean(key.fromMe);
    if (isSelf && !payload?.__selfReady) {
      if (key.remoteJid.endsWith('@g.us') && key.id) {
        setTimeout(() => {
          handleIncoming(deviceId, { messages: [incoming], __selfReady: true }).catch((error) =>
            console.error('[tristan] Pesan sendiri gagal diproses:', error.message),
          );
        }, 4000);
      }
      continue;
    }
    if (isSelf && isOutgoingId(key.id)) continue;

    const remoteJid = key.remoteJid;
    if (remoteJid === 'status@broadcast' || remoteJid.endsWith('@broadcast')) continue;
    if (key.id) {
      const exists = db
        .prepare('SELECT id FROM messages WHERE device_id = ? AND wa_message_id = ? LIMIT 1')
        .get(deviceId, key.id);
      if (exists) continue;
    }

    const content = extractMessageContent(incoming.message);
    if (!content.text && !content.type) continue;

    const pushName = incoming.pushName || null;
    const timestampSeconds = Number(incoming.messageTimestamp || 0);
    const createdAt =
      timestampSeconds > 1_500_000_000
        ? new Date(timestampSeconds * 1000).toISOString()
        : nowIso();

    const id = uid('msg');
    const direction = isSelf ? 'self' : 'in';
    const senderJid =
      key.participant ||
      key.participantAlt ||
      (isSelf && device.phone ? `${device.phone}@s.whatsapp.net` : null);
    db.prepare(`
      INSERT INTO messages (
        id, user_id, device_id, campaign_id, direction, type, to_jid, to_name,
        body, status, wa_message_id, sender_jid, created_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, 'received', ?, ?, ?)
    `).run(
      id,
      device.user_id,
      device.id,
      direction,
      content.type,
      remoteJid,
      pushName || jidToPhone(remoteJid),
      content.text,
      key.id || null,
      senderJid,
      createdAt,
    );

    // Unduh media masuk (gambar bukti transfer dll.) lalu jalankan OCR untuk
    // mengekstrak nominal. Best-effort: kegagalan tidak menghalangi pesan.
    if (content.type !== 'text') {
      saveIncomingMedia(device.id, incoming, key.id)
        .then(async (saved) => {
          if (!saved) return;
          const fields = ['media_url = ?'];
          const params = [saved.media_url];
          if (saved.kind) {
            fields.push('type = ?');
            params.push(saved.kind);
          }
          if (saved.kind === 'image') {
            const ocr = await ocrImage(saved.absPath);
            if (ocr) {
              if (ocr.text) {
                fields.push('ocr_text = ?');
                params.push(ocr.text);
              }
              const best = ocr.amounts.find((n) => n >= 1000);
              if (best) {
                fields.push('ocr_amount = ?');
                params.push(best);
              }
            }
            // Catat sebagai pengeluaran bila caption/teks OCR/chat sekitar
            // memuat kata kunci "pengeluaran", atau bila foto dikirim ke grup
            // khusus pengeluaran. Foto tabel dibaca per baris kredit.
            try {
              const intent = hasExpenseIntent({
                deviceId: device.id,
                senderJid,
                createdAt,
                caption: content.text,
                ocrText: ocr?.text || '',
                toJid: remoteJid,
              });
              const tableRows = intent ? await extractExpenseRows(saved.absPath) : null;
              if (tableRows && tableRows.length) {
                fields.push('ocr_rows = ?');
                params.push(JSON.stringify(tableRows));
              }
              recordExpense({
                deviceId: device.id,
                userId: device.user_id,
                messageId: id,
                createdAt,
                caption: content.text,
                ocrText: ocr?.text || '',
                nominal: tableRows && tableRows.length
                  ? tableRows.reduce((max, row) => Math.max(max, row.nominal), 0)
                  : ocr
                    ? ocr.amounts.find((n) => n >= 1000) || 0
                    : 0,
                mediaUrl: saved.media_url,
                senderJid,
                toJid: remoteJid,
                waId: key.id || null,
                mediaKey: saved.sha256 || null,
                rows: tableRows || undefined,
              });
            } catch (error) {
              console.error('[tristan] Gagal menyimpan pengeluaran:', error.message);
            }
          }
          params.push(id);
          db.prepare(`UPDATE messages SET ${fields.join(', ')} WHERE id = ?`).run(...params);
        })
        .catch((error) => console.error('[tristan] Media masuk gagal diproses:', error.message));
    }

    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    if (!isSelf) {
      fireWebhook(device, 'message.incoming', {
        ...rowToMessage(row, device),
        from: remoteJid,
        from_phone: jidToPhone(remoteJid),
        push_name: pushName,
      }).catch(() => {});

      // Perintah "sync RL" di grup billing: minta dashboard menyinkronkan
      // pembayaran RLRadius lalu mengirim laporannya ke grup.
      maybeRunSyncCommand({
        deviceId: device.id,
        remoteJid,
        text: content.text,
        messageId: key.id,
      });

      await maybeAutoReply(device, remoteJid, content.text, pushName);
    }
  }
}

export function recordAutoReplyAttempt() {}