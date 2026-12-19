// Provisioning akun + perangkat WA Gateway untuk Tristan AI. Idempoten; pola sama dengan scripts/provision-integrations.mjs.
import fs from 'node:fs'; import path from 'node:path'; import bcrypt from 'bcryptjs';
process.env.DATA_DIR = process.env.DATA_DIR || '/opt/wagateway/data';
const { db } = await import('/opt/wagateway/server/db.js'); const { randomToken, nowIso } = await import('/opt/wagateway/server/utils.js');
const DATA = path.resolve(process.env.DATA_DIR);
const backup = path.join(DATA, `tristan.db.pre-airouter-${Date.now()}`); await db.backup(backup);
const s = { email: 'airouter@tristan.center', name: 'Tristan AI', device: 'Tristan AI notif' };
let u = db.prepare('SELECT * FROM users WHERE email = ?').get(s.email); let userCreated = false, password = null;
if (!u) { const id = `usr_${randomToken('').replace(/[_-]/g,'').slice(0,16)}`; password = randomToken('twg');
  const exp = new Date(Date.now() + 10*365*24*3600*1000).toISOString();
  db.prepare(`INSERT INTO users (id,name,email,password_hash,plan,plan_expires_at,is_admin,is_demo,created_at) VALUES (?,?,?,?,'enterprise',?,0,0,?)`)
    .run(id, s.name, s.email, bcrypt.hashSync(password,10), exp, nowIso());
  u = db.prepare('SELECT * FROM users WHERE email = ?').get(s.email); userCreated = true; }
let d = db.prepare('SELECT * FROM devices WHERE user_id=? AND name=?').get(u.id, s.device); let deviceCreated = false;
if (!d) { const id = `dev_${randomToken('').replace(/[_-]/g,'').slice(0,16)}`; const t = nowIso();
  db.prepare(`INSERT INTO devices (id,user_id,name,status,token,webhook_url,webhook_secret,created_at,last_seen) VALUES (?,?,?,'disconnected',?,NULL,?,?,?)`)
    .run(id, u.id, s.device, randomToken('twg'), randomToken('whsec'), t, t);
  d = db.prepare('SELECT * FROM devices WHERE id=?').get(id); deviceCreated = true; }
// Kredensial ditulis ke direktori rahasia (B-11), bukan ke data/ aplikasi.
const secretsDir = process.env.TRISTAN_SECRETS_DIR || '/etc/tristan-secrets/wagateway';
const envDir = path.join(secretsDir, 'integration-env'); fs.mkdirSync(envDir, { recursive: true, mode: 0o700 });
const writeSecret = (file, content) => { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, content, { mode: 0o600 }); fs.renameSync(tmp, file); };
if (!fs.existsSync(path.join(envDir, 'airouter.env'))) {
  writeSecret(path.join(envDir, 'airouter.env'), `WAGATEWAY_BASE_URL=https://wagateway.tristan.center\nWAGATEWAY_TOKEN=${d.token}\n`);
}
if (password && !fs.existsSync(path.join(secretsDir, 'airouter-credentials.txt'))) {
  writeSecret(path.join(secretsDir, 'airouter-credentials.txt'),
    `WA Gateway untuk Tristan AI\nemail      : ${s.email}\nkata sandi : ${password}\nperangkat  : ${d.name} (${d.id})\n`);
}
console.log(JSON.stringify({ userCreated, userId: u.id, deviceCreated, deviceId: d.id, deviceStatus: d.status, backup }));
