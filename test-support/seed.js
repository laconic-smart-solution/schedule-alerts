import { openDb } from '../src/db.js';

export function seededDb() {
  const db = openDb(':memory:');
  const typeId = (code) => db.prepare('SELECT id FROM types WHERE code = ?').get(code).id;
  const addUser = (o = {}) => Number(db.prepare(
    'INSERT INTO users (email, name, password_hash, role, lang, active) VALUES (?, ?, ?, ?, ?, ?)')
    .run(o.email ?? `u${Math.random()}@example.test`, o.name ?? 'Staff', o.hash ?? 'x', o.role ?? 'staff', o.lang ?? 'en', o.active ?? 1).lastInsertRowid);
  const addCustomer = (o = {}) => Number(db.prepare(
    'INSERT INTO customers (name, passport_no, staff_id) VALUES (?, ?, ?)')
    .run(o.name ?? 'John Smith', o.passport_no ?? 'P1234567', o.staff_id ?? null).lastInsertRowid);
  const addDeadline = (o = {}) => Number(db.prepare(
    `INSERT INTO deadlines (customer_id, type_id, title, due_date, due_time, staff_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(o.customer_id ?? null, typeId(o.type ?? 'visa'), o.title ?? '', o.due_date, o.due_time ?? null, o.staff_id ?? null, o.status ?? 'open').lastInsertRowid);
  return { db, typeId, addUser, addCustomer, addDeadline };
}
