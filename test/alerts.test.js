import test from 'node:test';
import assert from 'node:assert/strict';
import { runAlerts } from '../src/alerts.js';
import { toUtcMs } from '../src/time.js';
import { seededDb } from '../test-support/seed.js';

const at = toUtcMs;
function setup(deadline) {
  const s = seededDb();
  s.staff = s.addUser({ name: 'Nok' });
  s.id = s.addDeadline({ staff_id: s.staff, ...deadline });
  s.to = () => s.db.prepare('SELECT user_id FROM alerts ORDER BY id').all().map((r) => r.user_id);
  return s;
}

test('visa alerts at 08:00 on the 45-day mark, once', () => {
  const s = setup({ due_date: '2027-02-15' }); // 45 days after 2027-01-01
  assert.equal(runAlerts(s.db, at('2027-01-01', '07:59')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-01', '08:00')), 1);
  assert.equal(runAlerts(s.db, at('2027-01-01', '08:01')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-10', '12:00')), 0);
});
test('app off across several alerts sends only one', () => {
  const s = setup({ due_date: '2027-02-15' });
  assert.equal(runAlerts(s.db, at('2027-02-09', '12:00')), 1);
  assert.equal(runAlerts(s.db, at('2027-02-09', '12:01')), 0);
});
test('a visa added 10 days before expiry alerts at once', () => {
  const s = setup({ due_date: '2027-01-11' });
  assert.equal(runAlerts(s.db, at('2027-01-01', '12:00')), 1);
});
test('a 14:00 meeting alerts at 13:00', () => {
  const s = setup({ type: 'meeting', due_date: '2027-01-05', due_time: '14:00' });
  assert.equal(runAlerts(s.db, at('2027-01-04', '13:59')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-04', '14:00')), 1);
  assert.equal(runAlerts(s.db, at('2027-01-05', '12:59')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-05', '13:00')), 1);
});
test('a meeting without a time alerts the day before and at 08:00 that day', () => {
  const s = setup({ type: 'meeting', due_date: '2027-01-05' });
  assert.equal(runAlerts(s.db, at('2027-01-04', '08:00')), 1);
  assert.equal(runAlerts(s.db, at('2027-01-05', '07:59')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-05', '08:00')), 1);
});
test('overdue alerts once each day from 08:00 the next day', () => {
  const s = setup({ due_date: '2027-01-05' });
  runAlerts(s.db, at('2027-01-05', '09:00'));
  assert.equal(runAlerts(s.db, at('2027-01-06', '07:59')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-06', '08:00')), 1);
  assert.equal(runAlerts(s.db, at('2027-01-06', '20:00')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-07', '07:00')), 0);
  assert.equal(runAlerts(s.db, at('2027-01-07', '08:00')), 1);
});
test('moving the date alerts again', () => {
  const s = setup({ due_date: '2027-02-15' });
  runAlerts(s.db, at('2027-01-01', '08:00'));
  s.db.prepare("UPDATE deadlines SET due_date = '2027-02-14' WHERE id = ?").run(s.id);
  assert.equal(runAlerts(s.db, at('2027-01-01', '08:05')), 1);
});
test('done and cancelled items never alert', () => {
  for (const status of ['done', 'cancelled'])
    assert.equal(runAlerts(setup({ due_date: '2027-01-05', status }).db, at('2027-01-10', '12:00')), 0);
});
test('falls back from deadline staff to customer staff to admins', () => {
  const s = seededDb();
  const gone = s.addUser({ active: 0 });
  const nok = s.addUser();
  const admin = s.addUser({ role: 'admin' });
  s.addUser({ role: 'admin', active: 0 });
  const c1 = s.addCustomer({ staff_id: nok });
  const c2 = s.addCustomer({ staff_id: gone });
  const a = s.addDeadline({ customer_id: c1, staff_id: gone, due_date: '2027-01-05' });
  const b = s.addDeadline({ customer_id: c2, due_date: '2027-01-05' });
  const c = s.addDeadline({ due_date: '2027-01-05' });
  runAlerts(s.db, at('2027-01-04', '09:00'));
  const to = (id) => s.db.prepare('SELECT user_id FROM alerts WHERE deadline_id = ?').all(id).map((r) => r.user_id);
  assert.deepEqual([to(a), to(b), to(c)], [[nok], [admin], [admin]]);
});
test('a newer alert for the same date replaces the unread one', () => {
  const s = setup({ due_date: '2027-01-05' });
  runAlerts(s.db, at('2027-01-06', '08:00'));
  runAlerts(s.db, at('2027-01-07', '08:00'));
  runAlerts(s.db, at('2027-01-08', '08:00'));
  assert.equal(s.db.prepare('SELECT count(*) n FROM alerts').get().n, 3);
  assert.equal(s.db.prepare('SELECT count(*) n FROM alerts WHERE read_at IS NULL').get().n, 1);
});
