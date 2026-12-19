import crypto from 'node:crypto';
import pino from 'pino';
import { safeRequest } from './ssrf.js';

const log = pino({ level: process.env.BAILEYS_LOG === 'info' ? 'info' : 'warn' });

function publicDevice(device) {
  return {
    id: device.id,
    name: device.name,
    phone: device.phone,
    status: device.status,
  };
}

export async function fireWebhook(device, event, data) {
  if (!device?.webhook_url) return;

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const payload = {
    id,
    event,
    device: publicDevice(device),
    data,
    created_at: now,
    // Dipertahankan untuk kompatibilitas konsumen lama.
    timestamp: now,
  };
  const body = JSON.stringify(payload);
  const secret = device.webhook_secret || '';
  if (!secret) {
    // Jangan menandatangani dengan kunci kosong (dapat dipalsukan siapa pun).
    log.warn({ device: device.id, event }, 'webhook_secret kosong; webhook dibatalkan');
    return;
  }
  const ts = String(Math.floor(Date.now() / 1000));
  // Legacy: HMAC(raw body) — dipertahankan selama masa transisi.
  const legacySignature = crypto.createHmac('sha256', secret).update(body).digest('hex');
  const v1 = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

  try {
    const response = await safeRequest(device.webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'TristanWhatsappGateway/1.0',
        'X-Tristan-Event': event,
        // Kontrak internal v1 (shared-contracts/webhook-signature.md).
        'X-Tristan-Signature': `t=${ts},v1=${v1}`,
        'X-Tristan-Delivery': id,
        // Format lama ditempatkan di header terpisah agar penerima bertahap tetap jalan.
        'X-Tristan-Legacy-Signature': legacySignature,
      },
      body,
      timeoutMs: 8000,
      maxBytes: 64 * 1024,
      maxRedirects: 0,
    });
    if (response.status < 200 || response.status >= 300) {
      log.warn({ event, status: response.status }, 'Webhook merespons dengan status non-2xx');
    }
  } catch (error) {
    log.warn({ event, error: error.message }, 'Gagal mengirim webhook');
  }
}