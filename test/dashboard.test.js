import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/client.js';
import { groupDeadlines } from '../src/routes/dashboard.js';
import { runAlerts } from '../src/alerts.js';
import { addDays } from '../src/time.js';

test('each date lands in one group', () => {
  const rows = [-1, 0, 1, 7, 8, 30, 31].map((n) => ({ n, due_date: addDays('2026-12-22', n) }));
  const g = groupDeadlines(rows, '2026-12-22');
  assert.deepEqual(Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.map((r) => r.n)])),
    { overdue: [-1], today: [0], week: [1, 7], month: [8, 30] });
});
test('filters by person and type', async (t) => {
  const a = await startApp(t);
  const me = await a.signIn();
  const cust = a.addCustomer({ name: 'ViaCustomer', staff_id: me.id });
  a.addDeadline({ title: 'MineTitle', staff_id: me.id, type: 'other', due_date: '2026-12-23' });
  a.addDeadline({ customer_id: cust, due_date: '2026-12-24' });
  a.addDeadline({ title: 'TheirTitle', staff_id: a.addUser(), type: 'other', due_date: '2026-12-23' });
  const all = (await me.get('/')).text;
  assert.match(all, /TheirTitle/);
  const mine = (await me.get('/?who=me')).text;
  assert.match(mine, /MineTitle/); assert.match(mine, /ViaCustomer/); assert.doesNotMatch(mine, /TheirTitle/);
  assert.doesNotMatch((await me.get(`/?type=${a.typeId('visa')}`)).text, /MineTitle/);
});
test('later company dates can still be found', async (t) => {
  const a = await startApp(t);
  const me = await a.signIn();
  a.addDeadline({ title: 'FarAway', type: 'other', due_date: '2027-12-01' });
  assert.doesNotMatch((await me.get('/')).text, /FarAway/);
  assert.match((await me.get('/deadlines')).text, /FarAway/);
});
test('people see and mark only their own alerts', async (t) => {
  const a = await startApp(t);
  const me = await a.signIn();
  const other = await a.signIn();
  a.addDeadline({ title: 'MyAlert', type: 'other', staff_id: me.id, due_date: '2026-12-23' });
  a.addDeadline({ title: 'MyAlert2', type: 'other', staff_id: me.id, due_date: '2026-12-23' });
  runAlerts(a.db, a.clock.now);
  assert.match((await me.get('/alerts')).text, /MyAlert/);
  assert.doesNotMatch((await other.get('/alerts')).text, /MyAlert/);
  assert.match((await me.get('/')).text, /data-unread="2"/);
  assert.equal((await other.post('/alerts/1/read')).status, 404);
  assert.equal((await me.post('/alerts/1/read')).status, 303);
  assert.match((await me.get('/')).text, /data-unread="1"/);
  await other.post('/alerts/read-all');
  assert.match((await me.get('/')).text, /data-unread="1"/);
  await me.post('/alerts/read-all');
  assert.doesNotMatch((await me.get('/')).text, /data-unread/);
});
