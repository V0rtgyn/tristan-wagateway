import express from 'express';
import { db } from '../db.js';

const router = express.Router();

router.get('/', (req, res) => {
  const userId = req.user.id;
  const today = new Date().toISOString().slice(0, 10);
  const startDate = new Date();
  startDate.setUTCDate(startDate.getUTCDate() - 6);
  const startDay = startDate.toISOString().slice(0, 10);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  const monthStartDay = monthStart.toISOString().slice(0, 10);

  const getCount = (sql, ...params) => db.prepare(sql).get(userId, ...params).count || 0;

  const totalMessages = getCount('SELECT COUNT(*) AS count FROM messages WHERE user_id = ?');
  const sentTotal = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'out' AND status IN ('sent', 'delivered', 'read')",
  );
  const sentToday = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'out' AND status IN ('sent', 'delivered', 'read') AND substr(created_at, 1, 10) = ?",
    today,
  );
  const failedToday = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'out' AND status = 'failed' AND substr(created_at, 1, 10) = ?",
    today,
  );
  const scheduled = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'out' AND status IN ('scheduled', 'pending', 'sending')",
  );
  const inboundToday = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'in' AND substr(created_at, 1, 10) = ?",
    today,
  );
  const sentThisMonth = getCount(
    "SELECT COUNT(*) AS count FROM messages WHERE user_id = ? AND direction = 'out' AND status IN ('sent', 'delivered', 'read') AND substr(created_at, 1, 10) >= ?",
    monthStartDay,
  );

  const deviceTotals = db
    .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN status = \'connected\' THEN 1 ELSE 0 END) AS connected FROM devices WHERE user_id = ?')
    .get(userId);

  const chartRows = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS day,
        SUM(CASE WHEN direction = 'out' AND status IN ('sent', 'delivered', 'read') THEN 1 ELSE 0 END) AS sent,
        SUM(CASE WHEN direction = 'out' AND status = 'failed' THEN 1 ELSE 0 END) AS failed,
        SUM(CASE WHEN direction = 'in' THEN 1 ELSE 0 END) AS incoming
      FROM messages
      WHERE user_id = ? AND substr(created_at, 1, 10) >= ?
      GROUP BY substr(created_at, 1, 10)
    `)
    .all(userId, startDay);

  const chartMap = new Map(chartRows.map((row) => [row.day, row]));
  const chart = [];
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - i);
    const key = date.toISOString().slice(0, 10);
    const row = chartMap.get(key);
    chart.push({
      date: key,
      sent: row?.sent || 0,
      failed: row?.failed || 0,
      incoming: row?.incoming || 0,
    });
  }

  const recent = db
    .prepare(`
      SELECT m.*, d.name AS device_name
      FROM messages m
      LEFT JOIN devices d ON d.id = m.device_id
      WHERE m.user_id = ?
      ORDER BY m.created_at DESC, m.rowid DESC
      LIMIT 6
    `)
    .all(userId);

  const devices = db
    .prepare('SELECT id, name, phone, status, connected_at, last_seen FROM devices WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId);

  const campaigns = db
    .prepare(`
      SELECT c.*, d.name AS device_name
      FROM campaigns c
      LEFT JOIN devices d ON d.id = c.device_id
      WHERE c.user_id = ? AND c.status IN ('scheduled', 'processing')
      ORDER BY c.scheduled_at ASC
      LIMIT 3
    `)
    .all(userId);

  res.json({
    ok: true,
    data: {
      totals: {
        messages: totalMessages,
        sent: sentTotal,
        today_sent: sentToday,
        today_failed: failedToday,
        scheduled,
        inbound_today: inboundToday,
        sent_this_month: sentThisMonth,
      },
      devices: {
        total: deviceTotals.total || 0,
        connected: deviceTotals.connected || 0,
        items: devices,
      },
      chart,
      recent,
      campaigns,
      today,
    },
  });
});

export default router;