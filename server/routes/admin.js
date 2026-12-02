import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db } from '../db.js';
import { publicUser } from '../auth.js';
import { countConnected } from '../devices.js';
import { assert, clampInt, httpError } from '../utils.js';

const router = express.Router();

const PLANS = ['free', 'pro', 'business'];
const MESSAGE_STATUSES = [
  'scheduled',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
  'canceled',
  'pending',
  'received',
];

const count = (sql, ...params) => db.prepare(sql).get(...params).count || 0;

function getDbSize() {
  const dataDir = path.resolve(process.env.DATA_DIR || './data');
  let total = 0;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      total += fs.statSync(path.join(dataDir, `tristan.db${suffix}`)).size;
    } catch {
      // file belum ada
    }
  }
  return total;
}

function lastDays(days) {
  const dates = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - i);
    dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

router.get('/overview', (req, res) => {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const usersTotal = count('SELECT COUNT(*) AS count FROM users');
  const usersNew7d = count('SELECT COUNT(*) AS count FROM users WHERE created_at >= ?', sevenDaysAgo);
  const usersActive7d = count(
    'SELECT COUNT(DISTINCT user_id) AS count FROM messages WHERE created_at >= ?',
    sevenDaysAgo,
  );
  const devicesTotal = count('SELECT COUNT(*) AS count FROM devices');
  const devicesConnected = count(
    "SELECT COUNT(*) AS count FROM devices WHERE status = 'connected'",
  );
  const messagesTotal = count('SELECT COUNT(*) AS count FROM messages');
  const sentTotal = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status IN ('sent', 'delivered', 'read')",
  );
  const sentToday = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status IN ('sent', 'delivered', 'read') AND substr(created_at, 1, 10) = ?",
    today,
  );
  const failedToday = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status = 'failed' AND substr(created_at, 1, 10) = ?",
    today,
  );
  const sent7d = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status IN ('sent', 'delivered', 'read') AND created_at >= ?",
    sevenDaysAgo,
  );
  const failed7d = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status = 'failed' AND created_at >= ?",
    sevenDaysAgo,
  );
  const inbound7d = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'in' AND created_at >= ?",
    sevenDaysAgo,
  );
  const scheduled = count(
    "SELECT COUNT(*) AS count FROM messages WHERE direction = 'out' AND status IN ('scheduled', 'pending', 'sending')",
  );
  const campaignsActive = count(
    "SELECT COUNT(*) AS count FROM campaigns WHERE status IN ('scheduled', 'processing')",
  );
  const successRate =
    sent7d + failed7d > 0 ? Math.round((sent7d / (sent7d + failed7d)) * 1000) / 10 : 100;

  const chartStart = lastDays(14)[0];
  const chartRows = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS day,
        SUM(CASE WHEN direction = 'out' AND status IN ('sent', 'delivered', 'read') THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN direction = 'out' AND status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN direction = 'in' THEN 1 ELSE 0 END) AS incoming
      FROM messages
      WHERE substr(created_at, 1, 10) >= ?
      GROUP BY substr(created_at, 1, 10)
    `)
    .all(chartStart);
  const chartMap = new Map(chartRows.map((row) => [row.day, row]));
  const chart = lastDays(14).map((date) => ({
    date,
    sent: chartMap.get(date)?.sent || 0,
    failed: chartMap.get(date)?.failed || 0,
    incoming: chartMap.get(date)?.incoming || 0,
  }));

  const plans = PLANS.map((plan) => ({
    plan,
    count: count('SELECT COUNT(*) AS count FROM users WHERE plan = ?', plan),
  }));

  const topUsers = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.plan,
        (SELECT COUNT(*) FROM messages m
          WHERE m.user_id = u.id AND m.direction = 'out'
            AND m.status IN ('sent', 'delivered', 'read') AND m.created_at >= ?) AS sent
      FROM users u
      ORDER BY sent DESC, u.created_at ASC
      LIMIT 5
    `)
    .all(thirtyDaysAgo)
    .filter((user) => user.sent > 0);

  const recentUsers = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.plan, u.is_admin, u.created_at,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) AS devices_total,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id AND d.status = 'connected') AS devices_connected
      FROM users u
      ORDER BY u.created_at DESC
      LIMIT 5
    `)
    .all();

  const recentMessages = db
    .prepare(`
      SELECT m.id, m.direction, m.type, m.to_jid, m.to_name, m.body, m.status, m.created_at,
        u.name AS user_name, u.email AS user_email, d.name AS device_name
      FROM messages m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN devices d ON d.id = m.device_id
      ORDER BY m.created_at DESC, m.rowid DESC
      LIMIT 8
    `)
    .all();

  const memory = process.memoryUsage();
  const system = {
    uptime_seconds: Math.floor(process.uptime()),
    memory_rss: memory.rss,
    memory_heap_used: memory.heapUsed,
    db_size: getDbSize(),
    sessions: countConnected(),
    node_version: process.version,
    platform: `${os.type()} ${os.release()}`,
    cpus: os.cpus().length,
    load_1m: os.loadavg()[0],
    host_memory_total: os.totalmem(),
    host_memory_free: os.freemem(),
    started_at: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    now: now.toISOString(),
  };

  res.json({
    ok: true,
    data: {
      totals: {
        users: usersTotal,
        users_new_7d: usersNew7d,
        users_active_7d: usersActive7d,
        devices: devicesTotal,
        devices_connected: devicesConnected,
        messages: messagesTotal,
        sent: sentTotal,
        sent_today: sentToday,
        failed_today: failedToday,
        sent_7d: sent7d,
        failed_7d: failed7d,
        inbound_7d: inbound7d,
        scheduled,
        campaigns_active: campaignsActive,
        success_rate: successRate,
      },
      chart,
      plans,
      top_users: topUsers,
      recent_users: recentUsers,
      recent_messages: recentMessages,
      system,
    },
  });
});

router.get('/users', (req, res) => {
  const page = clampInt(req.query.page, 1, 100000, 1);
  const limit = clampInt(req.query.limit, 1, 100, 10);
  const offset = (page - 1) * limit;
  const today = new Date().toISOString().slice(0, 10);

  const where = ['1 = 1'];
  const params = [];

  const search = String(req.query.q || '').trim();
  if (search) {
    where.push('(u.name LIKE ? OR u.email LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  const plan = String(req.query.plan || '');
  if (PLANS.includes(plan)) {
    where.push('u.plan = ?');
    params.push(plan);
  }

  const whereSql = where.join(' AND ');
  const total = db
    .prepare(`SELECT COUNT(*) AS count FROM users u WHERE ${whereSql}`)
    .get(...params).count;

  const items = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.plan, u.is_admin, u.created_at,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) AS devices_total,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id AND d.status = 'connected') AS devices_connected,
        (SELECT COUNT(*) FROM messages m
          WHERE m.user_id = u.id AND m.direction = 'out'
            AND m.status IN ('sent', 'delivered', 'read')) AS sent_total,
        (SELECT COUNT(*) FROM messages m
          WHERE m.user_id = u.id AND m.direction = 'out'
            AND substr(m.created_at, 1, 10) = ?) AS sent_today,
        (SELECT MAX(m.created_at) FROM messages m WHERE m.user_id = u.id) AS last_activity
      FROM users u
      WHERE ${whereSql}
      ORDER BY u.created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(today, ...params, limit, offset);

  res.json({
    ok: true,
    data: {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

router.patch('/users/:id', (req, res) => {
  const plan = String(req.body?.plan || '');
  assert(PLANS.includes(plan), 400, 'Paket tidak valid.');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) throw httpError(404, 'Pengguna tidak ditemukan.');

  db.prepare('UPDATE users SET plan = ? WHERE id = ?').run(plan, user.id);
  res.json({ ok: true, data: { user: publicUser({ ...user, plan }) } });
});

router.get('/devices', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const items = db
    .prepare(`
      SELECT d.id, d.name, d.phone, d.status, d.connected_at, d.last_seen, d.created_at,
        u.id AS user_id, u.name AS user_name, u.email AS user_email,
        (SELECT COUNT(*) FROM messages m WHERE m.device_id = d.id AND m.created_at >= ?) AS messages_7d,
        (SELECT COUNT(*) FROM messages m
          WHERE m.device_id = d.id AND substr(m.created_at, 1, 10) = ?) AS messages_today
      FROM devices d
      JOIN users u ON u.id = d.user_id
      ORDER BY
        CASE d.status WHEN 'connected' THEN 0 WHEN 'connecting' THEN 1 ELSE 2 END,
        d.last_seen DESC,
        d.created_at DESC
    `)
    .all(sevenDaysAgo, today);

  res.json({
    ok: true,
    data: {
      items,
      total: items.length,
      connected: items.filter((device) => device.status === 'connected').length,
    },
  });
});

router.get('/messages', (req, res) => {
  const page = clampInt(req.query.page, 1, 100000, 1);
  const limit = clampInt(req.query.limit, 1, 100, 20);
  const offset = (page - 1) * limit;

  const where = ['1 = 1'];
  const params = [];

  const status = String(req.query.status || '');
  if (MESSAGE_STATUSES.includes(status)) {
    where.push('m.status = ?');
    params.push(status);
  }
  const direction = String(req.query.direction || '');
  if (direction === 'in' || direction === 'out') {
    where.push('m.direction = ?');
    params.push(direction);
  }
  const search = String(req.query.q || '').trim();
  if (search) {
    where.push('(m.body LIKE ? OR m.to_jid LIKE ? OR m.to_name LIKE ? OR u.name LIKE ? OR u.email LIKE ?)');
    const wildcard = `%${search}%`;
    params.push(wildcard, wildcard, wildcard, wildcard, wildcard);
  }

  const whereSql = where.join(' AND ');
  const total = db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM messages m
      JOIN users u ON u.id = m.user_id
      WHERE ${whereSql}
    `)
    .get(...params).count;

  const items = db
    .prepare(`
      SELECT m.id, m.direction, m.type, m.to_jid, m.to_name, m.body, m.status,
        m.created_at, m.sent_at, m.error,
        u.name AS user_name, u.email AS user_email, d.name AS device_name
      FROM messages m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN devices d ON d.id = m.device_id
      WHERE ${whereSql}
      ORDER BY m.created_at DESC, m.rowid DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset);

  res.json({
    ok: true,
    data: {
      items,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

export default router;