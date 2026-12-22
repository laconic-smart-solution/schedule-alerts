import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin','staff')),
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','th')), active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, nationality TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', passport_no TEXT NOT NULL DEFAULT '', passport_expiry TEXT,
  visa_type TEXT NOT NULL DEFAULT '', visa_expiry TEXT, staff_id INTEGER REFERENCES users(id),
  notes TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS types (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name_en TEXT NOT NULL, name_th TEXT NOT NULL,
  offsets TEXT NOT NULL, repeat_days INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS deadlines (
  id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), type_id INTEGER NOT NULL REFERENCES types(id),
  title TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL, due_time TEXT, staff_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  notes TEXT NOT NULL DEFAULT '', completed_on TEXT,
  rev INTEGER NOT NULL DEFAULT 0, archived_with INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS deadlines_open ON deadlines(status, due_date);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY, deadline_id INTEGER NOT NULL REFERENCES deadlines(id), user_id INTEGER NOT NULL REFERENCES users(id),
  alert_key TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, due_date TEXT NOT NULL, due_time TEXT, created_at INTEGER NOT NULL, read_at INTEGER,
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending','sent','failed','skipped')),
  email_attempts INTEGER NOT NULL DEFAULT 0, email_error TEXT, next_try_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (deadline_id, user_id, alert_key));
CREATE INDEX IF NOT EXISTS alerts_user ON alerts(user_id, read_at);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id INTEGER, details TEXT NOT NULL DEFAULT '');
`;

const days = (...list) => JSON.stringify(list.map((d) => d * 1440));
const TYPES = [
  ['visa', 'Visa expiry', 'วีซ่าหมดอายุ', days(45, 30, 15, 7, 1), null],
  ['report90', '90-day report', 'รายงานตัว 90 วัน', days(15, 7, 3, 1), 90],
  ['passport', 'Passport expiry', 'หนังสือเดินทางหมดอายุ', days(180, 90, 30), null],
  ['work_permit', 'Work permit expiry', 'ใบอนุญาตทำงานหมดอายุ', days(45, 30, 15, 7, 1), null],
  ['meeting', 'Meeting', 'ประชุม', JSON.stringify([1440, 60]), null],
  ['other', 'Other', 'อื่นๆ', days(7, 1), null],
];

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  const add = db.prepare('INSERT OR IGNORE INTO types (code, name_en, name_th, offsets, repeat_days) VALUES (?, ?, ?, ?, ?)');
  for (const row of TYPES) add.run(...row);
  return db;
}

// Runs fn as one unit: everything is saved, or nothing is.
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
