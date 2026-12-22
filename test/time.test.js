import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidDate, isValidTime, addDays, daysBetween, toUtcMs, toBangkok } from '../src/time.js';

test('rejects impossible and badly written dates', () => {
  for (const bad of ['2027-02-30', '2027-13-01', '22/12/2026', '', null, undefined, '2027-2-3'])
    assert.equal(isValidDate(bad), false, String(bad));
  assert.equal(isValidDate('2028-02-29'), true);
});
test('rejects a Buddhist year typed by mistake', () => assert.equal(isValidDate('2569-12-22'), false));
test('checks times', () => {
  assert.equal(isValidTime('23:59'), true);
  assert.equal(isValidTime('24:00'), false);
  assert.equal(isValidTime('9:00'), false);
});
test('adds and counts days', () => {
  assert.equal(addDays('2026-12-22', 90), '2027-03-22');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(daysBetween('2026-12-22', '2027-01-01'), 10);
  assert.equal(daysBetween('2026-12-22', '2026-12-21'), -1);
});
test('converts Thailand time to UTC and back', () => {
  const ms = toUtcMs('2027-01-01', '08:00');
  assert.equal(ms, Date.UTC(2027, 0, 1, 1));
  assert.deepEqual(toBangkok(ms), { date: '2027-01-01', time: '08:00' });
  assert.equal(toBangkok(Date.UTC(2026, 11, 31, 18)).date, '2027-01-01');
});
