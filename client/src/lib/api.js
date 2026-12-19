export class ApiError extends Error {
  constructor(message, fields, status) {
    super(message);
    this.name = 'ApiError';
    this.fields = fields;
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, headers } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi Anda.', undefined, 0);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.ok === false) {
    throw new ApiError(
      payload?.error || payload?.reason || 'Terjadi kesalahan. Silakan coba lagi.',
      payload?.fields,
      response.status,
    );
  }

  return payload?.data ?? payload;
}

function query(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') {
      search.set(key, String(value));
    }
  }
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
}

export const api = {
  config: () => request('/api/config'),
  me: () => request('/api/auth/me'),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  register: (body) => request('/api/auth/register', { method: 'POST', body }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  twofa: {
    status: () => request('/api/auth/2fa'),
    start: () => request('/api/auth/2fa/start', { method: 'POST' }),
    verify: (body) => request('/api/auth/2fa/verify', { method: 'POST', body }),
    disable: (body) => request('/api/auth/2fa/disable', { method: 'POST', body }),
  },
  updateProfile: (body) => request('/api/auth/profile', { method: 'PATCH', body }),
  updatePassword: (body) => request('/api/auth/password', { method: 'POST', body }),

  stats: () => request('/api/stats'),

  devices: () => request('/api/devices'),
  createDevice: (body) => request('/api/devices', { method: 'POST', body }),
  updateDevice: (id, body) => request(`/api/devices/${id}`, { method: 'PATCH', body }),
  deleteDevice: (id) => request(`/api/devices/${id}`, { method: 'DELETE' }),
  connectDevice: (id, phone) =>
    request(`/api/devices/${id}/connect`, { method: 'POST', body: phone ? { phone } : {} }),
  deviceQr: (id) => request(`/api/devices/${id}/qr`),
  logoutDevice: (id) => request(`/api/devices/${id}/logout`, { method: 'POST' }),
  rotateDeviceToken: (id) => request(`/api/devices/${id}/rotate-token`, { method: 'POST' }),
  deviceGroups: (id) => request(`/api/devices/${id}/groups`),

  messages: (params) => request(`/api/messages${query(params)}`),
  message: (id) => request(`/api/messages/${id}`),
  sendMessage: (body) => request('/api/messages/send', { method: 'POST', body }),
  cancelMessage: (id) => request(`/api/messages/${id}`, { method: 'DELETE' }),
  retryMessage: (id) => request(`/api/messages/${id}/retry`, { method: 'POST' }),

  campaigns: () => request('/api/campaigns'),
  campaign: (id) => request(`/api/campaigns/${id}`),
  createCampaign: (body) => request('/api/campaigns', { method: 'POST', body }),
  cancelCampaign: (id) => request(`/api/campaigns/${id}/cancel`, { method: 'POST' }),

  templates: () => request('/api/templates'),
  createTemplate: (body) => request('/api/templates', { method: 'POST', body }),
  updateTemplate: (id, body) => request(`/api/templates/${id}`, { method: 'PATCH', body }),
  deleteTemplate: (id) => request(`/api/templates/${id}`, { method: 'DELETE' }),

  contacts: (params) => request(`/api/contacts${query(params)}`),
  createContact: (body) => request('/api/contacts', { method: 'POST', body }),
  updateContact: (id, body) => request(`/api/contacts/${id}`, { method: 'PATCH', body }),
  deleteContact: (id) => request(`/api/contacts/${id}`, { method: 'DELETE' }),
  importContacts: (body) => request('/api/contacts/import', { method: 'POST', body }),

  autoReplies: (params) => request(`/api/autoreplies${query(params)}`),
  createAutoReply: (body) => request('/api/autoreplies', { method: 'POST', body }),
  updateAutoReply: (id, body) => request(`/api/autoreplies/${id}`, { method: 'PATCH', body }),
  deleteAutoReply: (id) => request(`/api/autoreplies/${id}`, { method: 'DELETE' }),

  billing: {
    config: () => request('/api/billing/config'),
    payments: (params) => request(`/api/billing/payments${query(params)}`),
    payment: (id, { sync = false } = {}) =>
      request(`/api/billing/payments/${encodeURIComponent(id)}${sync ? '?sync=1' : ''}`),
    syncPayment: (id) =>
      request(`/api/billing/payments/${encodeURIComponent(id)}/sync`, { method: 'POST' }),
    checkout: (body) => request('/api/billing/checkout', { method: 'POST', body }),
    qrUrl: (id) => `/api/billing/payments/${encodeURIComponent(id)}/qr`,
  },

  admin: {
    overview: () => request('/api/admin/overview'),
    users: (params) => request(`/api/admin/users${query(params)}`),
    devices: () => request('/api/admin/devices'),
    messages: (params) => request(`/api/admin/messages${query(params)}`),
    updateUser: (id, body) => request(`/api/admin/users/${id}`, { method: 'PATCH', body }),
  },
};