import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp, PASSWORD } from '../test-support/client.js';

const admin = { name: 'Boss', email: 'Boss@Example.test', password: 'long-enough-1' };

test('first admin needs the setup code, and setup then closes', async (t) => {
  const a = await startApp(t);
  const c = a.client();
  assert.equal((await c.get('/login')).location, '/setup');
  assert.equal((await c.post('/setup', { ...admin, code: 'wrong' })).status, 400);
  assert.equal((await c.post('/setup', { ...admin, password: 'short', code: 'CODE-123' })).status, 400);
  assert.equal(a.db.prepare('SELECT count(*) n FROM users').get().n, 0);
  assert.equal((await c.post('/setup', { ...admin, code: 'CODE-123' })).status, 303);
  assert.equal((await c.get('/')).status, 200);
  assert.equal((await a.client().post('/setup', { ...admin, email: 'x@example.test', code: 'CODE-123' })).location, '/login');
  assert.equal(a.db.prepare('SELECT count(*) n FROM users').get().n, 1);
  assert.equal((await a.client().post('/login', { email: 'boss@example.test', password: admin.password })).status, 303);
});
test('pages need a login', async (t) => {
  const a = await startApp(t);
  a.addUser();
  for (const p of ['/', '/customers', '/deadlines', '/alerts', '/admin/users', '/account'])
    assert.equal((await a.client().get(p)).location, '/login', p);
});
test('the sixth wrong password is blocked for 15 minutes', async (t) => {
  const a = await startApp(t);
  const me = await a.signIn();
  const c = a.client();
  for (let i = 0; i < 5; i++) assert.equal((await c.post('/login', { email: me.email, password: 'nope' })).status, 401);
  assert.equal((await c.post('/login', { email: me.email, password: PASSWORD })).status, 429);
  a.clock.now += 15 * 60_000 + 1;
  assert.equal((await c.post('/login', { email: me.email, password: PASSWORD })).status, 303);
});
test('staff cannot open admin pages', async (t) => {
  const a = await startApp(t);
  const staff = await a.signIn();
  for (const p of ['/admin/users', '/admin/types', '/admin/history']) assert.equal((await staff.get(p)).status, 403, p);
  assert.equal((await staff.post('/admin/users/new', { name: 'x' })).status, 403);
});
test('forms sent from another website are refused', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  assert.equal((await c.post('/logout', {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.post('/logout', {}, { origin: 'null' })).status, 403);
  assert.equal((await c.get('/')).status, 200);
  assert.equal((await c.post('/logout', {}, { origin: a.base })).status, 303);
  assert.equal((await c.get('/')).location, '/login');
});
test('sessions end after 7 days or when the person is deactivated', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const d = await a.signIn();
  a.db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(c.id);
  assert.equal((await c.get('/')).location, '/login');
  a.clock.now += 7 * 86_400_000 + 1;
  assert.equal((await d.get('/')).location, '/login');
});
test('cookies and pages carry safe settings', async (t) => {
  const a = await startApp(t, { secureCookies: true });
  const me = await a.signIn();
  const res = await a.client().post('/login', { email: me.email, password: PASSWORD });
  for (const flag of [/HttpOnly/, /SameSite=Lax/, /Secure/]) assert.match(res.headers.get('set-cookie'), flag);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
});
test('changing your password signs out your other devices', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const other = a.client();
  await other.post('/login', { email: c.email, password: PASSWORD });
  assert.equal((await c.post('/account', { current: 'wrong', password: 'brand-new-pass-1' })).status, 400);
  assert.equal((await c.post('/account', { current: PASSWORD, password: 'brand-new-pass-1' })).status, 303);
  assert.equal((await c.get('/')).status, 200);
  assert.equal((await other.get('/')).location, '/login');
});
