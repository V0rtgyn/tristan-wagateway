import crypto from 'node:crypto';
import pino from 'pino';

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
    const response = await fetch(device.webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'TristanWhatsappGateway/1.0',
        'X-Tristan-Event': event,
        'X-Tristan-Signature': signature,
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      log.warn({ event, status: response.status }, 'Webhook merespons dengan status non-2xx');
    }
  } catch (error) {
    log.warn({ event, error: error.message }, 'Gagal mengirim webhook');
  }
}