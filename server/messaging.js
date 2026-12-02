import { db } from './db.js';
import { getSocket } from './devices.js';
import { fireWebhook } from './webhook.js';
import {
  extractMessageContent,
  jidToPhone,
  nowIso,
  uid,
} from './utils.js';

const inFlight = new Set();
const lastSendAt = new Map();
const autoReplyCooldown = new Map();
const MIN_SEND_GAP_MS = 1500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

function mediaSource(url) {
  if (!url) return null;
  if (/^data:[^;]+;base64,/i.test(url)) {
    const base64 = url.split(',')[1];
    return Buffer.from(base64, 'base64');
  }
  return { url };
}

function buildContent(row) {
  const media = row.media_url ? mediaSource(row.media_url) : null;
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

    const last = lastSendAt.get(device.id) || 0;
    const wait = last + MIN_SEND_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastSendAt.set(device.id, Date.now());

    try {
      const content = buildContent(row);
      if (row.type === 'text' && !row.body?.trim()) {
        throw new Error('Isi pesan kosong.');
      }
      const result = await sock.sendMessage(row.to_jid, content);
      const sentAt = nowIso();
      db.prepare(`
        UPDATE messages
        SET status = 'sent', error = NULL, sent_at = ?, wa_message_id = ?
        WHERE id = ?
      `).run(sentAt, result?.key?.id || null, row.id);

      refreshCampaign(row.campaign_id);
      const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(row.id);
      fireWebhook(device, 'message.sent', rowToMessage(updated, device)).catch(() => {});
    } catch (error) {
      const message = error?.message || 'Gagal mengirim pesan.';
      await markFailed(row, device, message);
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

      for (const item of due) {
        await processMessage(item.id);
      }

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

  const rows = [];
  const transaction = db.transaction(() => {
    for (let index = 0; index < recipients.length; index += 1) {
      const recipient = recipients[index];
      const scheduledAt = new Date(
        start.getTime() + index * Math.max(0, delaySeconds) * 1000,
      ).toISOString();
      const row = {
        id: uid('msg'),
        user_id: userId,
        device_id: deviceId,
        campaign_id: campaignId,
        type,
        to_jid: recipient.jid,
        to_name: recipient.name || null,
        body: recipient.body ?? body,
        media_url: mediaUrl,
        scheduled_at: scheduledAt,
        created_at: createdAt,
      };
      insert.run(row);
      rows.push(row);
    }
  });
  transaction();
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

  const reply = rule.response.replaceAll('{{nama}}', pushName || 'Kak');
  try {
    const sent = await socks.sendMessage(remoteJid, { text: reply });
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
    if (!incoming?.message || !key?.remoteJid || key.fromMe) continue;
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
    db.prepare(`
      INSERT INTO messages (
        id, user_id, device_id, campaign_id, direction, type, to_jid, to_name,
        body, status, wa_message_id, created_at
      ) VALUES (?, ?, ?, NULL, 'in', ?, ?, ?, ?, 'received', ?, ?)
    `).run(
      id,
      device.user_id,
      device.id,
      content.type,
      remoteJid,
      pushName || jidToPhone(remoteJid),
      content.text,
      key.id || null,
      createdAt,
    );

    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
    fireWebhook(device, 'message.incoming', {
      ...rowToMessage(row, device),
      from: remoteJid,
      from_phone: jidToPhone(remoteJid),
      push_name: pushName,
    }).catch(() => {});

    await maybeAutoReply(device, remoteJid, content.text, pushName);
  }
}

export function recordAutoReplyAttempt() {}