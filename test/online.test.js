// What the app needs before it can be opened to the internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp, PASSWORD } from '../test-support/client.js';
import { backupIfNeeded } from '../src/backup.js';
import { openDb } from '../src/db.js';
import { resetPassword } from '../src/reset-password.js';
import { readSettings } from '../src/settings.js';
import { toUtcMs } from '../src/time.js';

const guess = async (c, email, times) => { let last; for (let i = 0; i < times; i++) last = await c.post('/login', { email, password: 'wrong' }); return last; };

test('a stranger guessing passwords cannot lock staff out of their usual browser', async (t) => {
  const a = await startApp(t);
  const nok = await a.signIn();
  await nok.post('/logout');
  assert.equal((await guess(a.client(), nok.email, 6)).status, 429);
  assert.equal((await a.client().post('/login', { email: nok.email, password: PASSWORD })).status, 429, 'new browsers still wait');
  assert.equal((await nok.post('/login', { email: nok.email, password: PASSWORD })).status, 303);
});
test('a known browser is limited too, and is known only for its own person', async (t) => {
  const a = await startApp(t);
  const nok = await a.signIn();
  const other = await a.signIn();
  await nok.post('/logout');
  await guess(a.client(), other.email, 5);
  assert.equal((await nok.post('/login', { email: other.email, password: PASSWORD })).status, 429);
  assert.equal((await guess(nok, nok.email, 6)).status, 429);
});
test('the health check answers without a login and shows nothing', async (t) => {
  const a = await startApp(t);
  const res = await a.client().get('/healthz');
  assert.deepEqual([res.status, res.text], [200, 'ok']);
});
test('settings on Render: open to its network, its address, safe cookies', () => {
  const online = readSettings({ RENDER: 'true', RENDER_EXTERNAL_URL: 'https://x.onrender.com', PORT: '10000' });
  assert.deepEqual(online, { host: '0.0.0.0', port: 10000, baseUrl: 'https://x.onrender.com', secureCookies: true });
  assert.equal(readSettings({ RENDER: 'true', RENDER_EXTERNAL_URL: 'https://x.onrender.com', BASE_URL: 'https://alerts.company.test/' }).baseUrl, 'https://alerts.company.test');
  assert.deepEqual(readSettings({}), { host: '127.0.0.1', port: 3000, baseUrl: 'http://localhost:3000', secureCookies: false });
});
test('one backup a day, the newest 14 kept, and each can be opened', () => {
  const dir = mkdtempSync(join(tmpdir(), 'alerts-backup-'));
  try {
    const db = openDb(join(dir, 'a.db'));
    db.prepare("INSERT INTO customers (name) VALUES ('Kept')").run();
    const to = join(dir, 'backups');
    const day = (n) => toUtcMs('2027-01-01', '09:00') + n * 86_400_000;
    assert.ok(backupIfNeeded(db, to, day(0)));
    assert.equal(backupIfNeeded(db, to, day(0) + 60_000), null);
    writeFileSync(join(to, 'my-own-notes.txt'), 'x');
    for (let n = 1; n < 16; n++) backupIfNeeded(db, to, day(n));
    const files = readdirSync(to).filter((f) => f.endsWith('.db')).sort();
    assert.equal(files.length, 14);
    assert.deepEqual([files[0], files.at(-1)], ['alerts-2027-01-03.db', 'alerts-2027-01-16.db']);
    assert.ok(readdirSync(to).includes('my-own-notes.txt'), 'only its own files are removed');
    const copy = openDb(join(to, files.at(-1)));
    assert.equal(copy.prepare('SELECT name FROM customers').get().name, 'Kept');
    copy.close(); db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('a forgotten password can be reset from the server', async (t) => {
  const a = await startApp(t);
  const boss = await a.signIn({ role: 'admin' });
  assert.equal(await resetPassword(a.db, 'nobody@example.test'), null);
  const password = await resetPassword(a.db, boss.email.toUpperCase());
  assert.ok(password.length >= 14);
  assert.equal((await boss.get('/')).location, '/login');
  assert.equal((await a.client().post('/login', { email: boss.email, password })).status, 303);
  assert.ok(!JSON.stringify(a.db.prepare('SELECT * FROM audit').all()).includes(password));
});
