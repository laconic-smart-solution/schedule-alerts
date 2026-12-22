import { createHash } from 'node:crypto';
import { logChange } from './auth.js';
import { isValidDate } from './time.js';

// These dates live on the customer and in the deadline list, and are kept the same.
export const LINKED = { visa: 'visa_expiry', passport: 'passport_expiry' };

export const text = (v, max = 200) => String((Array.isArray(v) ? v[0] : v) ?? '').trim().slice(0, max);
export const line = (v, max) => text(v, max).replace(/\s+/g, ' ');
export const idOrNull = (v) => (/^\d{1,15}$/.test(text(v)) ? Number(text(v)) : null);

export function checkDate(t, errors, key, value, required = false) {
  if (!value) { if (required) errors.push(t('error.required', { field: t(key) })); }
  else if (!isValidDate(value)) errors.push(t('error.date', { field: t(key) }));
}

const LIST = `
  SELECT d.*, t.code, t.name_en, t.name_th, t.repeat_days, c.name AS customer, c.archived,
    COALESCE(s.name, cs.name) AS staff_name
  FROM deadlines d JOIN types t ON t.id = d.type_id LEFT JOIN customers c ON c.id = d.customer_id
  LEFT JOIN users s ON s.id = d.staff_id AND s.active = 1
  LEFT JOIN users cs ON cs.id = c.staff_id AND cs.active = 1`;
export const getDeadline = (db, id) => db.prepare(`${LIST} WHERE d.id = ?`).get(id);
export function listDeadlines(db, { status = 'open', mine = null, typeId = null, customerId = null } = {}) {
  const closed = status !== 'open';
  return db.prepare(`${LIST} WHERE (d.status = 'open') = ? AND (? IS NULL OR COALESCE(s.id, cs.id) = ?)
    AND (? IS NULL OR d.type_id = ?) AND (? IS NULL OR d.customer_id = ?)
    ORDER BY d.due_date ${closed ? 'DESC' : ''}, d.due_time, d.id LIMIT ${closed ? 200 : -1}`)
    .all(closed ? 0 : 1, mine, mine, typeId, typeId, customerId, customerId);
}

export const activeTypes = (db, keep = null) => db.prepare('SELECT * FROM types WHERE active = 1 OR id = ? ORDER BY id').all(keep);
export const staffList = (db, keep = null) => db.prepare('SELECT id, name FROM users WHERE active = 1 OR id = ? ORDER BY name').all(keep);
export const activeCustomers = (db) => db.prepare('SELECT id, name FROM customers WHERE archived = 0 ORDER BY name').all();

export const openLinked = (db, customerId, code, exceptId = 0) => db.prepare(`
  SELECT d.* FROM deadlines d JOIN types t ON t.id = d.type_id
  WHERE d.status = 'open' AND d.customer_id = ? AND t.code = ? AND d.id <> ? ORDER BY d.id LIMIT 1`).get(customerId, code, exceptId);

// Alerts already sent no longer fit, so they leave the unread list and the schedule starts again.
export function restartAlerts(db, id, nowMs) {
  db.prepare('UPDATE deadlines SET rev = rev + 1 WHERE id = ?').run(id);
  db.prepare('UPDATE alerts SET read_at = ? WHERE deadline_id = ? AND read_at IS NULL').run(nowMs, id);
}

// A fingerprint sent with each edit form, to notice when someone else saved in between.
export const stampOf = (row, keys) => createHash('sha256').update(JSON.stringify(keys.map((k) => row[k] ?? null))).digest('hex').slice(0, 20);

// A closed date needs no more attention, so its alerts leave the unread count.
export function closeDeadline(db, userId, id, status, nowMs, completedOn = null) {
  db.prepare('UPDATE deadlines SET status = ?, completed_on = ? WHERE id = ?').run(status, completedOn, id);
  db.prepare('UPDATE alerts SET read_at = ? WHERE deadline_id = ? AND read_at IS NULL').run(nowMs, id);
  logChange(db, userId, status === 'done' ? 'done' : 'cancel', 'deadline', id, completedOn ?? '');
}

export function insertDeadline(db, userId, d) {
  const id = Number(db.prepare(`INSERT INTO deadlines (customer_id, type_id, title, due_date, due_time, staff_id, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(d.customer_id, d.type_id, d.title ?? '', d.due_date, d.due_time ?? null, d.staff_id ?? null, d.notes ?? '').lastInsertRowid);
  logChange(db, userId, 'create', 'deadline', id, [d.title, d.due_date, d.due_time].filter(Boolean).join(' '));
  return id;
}

// Called when a customer's visa or passport date changed.
export function syncExpiry(db, userId, customerId, code, date, nowMs) {
  const current = openLinked(db, customerId, code);
  if (!date) {
    if (current) closeDeadline(db, userId, current.id, 'cancelled', nowMs);
  } else if (current) {
    db.prepare('UPDATE deadlines SET due_date = ? WHERE id = ?').run(date, current.id);
    restartAlerts(db, current.id, nowMs);
    logChange(db, userId, 'update', 'deadline', current.id, `due_date: ${current.due_date} → ${date}`);
  } else {
    const type = db.prepare('SELECT id FROM types WHERE code = ?').get(code);
    insertDeadline(db, userId, { customer_id: customerId, type_id: type.id, due_date: date });
  }
}

// Describes a change for the history. Private fields are named but their values are not copied.
const PRIVATE = new Set(['passport_no', 'email', 'phone', 'notes']);
export const describeChange = (before, after) => Object.keys(after)
  .filter((k) => (before[k] ?? '') !== (after[k] ?? ''))
  .map((k) => (PRIVATE.has(k) ? k : `${k}: ${before[k] ?? '-'} → ${after[k] ?? '-'}`)).join('; ');
