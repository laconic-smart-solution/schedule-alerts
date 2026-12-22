import { addDays, toBangkok, toUtcMs } from './time.js';
import { transaction } from './db.js';

const DAY_MIN = 1440;
const ALERT_TIME = '08:00';

// The alert that applies right now, or null. Only the latest one passed counts,
// so staff get one alert after downtime instead of every one that was missed.
// The key includes rev, which goes up when the date, person or type changes, so alerts start again.
export function dueAlertKey({ due_date, due_time, rev = 0 }, offsets, nowMs) {
  const dueKey = `${due_date}T${due_time ?? ''}:${rev}`;
  if (nowMs >= toUtcMs(addDays(due_date, 1), ALERT_TIME)) {
    const { date, time } = toBangkok(nowMs);
    return time >= ALERT_TIME ? `overdue:${date}:${dueKey}` : null;
  }
  const passed = offsets.filter((minutes) => {
    if (due_time) return nowMs >= toUtcMs(due_date, due_time) - minutes * 60_000;
    // Without a time, "2 hours before" means 08:00 on the day itself.
    return nowMs >= toUtcMs(addDays(due_date, -Math.floor(minutes / DAY_MIN)), ALERT_TIME);
  });
  return passed.length ? `before:${Math.min(...passed)}:${dueKey}` : null;
}

export function runAlerts(db, nowMs) {
  const open = db.prepare(`
    SELECT d.id, d.due_date, d.due_time, d.rev, t.offsets, s.id AS staff, cs.id AS customer_staff
    FROM deadlines d JOIN types t ON t.id = d.type_id
    LEFT JOIN customers c ON c.id = d.customer_id
    LEFT JOIN users s ON s.id = d.staff_id AND s.active = 1
    LEFT JOIN users cs ON cs.id = c.staff_id AND cs.active = 1
    WHERE d.status = 'open'`).all();
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all().map((r) => r.id);
  const add = db.prepare(`INSERT OR IGNORE INTO alerts (deadline_id, user_id, alert_key, rev, due_date, due_time, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  // One unread alert per date: ten overdue days should not look like ten problems.
  const replace = db.prepare('UPDATE alerts SET read_at = ? WHERE deadline_id = ? AND user_id = ? AND id < ? AND read_at IS NULL');
  return transaction(db, () => {
    let created = 0;
    for (const d of open) {
      const key = dueAlertKey(d, JSON.parse(d.offsets), nowMs);
      if (!key) continue;
      const one = d.staff ?? d.customer_staff;
      for (const user of one ? [one] : admins) {
        const { changes, lastInsertRowid } = add.run(d.id, user, key, d.rev, d.due_date, d.due_time, nowMs);
        if (!changes) continue;
        created++;
        replace.run(nowMs, d.id, user, lastInsertRowid);
      }
    }
    return created;
  });
}
