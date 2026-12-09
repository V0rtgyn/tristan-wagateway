// Perlindungan SSRF untuk URL dari pengguna (media dan webhook perangkat):
// hanya http/https, dan alamat tujuan diperiksa saat koneksi dibuka (setelah
// resolusi DNS) sehingga DNS rebinding dan redirect ke jaringan internal ikut
// tertolak.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const blocked = new net.BlockList();
for (const [prefix, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, termasuk metadata 169.254.169.254
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]) {
  blocked.addSubnet(prefix, bits, 'ipv4');
}
for (const [prefix, bits] of [
  ['::', 128],
  ['::1', 128],
  // IPv4-mapped (::ffff:a.b.c.d) sudah dicocokkan BlockList ke aturan IPv4 di atas.
  ['64:ff9b::', 96], // NAT64, bisa memetakan ke IPv4 privat
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32], // Teredo
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4, bisa membungkus IPv4 privat
  ['fc00::', 7], // ULA
  ['fe80::', 10], // link-local
  ['fec0::', 10],
  ['ff00::', 8],
]) {
  blocked.addSubnet(prefix, bits, 'ipv6');
}

export const MEDIA_MAX_BYTES = 25 * 1024 * 1024;
export const MEDIA_TIMEOUT_MS = 30000;

function ssrfError(message) {
  return Object.assign(new Error(message), { code: 'ESSRF' });
}

export function isBlockedAddress(address) {
  const family = net.isIP(address);
  if (!family) return true;
  return blocked.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

/** Lookup DNS yang menolak alamat privat; dipakai untuk setiap koneksi keluar. */
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, options, (error, address, family) => {
    if (error) return callback(error);
    const list = Array.isArray(address) ? address : [{ address, family }];
    if (!list.length || list.some((entry) => isBlockedAddress(entry.address))) {
      return callback(ssrfError(`Host ${hostname} mengarah ke alamat jaringan internal.`));
    }
    callback(null, address, family);
  });
}

function parseSafeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw ssrfError('URL tidak valid.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw ssrfError('URL harus berupa http:// atau https://.');
  }
  // Host berupa IP literal tidak melewati lookup, jadi diperiksa di sini.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && isBlockedAddress(host)) {
    throw ssrfError('URL mengarah ke alamat jaringan internal.');
  }
  return url;
}

/** Validasi saat input diterima: skema http(s) dan host yang resolve ke alamat publik. */
export async function assertSafeUrl(value) {
  const url = parseSafeUrl(value);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return url;
  await new Promise((resolve, reject) => {
    safeLookup(host, { all: true }, (error) => (error ? reject(error) : resolve()));
  });
  return url;
}

/**
 * Permintaan HTTP keluar yang aman dari SSRF. Redirect diikuti maksimal
 * `maxRedirects` kali dan setiap hop diperiksa ulang. Mengembalikan
 * { status, body: Buffer }.
 */
export function safeRequest(
  value,
  { method = 'GET', headers = {}, body, timeoutMs = MEDIA_TIMEOUT_MS, maxBytes = MEDIA_MAX_BYTES, maxRedirects = 3 } = {},
) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = parseSafeUrl(value);
    } catch (error) {
      reject(error);
      return;
    }
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(url, { method, headers, lookup: safeLookup, timeout: timeoutMs }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (maxRedirects <= 0) {
          reject(ssrfError('Terlalu banyak redirect.'));
          return;
        }
        const next = new URL(res.headers.location, url).toString();
        const keepBody = status === 307 || status === 308;
        resolve(
          safeRequest(next, {
            method: keepBody ? method : 'GET',
            headers,
            body: keepBody ? body : undefined,
            timeoutMs,
            maxBytes,
            maxRedirects: maxRedirects - 1,
          }),
        );
        return;
      }
      const declared = Number(res.headers['content-length']);
      if (declared > maxBytes) {
        res.destroy();
        reject(ssrfError(`Ukuran file melebihi batas ${Math.round(maxBytes / 1024 / 1024)} MB.`));
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          res.destroy();
          reject(ssrfError(`Ukuran file melebihi batas ${Math.round(maxBytes / 1024 / 1024)} MB.`));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(ssrfError('Waktu permintaan habis.')));
    req.on('error', reject);
    req.end(body);
  });
}

/** Unduh media dari URL pengguna menjadi Buffer untuk dikirim lewat Baileys. */
export async function fetchMedia(value) {
  const { status, body } = await safeRequest(value);
  if (status < 200 || status >= 300) throw new Error(`Gagal mengunduh media (HTTP ${status}).`);
  return body;
}
