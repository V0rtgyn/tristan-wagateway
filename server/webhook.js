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

  const payload = {
    event,
    device: publicDevice(device),
    data,
    timestamp: new Date().toISOString(),
  };
  const body = JSON.stringify(payload);
  const signature = crypto
    .createHmac('sha256', device.webhook_secret || '')
    .update(body)
    .digest('hex');

  try {
    const response = await safeRequest(device.webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'TristanWhatsappGateway/1.0',
        'X-Tristan-Event': event,
        'X-Tristan-Signature': signature,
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