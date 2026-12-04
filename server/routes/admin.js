import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { db, recordPlanHistory } from '../db.js';
import { publicUser } from '../auth.js';
import { countConnected } from '../devices.js';
import { PAID_PLAN_IDS, PLAN_CATALOG, isPaidPlan, paymentMethodLabel } from '../plans.js';
import { assert, clampInt, httpError } from '../utils.js';

const router = express.Router();

const PLANS = PLAN_CATALOG.map((plan) => plan.id);
const PAID_PLAN_FILTER = PAID_PLAN_IDS.map(() => '?').join(', ');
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

const PLAN_PRICING = Object.fromEntries(PLAN_CATALOG.map((plan) => [plan.id, plan.price]));

const planPrice = (plan) => PLAN_PRICING[plan] || 0;

function getFinance(now = new Date()) {
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  // Akun owner dan demo tidak dihitung. Paket berbayar yang sudah kedaluwarsa
  // tetapi belum disapu oleh scheduler diperlakukan sebagai paket gratis.
  const rows = db
    .prepare(`
      SELECT
        CASE
          WHEN plan IN (${PAID_PLAN_FILTER}) AND plan_expires_at IS NOT NULL AND plan_expires_at <= ?
            THEN 'free'
          ELSE plan
        END AS plan,
        COUNT(*) AS count
      FROM users
      WHERE is_admin = 0 AND is_demo = 0
      GROUP BY 1
    `)
    .all(...PAID_PLAN_IDS, nowIso);
  const counts = Object.fromEntries(PLANS.map((plan) => [plan, 0]));
  for (const row of rows) {
    if (counts[row.plan] !== undefined) counts[row.plan] = row.count;
  }

  const customers = PLANS.reduce((sum, plan) => sum + counts[plan], 0);
  const paying = PAID_PLAN_IDS.reduce((sum, plan) => sum + counts[plan], 0);
  const mrr = PLANS.reduce((sum, plan) => sum + counts[plan] * planPrice(plan), 0);
  const byPlan = PLANS.map((plan) => ({
    plan,
    price: planPrice(plan),
    customers: counts[plan],
    mrr: counts[plan] * planPrice(plan),
    share: mrr ? Math.round(((counts[plan] * planPrice(plan)) / mrr) * 1000) / 10 : 0,
  }));

  const changes30d = db
    .prepare(`
      SELECT ph.from_plan, ph.to_plan
      FROM plan_history ph
      JOIN users u ON u.id = ph.user_id
      WHERE u.is_admin = 0 AND u.is_demo = 0 AND ph.created_at >= ?
    `)
    .all(thirtyDaysAgo);

  let upgrades = 0;
  let downgrades = 0;
  let newPaid = 0;
  let churned = 0;
  let netMrr = 0;
  for (const change of changes30d) {
    const delta = planPrice(change.to_plan) - planPrice(change.from_plan);
    netMrr += delta;
    const wasPaying = isPaidPlan(change.from_plan);
    const nowPaying = isPaidPlan(change.to_plan);
    if (wasPaying && !nowPaying) churned += 1;
    if (!wasPaying && nowPaying) newPaid += 1;
    if (delta > 0) upgrades += 1;
    if (delta < 0) downgrades += 1;
  }

  const recentChanges = db
    .prepare(`
      SELECT ph.id, ph.from_plan, ph.to_plan, ph.source, ph.created_at,
        u.name AS user_name, u.email AS user_email
      FROM plan_history ph
      JOIN users u ON u.id = ph.user_id
      WHERE u.is_admin = 0 AND u.is_demo = 0
      ORDER BY ph.created_at DESC, ph.rowid DESC
      LIMIT 8
    `)
    .all();

  const payments = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN p.status = 'success' THEN p.amount ELSE 0 END), 0) AS gross_total,
        COALESCE(SUM(CASE WHEN p.status = 'success' THEN COALESCE(p.net_amount, p.amount) ELSE 0 END), 0) AS net_total,
        COALESCE(SUM(CASE WHEN p.status = 'success' AND COALESCE(p.paid_at, p.updated_at, p.created_at) >= ? THEN p.amount ELSE 0 END), 0) AS gross_30d,
        COALESCE(SUM(CASE WHEN p.status = 'success' AND COALESCE(p.paid_at, p.updated_at, p.created_at) >= ? THEN COALESCE(p.net_amount, p.amount) ELSE 0 END), 0) AS net_30d,
        COALESCE(SUM(CASE WHEN p.status = 'success' THEN COALESCE(p.fee, 0) ELSE 0 END), 0) AS fees_total,
        COUNT(*) AS payments_total,
        COALESCE(SUM(CASE WHEN p.status = 'success' THEN 1 ELSE 0 END), 0) AS payments_success,
        COALESCE(SUM(CASE WHEN p.status IN ('pending', 'processing') THEN 1 ELSE 0 END), 0) AS payments_pending,
        COALESCE(SUM(CASE WHEN p.status = 'failed' THEN 1 ELSE 0 END), 0) AS payments_failed,
        COALESCE(SUM(CASE WHEN p.status IN ('pending', 'processing') THEN p.amount ELSE 0 END), 0) AS pending_amount
      FROM payments p
      JOIN users u ON u.id = p.user_id
      WHERE u.is_admin = 0 AND u.is_demo = 0
    `)
    .get(thirtyDaysAgo, thirtyDaysAgo);

  const recentPayments = db
    .prepare(`
      SELECT p.id, p.order_id, p.plan, p.months, p.amount, p.fee, p.net_amount,
        p.pay_method, p.bank_code, p.status, p.paid_at, p.created_at,
        u.name AS user_name, u.email AS user_email
      FROM payments p
      JOIN users u ON u.id = p.user_id
      WHERE u.is_admin = 0 AND u.is_demo = 0
      ORDER BY COALESCE(p.paid_at, p.created_at) DESC, p.rowid DESC
      LIMIT 8
    `)
    .all()
    .map((payment) => ({
      ...payment,
      pay_method_label: paymentMethodLabel(payment.pay_method, payment.bank_code),
    }));

  const trendStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1)).toISOString();
  const revenueRows = db
    .prepare(`
      SELECT substr(COALESCE(p.paid_at, p.created_at), 1, 7) AS month,
        SUM(p.amount) AS gross,
        SUM(COALESCE(p.net_amount, p.amount)) AS net
      FROM payments p
      JOIN users u ON u.id = p.user_id
      WHERE p.status = 'success' AND u.is_admin = 0 AND u.is_demo = 0
        AND COALESCE(p.paid_at, p.created_at) >= ?
      GROUP BY month
    `)
    .all(trendStart);
  const revenueMap = new Map(revenueRows.map((row) => [row.month, row]));
  const revenueTrend = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))
      .toISOString()
      .slice(0, 7);
    const row = revenueMap.get(month);
    revenueTrend.push({ month, gross: row?.gross || 0, net: row?.net || 0 });
  }

  return {
    mrr,
    arr: mrr * 12,
    arpu: paying ? Math.round(mrr / paying) : 0,
    customers,
    paying,
    free: counts.free,
    by_plan: byPlan,
    revenue: {
      gross_30d: payments.gross_30d,
      net_30d: payments.net_30d,
      gross_total: payments.gross_total,
      net_total: payments.net_total,
      fees_total: payments.fees_total,
      pending_amount: payments.pending_amount,
      total: payments.payments_total,
      success: payments.payments_success,
      pending: payments.payments_pending,
      failed: payments.payments_failed,
    },
    revenue_trend: revenueTrend,
    recent_payments: recentPayments,
    recent_changes: recentChanges,
    changes_30d: {
      upgrades,
      downgrades,
      new_paid: newPaid,
      churned,
      net_mrr: netMrr,
    },
  };
}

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
      SELECT u.id, u.name, u.email, u.plan, u.is_admin, u.is_demo, u.plan_expires_at, u.created_at,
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
      finance: getFinance(now),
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
      SELECT u.id, u.name, u.email, u.plan, u.is_admin, u.is_demo, u.plan_expires_at, u.created_at,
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

  if (plan !== user.plan) {
    db.transaction(() => {
      // Perubahan manual oleh owner tidak memiliki masa berlaku. Hapus tanggal
      // kedaluwarsa agar paket tidak langsung diturunkan oleh penyapu otomatis.
      db.prepare('UPDATE users SET plan = ?, plan_expires_at = NULL WHERE id = ?').run(plan, user.id);
      recordPlanHistory(user.id, user.plan, plan, {
        source: 'admin',
        changedBy: req.user?.id || null,
      });
    })();
  }
  res.json({ ok: true, data: { user: publicUser({ ...user, plan, plan_expires_at: null }) } });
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