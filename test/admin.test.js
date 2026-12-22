import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp, PASSWORD } from '../test-support/client.js';
import { runAlerts } from '../src/alerts.js';

const boss = { role: 'admin', name: 'Boss' };
const type = (a, id) => a.db.prepare('SELECT * FROM types WHERE id = ?').get(id);

test('a new type stores its timing and appears in the date form', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  const res = await c.post('/admin/types/new', [['name_en', 'House lease'], ['name_th', 'สัญญาเช่า'], ['amount', '2'], ['unit', 'hours'], ['amount', '10'], ['unit', 'days'], ['amount', ''], ['unit', 'days'], ['active', '1']]);
  assert.equal(res.status, 303);
  assert.deepEqual(JSON.parse(type(a, 7).offsets), [14400, 120]);
  assert.match((await c.get('/deadlines/new')).text, /House lease/);
});
test('bad timing is refused', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  for (const amount of ['', '-1', '1.5', 'abc', '99999'])
    assert.equal((await c.post('/admin/types/new', { name_en: 'X', name_th: 'X', amount, unit: 'days', active: '1' })).status, 400, amount);
});
test('new timing changes the next alerts', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  a.addDeadline({ type: 'other', due_date: '2027-01-11' }); // 20 days away
  assert.equal(runAlerts(a.db, a.clock.now), 0);
  await c.post(`/admin/types/${a.typeId('other')}`, { name_en: 'Other', name_th: 'อื่นๆ', amount: '20', unit: 'days', active: '1' });
  assert.equal(runAlerts(a.db, a.clock.now), 1);
});
test('a hidden type leaves the form but its dates still alert', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  const id = a.addDeadline({ type: 'other', title: 'Old one', due_date: '2026-12-23' });
  await c.post(`/admin/types/${a.typeId('other')}`, { name_en: 'Miscellany', name_th: 'อื่นๆ', amount: '1', unit: 'days' });
  assert.doesNotMatch((await c.get('/deadlines/new')).text, /<option[^>]*>Miscellany/);
  assert.match((await c.get(`/deadlines/${id}/edit`)).text, /<option[^>]*selected[^>]*>Miscellany/);
  assert.equal(runAlerts(a.db, a.clock.now), 1);
});
test('admins add people, who can then sign in', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  const nok = { name: 'Nok', email: 'Nok@example.test', role: 'staff', password: 'temporary-pass-1' };
  assert.equal((await c.post('/admin/users/new', nok)).status, 303);
  assert.equal((await c.post('/admin/users/new', nok)).status, 400, 'same email twice');
  assert.equal((await a.client().post('/login', { email: 'nok@example.test', password: nok.password })).status, 303);
  assert.ok(!JSON.stringify(a.db.prepare('SELECT * FROM audit').all()).includes(nok.password));
});
test('the last admin cannot be removed', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  const same = { name: 'Boss', email: c.email };
  assert.equal((await c.post(`/admin/users/${c.id}`, { ...same, role: 'staff', active: '1' })).status, 400);
  assert.equal((await c.post(`/admin/users/${c.id}`, { ...same, role: 'admin' })).status, 400);
  await a.signIn(boss);
  assert.equal((await c.post(`/admin/users/${c.id}`, { ...same, role: 'staff', active: '1' })).status, 303);
});
test('resetting a password signs that person out', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  const nok = await a.signIn({ name: 'Nok' });
  await c.post(`/admin/users/${nok.id}`, { name: 'Nok', email: nok.email, role: 'staff', active: '1', password: 'another-pass-22' });
  assert.equal((await nok.get('/')).location, '/login');
});
test('history shows changes and failed emails', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn(boss);
  await c.post('/customers/new', { name: 'Traceable' });
  a.addDeadline({ type: 'other', title: 'LostMail', due_date: '2026-12-23' });
  runAlerts(a.db, a.clock.now);
  a.db.exec("UPDATE alerts SET email_status = 'failed', email_error = 'mailbox full'");
  const { text } = await c.get('/admin/history');
  assert.match(text, /Traceable/); assert.match(text, /LostMail/); assert.match(text, /mailbox full/);
});
test('Thai is remembered at the next login', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  assert.match((await c.get('/')).text, /<html lang="en"/);
  await c.post('/language', { lang: 'th' });
  assert.match((await c.get('/')).text, /<html lang="th"/);
  const again = a.client();
  await again.post('/login', { email: c.email, password: PASSWORD });
  assert.match((await again.get('/')).text, /<html lang="th"/);
  assert.equal((await c.post('/language', { lang: 'xx' })).status, 400);
});
test('admins are told when email is not set up', async (t) => {
  const a = await startApp(t, { emailReady: false });
  const c = await a.signIn(boss);
  assert.match((await c.get('/')).text, /Email is not set up/);
  assert.doesNotMatch((await (await a.signIn()).get('/')).text, /Email is not set up/);
});
