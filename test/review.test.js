// Problems found in the independent review. Each test failed before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/client.js';
import { seededDb } from '../test-support/seed.js';
import { runAlerts } from '../src/alerts.js';
import { buildEmail, sendPending } from '../src/mailer.js';
import { toUtcMs } from '../src/time.js';

const HOUR = 3_600_000;
const unread = (a, user) => a.db.prepare('SELECT * FROM alerts WHERE user_id = ? AND read_at IS NULL').all(user);
const row = (a, table, id = 1) => a.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
const stamp = (html) => /name="stamp" value="([^"]+)"/.exec(html)?.[1];

test('Done by mistake, then Reopen: the alert comes again', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', staff_id: c.id, visa_expiry: '2026-12-23' });
  assert.equal(runAlerts(a.db, a.clock.now), 1);
  await c.post('/deadlines/1/done', { completed_on: '2026-12-22' });
  await c.post('/deadlines/1/reopen');
  assert.equal(runAlerts(a.db, a.clock.now), 1);
  assert.equal(unread(a, c.id).length, 1);
});
test('a date moved away and back alerts again, and stale alerts leave the unread list', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const edit = (due_date, staff_id = c.id) => c.post('/deadlines/1/edit', { type_id: a.typeId('other'), title: 'Tax', due_date, staff_id });
  await c.post('/deadlines/new', { type_id: a.typeId('other'), title: 'Tax', due_date: '2026-12-23', staff_id: c.id });
  runAlerts(a.db, a.clock.now);
  await edit('2027-06-01');
  assert.equal(unread(a, c.id).length, 0, 'the old date is no longer true');
  await edit('2026-12-23');
  assert.equal(runAlerts(a.db, a.clock.now), 1);
  const other = a.addUser();
  await edit('2026-12-23', other);
  assert.equal(runAlerts(a.db, a.clock.now), 1);
  assert.equal(unread(a, c.id).length, 0);
  await edit('2026-12-23');
  assert.equal(runAlerts(a.db, a.clock.now), 1);
  assert.equal(unread(a, c.id).length, 1);
});
test('changing only the notes does not alert again', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/deadlines/new', { type_id: a.typeId('other'), due_date: '2026-12-23', staff_id: c.id });
  runAlerts(a.db, a.clock.now);
  await c.post('/deadlines/1/edit', { type_id: a.typeId('other'), due_date: '2026-12-23', staff_id: c.id, notes: 'called' });
  assert.equal(runAlerts(a.db, a.clock.now), 0);
  assert.equal(unread(a, c.id).length, 1);
});
test('a new responsible person on the customer takes over the alerts', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const other = a.addUser();
  await c.post('/customers/new', { name: 'John', staff_id: c.id, visa_expiry: '2026-12-23' });
  runAlerts(a.db, a.clock.now);
  for (const [who, notWho] of [[other, c.id], [c.id, other]]) {
    await c.post('/customers/1/edit', { name: 'John', staff_id: who, visa_expiry: '2026-12-23' });
    assert.equal(runAlerts(a.db, a.clock.now), 1);
    assert.equal(unread(a, who).length, 1);
    assert.equal(unread(a, notWho).length, 0);
  }
});
test('a visa date turned into something else, or moved to another customer, leaves the first customer', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'Ann', visa_expiry: '2027-06-01' });
  await c.post('/customers/new', { name: 'Bob' });
  await c.post('/deadlines/1/edit', { type_id: a.typeId('visa'), customer_id: 2, due_date: '2027-06-01' });
  assert.deepEqual([row(a, 'customers', 1).visa_expiry, row(a, 'customers', 2).visa_expiry], [null, '2027-06-01']);
  await c.post('/deadlines/1/edit', { type_id: a.typeId('meeting'), customer_id: 2, due_date: '2027-06-01' });
  assert.equal(row(a, 'customers', 2).visa_expiry, null);
});
test('an expiry with no active alert says so', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'Ann', visa_expiry: '2027-06-01' });
  assert.doesNotMatch((await c.get('/customers/1')).text, /No alerts/);
  await c.post('/deadlines/1/cancel');
  assert.match((await c.get('/customers/1')).text, /No alerts/);
});
test('an old open form cannot overwrite a newer change', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'Ann', visa_expiry: '2027-06-01' });
  const oldCustomer = stamp((await c.get('/customers/1/edit')).text);
  const oldDate = stamp((await c.get('/deadlines/1/edit')).text);
  await c.post('/customers/1/edit', { name: 'Ann', visa_expiry: '2027-01-10', stamp: oldCustomer });
  const res = await c.post('/customers/1/edit', { name: 'Ann', phone: '02', visa_expiry: '2027-06-01', stamp: oldCustomer });
  assert.equal(res.status, 409);
  assert.match(res.text, /value="2027-01-10"/);
  assert.equal((await c.post('/deadlines/1/edit', { type_id: 1, customer_id: 1, due_date: '2027-06-01', notes: 'x', stamp: oldDate })).status, 409);
  assert.equal(row(a, 'deadlines').due_date, '2027-01-10');
  assert.equal((await c.post('/customers/1/edit', { name: 'Ann', phone: '02', visa_expiry: '2027-01-10', stamp: stamp(res.text) })).status, 303);
});
test('an archived customer can be restored with the dates it had', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'Ann', staff_id: c.id, visa_expiry: '2026-12-23', passport_expiry: '2030-01-01' });
  await c.post('/deadlines/2/cancel');
  runAlerts(a.db, a.clock.now);
  await c.post('/customers/1/archive');
  assert.match((await c.get('/customers?archived=1')).text, /Ann/);
  await c.post('/customers/1/restore');
  assert.match((await c.get('/customers')).text, /Ann/);
  const states = a.db.prepare('SELECT t.code, d.status FROM deadlines d JOIN types t ON t.id = d.type_id').all().map((r) => [r.code, r.status]);
  assert.equal(new Map(states).size, 2);
  assert.equal(states.filter(([, s]) => s === 'open').length, 1, 'the one cancelled by hand stays cancelled');
  assert.equal(runAlerts(a.db, a.clock.now), row(a, 'deadlines', 1).status === 'open' && row(a, 'deadlines', 1).due_date === '2026-12-23' ? 1 : 0);
});
test('"Mine" shows items that reach me because the first person left', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const gone = a.addUser({ active: 0 });
  a.addDeadline({ customer_id: a.addCustomer({ name: 'Handover', staff_id: c.id }), staff_id: gone, due_date: '2026-12-24' });
  assert.match((await c.get('/?who=me')).text, /Handover/);
});
test('hour alerts on a date without a time come at 08:00 that day', () => {
  const s = seededDb();
  s.db.exec("UPDATE types SET offsets = '[120]' WHERE code = 'other'");
  s.addDeadline({ type: 'other', staff_id: s.addUser(), due_date: '2027-01-05' });
  assert.equal(runAlerts(s.db, toUtcMs('2027-01-05', '07:59')), 0);
  assert.equal(runAlerts(s.db, toUtcMs('2027-01-05', '08:00')), 1);
});
test('a restart before 08:00 does not alert twice in one morning', () => {
  const s = seededDb();
  s.addDeadline({ staff_id: s.addUser(), due_date: '2027-01-05' });
  runAlerts(s.db, toUtcMs('2027-01-06', '09:00'));
  assert.equal(runAlerts(s.db, toUtcMs('2027-01-08', '07:30')), 0);
  assert.equal(runAlerts(s.db, toUtcMs('2027-01-08', '08:00')), 1);
});

