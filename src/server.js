import { randomBytes } from 'node:crypto';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createApp } from './app.js';
import { openDb } from './db.js';
import { makeTransport } from './mailer.js';
import { startScheduler } from './scheduler.js';
import { readSettings } from './settings.js';

const { env } = process;
const root = fileURLToPath(new URL('..', import.meta.url));
const { host, port, baseUrl, secureCookies } = readSettings(env);

const dbFile = resolve(root, env.DB_PATH || 'data/alerts.db');
const db = openDb(dbFile);
const transport = makeTransport(env);
const setupCode = randomBytes(5).toString('hex').toUpperCase();
const app = createApp({ db, setupCode, baseUrl, secureCookies, emailReady: Boolean(transport) });

const pidFile = join(dirname(dbFile), 'app.pid');
let stopAlerts = () => {};
const server = app.listen(port, host, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the app already running?` : error);
    process.exit(1);
  }
  // Only the copy that owns the port sends alerts. A second one would email everyone twice.
  stopAlerts = startScheduler(db, transport, { from: env.MAIL_FROM || env.SMTP_USER, baseUrl, backupDir: join(dirname(dbFile), 'backups') });
  writeFileSync(pidFile, String(process.pid));
  console.log(`Schedule Alerts is running: ${baseUrl}`);
  if (!db.prepare('SELECT 1 FROM users').get()) console.log(`First time here? Setup code: ${setupCode}`);
  if (!transport) console.log('Email is not set up. Alerts appear in the app only.');
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  stopAlerts();
  rmSync(pidFile, { force: true });
  server.close(() => { db.close(); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref(); // do not wait for a stuck visitor
});
