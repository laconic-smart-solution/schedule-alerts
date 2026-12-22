import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from '../test-support/client.js';

const open = (a) => a.db.prepare(
  `SELECT d.*, t.code FROM deadlines d JOIN types t ON t.id = d.type_id WHERE d.status = 'open' ORDER BY d.id`).all();
const customer = (a, id = 1) => a.db.prepare('SELECT * FROM customers WHERE id = ?').get(id);

test('a visa expiry typed on the customer becomes one deadline that moves with it', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  assert.equal((await c.post('/customers/new', { name: 'John', visa_expiry: '2027-03-01', passport_expiry: '2030-01-01' })).location, '/customers/1');
  assert.deepEqual(open(a).map((d) => [d.code, d.due_date]).sort(), [['passport', '2030-01-01'], ['visa', '2027-03-01']]);
  await c.post('/customers/1/edit', { name: 'John', visa_expiry: '2027-04-01', passport_expiry: '2030-01-01' });
  assert.deepEqual(open(a).filter((d) => d.code === 'visa').map((d) => d.due_date), ['2027-04-01']);
  await c.post('/customers/1/edit', { name: 'John', visa_expiry: '', passport_expiry: '2030-01-01' });
  assert.deepEqual(open(a).map((d) => d.code), ['passport']);
});
test('editing the visa deadline updates the customer', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', visa_expiry: '2027-03-01' });
  const d = open(a)[0];
  await c.post(`/deadlines/${d.id}/edit`, { type_id: d.type_id, customer_id: 1, due_date: '2027-05-05' });
  assert.equal(customer(a).visa_expiry, '2027-05-05');
});
test('a second open visa date for one customer is refused', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', visa_expiry: '2027-03-01' });
  assert.equal((await c.post('/deadlines/new', { type_id: a.typeId('visa'), customer_id: 1, due_date: '2027-06-01' })).status, 400);
  assert.equal(open(a).length, 1);
});
test('editing a customer does not bring back a finished visa date', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', visa_expiry: '2027-03-01' });
  await c.post('/deadlines/1/done', { completed_on: '2026-12-22' });
  await c.post('/customers/1/edit', { name: 'John B', visa_expiry: '2027-03-01' });
  assert.equal(open(a).length, 0);
});
test('an impossible date is refused and the form keeps what was typed', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  for (const date of ['2027-02-30', '2570-03-01']) {
    const res = await c.post('/customers/new', { name: 'Keep Me', visa_expiry: date });
    assert.equal(res.status, 400);
    assert.match(res.text, /value="Keep Me"/);
  }
  assert.equal((await c.post('/customers/new', { name: '  ' })).status, 400);
  assert.equal((await c.post('/deadlines/new', { type_id: a.typeId('other'), due_date: '' })).status, 400);
  assert.equal((await c.post('/deadlines/new', { type_id: a.typeId('meeting'), due_date: '2027-01-01', due_time: '25:00' })).status, 400);
  assert.equal((await c.post('/deadlines/new', { type_id: 999, due_date: '2027-01-01' })).status, 400);
  assert.equal(customer(a), undefined);
});
test('names are shown as text, never run as code', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: '<script>x</script>', visa_expiry: '2026-12-25' });
  for (const p of ['/', '/customers', '/customers/1', '/deadlines', '/deadlines/1/edit']) {
    const { text, status } = await c.get(p);
    assert.equal(status, 200, p);
    assert.ok(text.includes('&lt;script&gt;x'), p);
    assert.ok(!text.includes('<script>x'), p);
  }
});
test('finishing a 90-day report suggests the next date, saved only after a check', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John' });
  await c.post('/deadlines/new', { type_id: a.typeId('report90'), customer_id: 1, staff_id: c.id, due_date: '2026-12-25' });
  assert.match((await c.get('/deadlines/1/done')).text, /value="2027-03-22"/);
  assert.match((await c.post('/deadlines/1/done', { completed_on: '2026-12-20', next_date: '2027-03-22', recalculate: '1' })).text, /value="2027-03-20"/);
  assert.equal((await c.post('/deadlines/1/done', { completed_on: '2026-12-22', next_date: '2027-03-22' })).status, 400);
  assert.deepEqual(open(a).map((d) => d.id), [1]);
  assert.equal((await c.post('/deadlines/1/done', { completed_on: '2026-12-22', next_date: '2027-03-22', checked: '1' })).status, 303);
  assert.deepEqual(open(a).map((d) => [d.id, d.due_date, d.staff_id, d.customer_id]), [[2, '2027-03-22', c.id, 1]]);
  await c.post('/deadlines/1/done', { completed_on: '2026-12-22', next_date: '2027-03-22', checked: '1' });
  assert.equal(open(a).length, 1, 'pressing Done twice must not create two');
});
test('finishing a visa can record the new expiry', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', visa_expiry: '2026-12-30' });
  await c.post('/deadlines/1/done', { completed_on: '2026-12-22', next_date: '2027-12-30', checked: '1' });
  assert.equal(customer(a).visa_expiry, '2027-12-30');
  assert.deepEqual(open(a).map((d) => d.due_date), ['2027-12-30']);
});
test('a mistaken Done can be undone', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/deadlines/new', { type_id: a.typeId('other'), title: 'Tax', due_date: '2026-12-25' });
  await c.post('/deadlines/1/done', { completed_on: '2026-12-22' });
  assert.equal(open(a).length, 0);
  await c.post('/deadlines/1/reopen');
  assert.equal(open(a).length, 1);
});
test('archiving asks first, then cancels open dates', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', visa_expiry: '2027-03-01' });
  assert.match((await c.get('/customers/1/archive')).text, /John/);
  assert.equal(open(a).length, 1);
  await c.post('/customers/1/archive');
  assert.equal(open(a).length, 0);
  assert.doesNotMatch((await c.get('/customers')).text, /John/);
  assert.equal((await c.post('/customers/1/edit', { name: 'John', visa_expiry: '2027-09-01' })).status, 404);
  assert.equal((await c.post('/deadlines/1/reopen')).status, 400);
});
test('changes are recorded without copying the passport number', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  await c.post('/customers/new', { name: 'John', passport_no: 'AB999', visa_expiry: '2027-03-01' });
  await c.post('/customers/1/edit', { name: 'John', passport_no: 'CD888', visa_expiry: '2027-04-01' });
  const rows = a.db.prepare('SELECT * FROM audit ORDER BY id').all();
  assert.ok(rows.length >= 2 && rows.every((r) => r.user_id === c.id));
  const text = JSON.stringify(rows);
  assert.match(text, /2027-03-01.*2027-04-01/);
  assert.match(text, /passport_no/);
  assert.doesNotMatch(text, /AB999|CD888/);
});
test('unknown records give a clear 404', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  for (const p of ['/customers/99', '/customers/abc', '/deadlines/99/edit', '/nothing']) assert.equal((await c.get(p)).status, 404, p);
});
test('customers can be searched', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  a.addCustomer({ name: 'Anna 100%' }); a.addCustomer({ name: 'Boris' });
  const { text } = await c.post('/customers/search', { q: '100%' });
  assert.match(text, /Anna/); assert.doesNotMatch(text, /Boris/);
});
test('a new date has no type until someone chooses it', async (t) => {
  const a = await startApp(t);
  const c = await a.signIn();
  assert.match((await c.get('/deadlines/new')).text, /<select name="type_id" required><option value="" selected>/);
  assert.doesNotMatch((await c.get('/deadlines/new?type=5')).text, /<option value="" selected>Choose/);
  assert.equal((await c.post('/deadlines/new', { type_id: '', due_date: '2027-01-01' })).status, 400);
});
