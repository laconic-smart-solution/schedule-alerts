import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';

const SERVER = fileURLToPath(new URL('../src/server.js', import.meta.url));
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'alerts-server-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
}
function start(t, dir, port) {
  const app = spawn(process.execPath, [SERVER], { env: { SystemRoot: process.env.SystemRoot, PORT: String(port), DB_PATH: join(dir, 'a.db') } });
  const ended = new Promise((ok) => app.on('exit', ok));
  t.after(async () => { app.kill(); await ended; }); // also when the test fails
  return { app, ended };
}

test('a second copy stops before it checks alerts or sends email', async (t) => {
  const dir = folder();
  const first = createServer().listen(0, '127.0.0.1');
  await new Promise((ok) => first.on('listening', ok));
  t.after(() => first.close());
  const db = openDb(join(dir, 'a.db'));
  db.exec("INSERT INTO users (email, name, password_hash, role) VALUES ('a@example.test', 'A', 'x', 'admin')");
  db.exec("INSERT INTO deadlines (type_id, due_date) VALUES (1, '2020-01-01')");
  const code = await start(t, dir, first.address().port).ended;
  assert.equal(code, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM alerts').get().n, 0);
  assert.ok(!existsSync(join(dir, 'backups')) && !existsSync(join(dir, 'app.pid')));
  db.close();
});
test('the running app writes its process number, so it can be switched off', async (t) => {
  const dir = folder();
  const free = createServer().listen(0, '127.0.0.1');
  await new Promise((ok) => free.on('listening', ok));
  const { port } = free.address();
  await new Promise((ok) => free.close(ok));
  const { app } = start(t, dir, port);
  await new Promise((ok) => app.stdout.once('data', ok));
  assert.equal(Number(readFileSync(join(dir, 'app.pid'), 'utf8')), app.pid);
});
