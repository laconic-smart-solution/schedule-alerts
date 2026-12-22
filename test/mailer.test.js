import test from 'node:test';
import assert from 'node:assert/strict';
import { runAlerts } from '../src/alerts.js';
import { sendPending, makeTransport } from '../src/mailer.js';
import { dictionaries, timeLeft } from '../src/i18n.js';
import { toUtcMs } from '../src/time.js';
import { seededDb } from '../test-support/seed.js';

const MIN = 60_000;
const now = toUtcMs('2027-01-01', '08:00');
function setup(users = [{ email: 'a@example.test' }]) {
  const s = seededDb();
  const c = s.addCustomer();
  s.ids = users.map((u) => s.addDeadline({ customer_id: c, staff_id: s.addUser(u), due_date: '2027-01-08' }));
  runAlerts(s.db, now);
  s.rows = () => s.db.prepare('SELECT * FROM alerts ORDER BY id').all();
  return s;
}
const fake = (fail = () => false) => {
  const sent = [];
  return { sent, sendMail: async (m) => { if (fail(m)) throw new Error('server down'); sent.push(m); } };
};

test('sends once, in the reader\'s language, without the passport number', async () => {
  const s = setup([{ email: 'en@example.test' }, { email: 'th@example.test', lang: 'th' }]);
  const tr = fake();
  assert.deepEqual(await sendPending(s.db, tr, now), { sent: 2, failed: 0 });
  assert.deepEqual(await sendPending(s.db, tr, now + MIN), { sent: 0, failed: 0 });
  assert.match(tr.sent[0].subject, /Visa expiry.*John Smith/);
  assert.match(tr.sent[0].text, /8 Jan 2027/);
  assert.match(tr.sent[0].text, /7 days/);
  assert.match(tr.sent[1].text, /วีซ่า/);
  assert.doesNotMatch(JSON.stringify(tr.sent), /P1234567/);
});
test('retries after 1, 5, 15 and 60 minutes, then hourly for a day, then gives up and keeps the alert', async () => {
  const s = setup();
  const tr = fake(() => true);
  let time = now;
  await sendPending(s.db, tr, time);
  for (const wait of [1, 5, 15, 60, 60, 60]) {
    assert.equal((await sendPending(s.db, tr, time + wait * MIN - 1)).failed, 0, `early at ${wait}`);
    time += wait * MIN;
    assert.equal((await sendPending(s.db, tr, time)).failed, 1);
    assert.equal(s.rows()[0].email_status, 'pending');
  }
  await sendPending(s.db, tr, now + 1440 * MIN);
  assert.equal(s.rows()[0].email_status, 'failed');
  assert.match(s.rows()[0].email_error, /server down/);
  assert.equal(s.rows()[0].read_at, null);
});
test('one bad address does not stop the others', async () => {
  const s = setup([{ email: 'bad@example.test' }, { email: 'good@example.test' }]);
  const tr = fake((m) => m.to === 'bad@example.test');
  assert.deepEqual(await sendPending(s.db, tr, now), { sent: 1, failed: 1 });
});
test('does not email about work already done', async () => {
  const s = setup([{}, {}]);
  s.db.prepare("UPDATE deadlines SET status = 'done' WHERE id = ?").run(s.ids[0]);
  assert.equal((await sendPending(s.db, fake(), now)).sent, 1);
  assert.deepEqual(s.rows().map((r) => r.email_status), ['skipped', 'sent']);
});
test('does not send a pile of old emails when email is set up later', async () => {
  const s = setup();
  assert.equal((await sendPending(s.db, fake(), now + 3 * 1440 * MIN)).sent, 0);
  assert.equal(s.rows()[0].email_status, 'skipped');
});
test('without email settings alerts wait and nothing breaks', async () => {
  const s = setup();
  assert.equal(makeTransport({}), null);
  assert.deepEqual(await sendPending(s.db, null, now), { sent: 0, failed: 0 });
  assert.equal(s.rows()[0].email_status, 'pending');
});
test('English and Thai have the same texts', () => {
  assert.deepEqual(Object.keys(dictionaries.en).sort(), Object.keys(dictionaries.th).sort());
  for (const [k, v] of Object.entries(dictionaries.en))
    assert.deepEqual((v.match(/\{\w+\}/g) ?? []).sort(), (dictionaries.th[k].match(/\{\w+\}/g) ?? []).sort(), k);
});
test('describes time left', () => {
  const left = (d, tm, n) => timeLeft('en', d, tm, n);
  assert.equal(left('2027-01-01', null, now), 'today');
  assert.equal(left('2027-01-02', null, now), 'tomorrow');
  assert.equal(left('2026-12-31', null, now), '1 day overdue');
  assert.equal(left('2026-12-30', '09:00', now), '2 days overdue');
  assert.equal(left('2027-01-01', '09:00', now), 'in 60 minutes');
  assert.equal(left('2027-01-01', '14:00', now), 'in 6 hours');
  assert.equal(left('2027-01-01', '07:00', now), 'time has passed');
});
