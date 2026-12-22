import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.js';

test('seeds six types once with the agreed timings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'alerts-'));
  try {
    const file = join(dir, 'sub', 'a.db');
    openDb(file).close();
    const db = openDb(file);
    const types = Object.fromEntries(db.prepare('SELECT * FROM types').all().map((r) => [r.code, r]));
    db.close();
    assert.equal(Object.keys(types).length, 6);
    const days = (c) => JSON.parse(types[c].offsets).map((m) => m / 1440);
    assert.deepEqual(days('visa'), [45, 30, 15, 7, 1]);
    assert.deepEqual(days('work_permit'), [45, 30, 15, 7, 1]);
    assert.deepEqual(days('report90'), [15, 7, 3, 1]);
    assert.deepEqual(days('passport'), [180, 90, 30]);
    assert.deepEqual(days('other'), [7, 1]);
    assert.deepEqual(JSON.parse(types.meeting.offsets), [1440, 60]);
    assert.equal(types.report90.repeat_days, 90);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