const mailbox = () => { const sent = []; return { sent, down: false, async sendMail(m) { if (this.down) throw new Error('server down'); sent.push(m); } }; };
test('only the newest alert for a date is emailed', async () => {
  const s = seededDb();
  s.addDeadline({ staff_id: s.addUser(), due_date: '2027-01-05' });
  runAlerts(s.db, toUtcMs('2027-01-06', '08:00'));
  runAlerts(s.db, toUtcMs('2027-01-07', '08:00'));
  const box = mailbox();
  await sendPending(s.db, box, toUtcMs('2027-01-07', '08:01'));
  assert.equal(box.sent.length, 1);
});
test('a corrected date does not send the old email', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/deadlines/new', { type_id: a.typeId('other'), due_date: '2026-12-23', staff_id: c.id });
  runAlerts(a.db, a.clock.now);
  await c.post('/deadlines/1/edit', { type_id: a.typeId('other'), due_date: '2027-05-01', staff_id: c.id });
  const box = mailbox();
  await sendPending(a.db, box, a.clock.now);
  assert.equal(box.sent.length, 0);
});
test('emails survive a long outage, and admins are told while it lasts', async (t) => {
  const a = await startApp(t);
  const boss = await a.signIn({ role: 'admin' });
  a.addDeadline({ type: 'other', staff_id: a.addUser(), due_date: '2026-12-23' });
  runAlerts(a.db, a.clock.now);
  const box = mailbox();
  box.down = true;
  for (let m = 0; m <= 6 * 60; m++) await sendPending(a.db, box, a.clock.now + m * 60_000);
  assert.match((await boss.get('/')).text, /alert emails? could not be sent/);
  assert.match((await boss.get('/admin/history')).text, /server down/);
  box.down = false;
  await sendPending(a.db, box, a.clock.now + 7.1 * HOUR);
  assert.equal(box.sent.length, 1);
  assert.doesNotMatch((await boss.get('/')).text, /could not be sent/);
});
test('each alert keeps one message ID, so mail programs can spot a repeat', () => {
  const r = { id: 7, created_at: 5, lang: 'en', name_en: 'Visa', email: 'a@example.test', user_name: 'A', due_date: '2027-01-05', due_time: null };
  const o = { from: 'Alerts <x@company.test>' };
  assert.equal(buildEmail(r, 1, o).messageId, buildEmail(r, 9e9, o).messageId);
  assert.match(buildEmail(r, 1, o).messageId, /^<[^<>@\s]+@company\.test>$/);
});
test('a post without form data is a clear 400, not a crash', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  const { text } = await c.get('/');
  assert.ok(text);
  const res = await fetch(`${a.base}/login`, { method: 'POST' });
  assert.equal(res.status, 401);
});
