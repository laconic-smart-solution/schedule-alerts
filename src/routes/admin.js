import { Router } from 'express';
import { MIN_PASSWORD, endAllSessions, hashPassword, httpError, logChange } from '../auth.js';
import { transaction } from '../db.js';
import { describeChange, idOrNull, line, text } from '../records.js';

export const isEmail = (s) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(s);
const list = (v) => (v === undefined ? [] : [v].flat());
const UNIT = { days: { minutes: 1440, max: 730 }, hours: { minutes: 60, max: 72 } };

// Rows of "number + unit" to minutes, longest first. Returns null when a row is wrong or none is filled in.
export function parseTiming(amounts, units) {
  const minutes = new Set();
  for (const [i, raw] of list(amounts).entries()) {
    const amount = text(raw);
    if (!amount) continue;
    const unit = Object.hasOwn(UNIT, list(units)[i]) ? UNIT[list(units)[i]] : null;
    if (!unit || !/^\d+$/.test(amount) || Number(amount) > unit.max) return null;
    minutes.add(Number(amount) * unit.minutes);
  }
  return minutes.size ? [...minutes].sort((a, b) => b - a) : null;
}
const timingRows = (minutes) => minutes.map((m) => (m % 1440 === 0 ? { amount: m / 1440, unit: 'days' } : { amount: m / 60, unit: 'hours' }));

export function adminRoutes({ db }) {
  const r = Router();
  const get = (table, req) => {
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(idOrNull(req.params.id));
    if (!row) throw httpError(404);
    return row;
  };

  // Staff
  const userForm = (res, person, values, errors = []) => res.status(errors.length ? 400 : 200).render('admin-user', { person, values, errors });
  async function saveUser(req, res, person) {
    const b = req.body;
    const v = { name: line(b.name), email: line(b.email), role: b.role === 'admin' ? 'admin' : 'staff', active: person && !b.active ? 0 : 1 };
    const password = String(b.password ?? '');
    const errors = [];
    if (!v.name) errors.push(req.t('error.required', { field: req.t('field.name') }));
    if (!isEmail(v.email)) errors.push(req.t('error.email'));
    if ((password || !person) && password.length < MIN_PASSWORD) errors.push(req.t('error.password'));
    const hash = !errors.length && password ? await hashPassword(password) : null;
    // Checked after hashing so nothing can change between these checks and the save.
    if (db.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').get(v.email, person?.id ?? 0)) errors.push(req.t('error.emailUsed'));
    if (person && (v.role !== 'admin' || !v.active)
      && !db.prepare("SELECT 1 FROM users WHERE role = 'admin' AND active = 1 AND id <> ?").get(person.id)) errors.push(req.t('error.lastAdmin'));
    if (errors.length) return userForm(res, person, v, errors);
    transaction(db, () => {
      if (person) {
        db.prepare('UPDATE users SET name = ?, email = ?, role = ?, active = ?, password_hash = COALESCE(?, password_hash) WHERE id = ?')
          .run(v.name, v.email, v.role, v.active, hash, person.id);
        if (hash || !v.active) endAllSessions(db, person.id);
        logChange(db, req.user.id, 'update', 'user', person.id, [`${v.name}: ${describeChange(person, v)}`, hash && 'password'].filter(Boolean).join('; '));
      } else {
        const id = Number(db.prepare('INSERT INTO users (name, email, role, password_hash, lang) VALUES (?, ?, ?, ?, ?)')
          .run(v.name, v.email, v.role, hash, req.user.lang).lastInsertRowid);
        logChange(db, req.user.id, 'create', 'user', id, v.name);
      }
    });
    res.redirect(303, '/admin/users');
  }
  r.get('/users', (req, res) => res.render('admin-users', { people: db.prepare('SELECT * FROM users ORDER BY active DESC, name').all() }));
  r.get('/users/new', (req, res) => userForm(res, null, { role: 'staff', active: 1 }));
  r.post('/users/new', (req, res) => saveUser(req, res, null));
  r.get('/users/:id', (req, res) => { const p = get('users', req); userForm(res, p, p); });
  r.post('/users/:id', (req, res) => saveUser(req, res, get('users', req)));

  // Date types
  const typeForm = (res, type, values, errors = []) => res.status(errors.length ? 400 : 200).render('admin-type', { type, values, errors });
  function saveType(req, res, type) {
    const b = req.body;
    const v = { name_en: line(b.name_en), name_th: line(b.name_th), repeat_days: text(b.repeat_days) || null, active: b.active ? 1 : 0 };
    const errors = [];
    for (const k of ['name_en', 'name_th']) if (!v[k]) errors.push(req.t('error.required', { field: req.t(`types.${k}`) }));
    const minutes = parseTiming(b.amount, b.unit);
    if (!minutes) errors.push(req.t('error.timing'));
    if (v.repeat_days !== null) {
      if (/^\d{1,4}$/.test(v.repeat_days) && Number(v.repeat_days) >= 1 && Number(v.repeat_days) <= 3650) v.repeat_days = Number(v.repeat_days);
      else errors.push(req.t('error.repeat'));
    }
    if (errors.length) {
      const rows = list(b.amount).map((amount, i) => ({ amount, unit: list(b.unit)[i] }));
      return typeForm(res, type, { ...v, rows }, errors);
    }
    v.offsets = JSON.stringify(minutes);
    transaction(db, () => {
      if (type) {
        db.prepare('UPDATE types SET name_en = ?, name_th = ?, repeat_days = ?, active = ?, offsets = ? WHERE id = ?')
          .run(v.name_en, v.name_th, v.repeat_days, v.active, v.offsets, type.id);
        logChange(db, req.user.id, 'update', 'type', type.id, `${v.name_en}: ${describeChange(type, v)}`);
      } else {
        const id = Number(db.prepare('INSERT INTO types (name_en, name_th, repeat_days, active, offsets) VALUES (?, ?, ?, ?, ?)')
          .run(v.name_en, v.name_th, v.repeat_days, v.active, v.offsets).lastInsertRowid);
        logChange(db, req.user.id, 'create', 'type', id, v.name_en);
      }
    });
    res.redirect(303, '/admin/types');
  }
  const withRows = (x) => ({ ...x, rows: timingRows(JSON.parse(x.offsets)) });
  r.get('/types', (req, res) => res.render('admin-types', { types: db.prepare('SELECT * FROM types ORDER BY id').all().map(withRows) }));
  r.get('/types/new', (req, res) => typeForm(res, null, { active: 1, rows: [] }));
  r.post('/types/new', (req, res) => saveType(req, res, null));
  r.get('/types/:id', (req, res) => { const x = get('types', req); typeForm(res, x, withRows(x)); });
  r.post('/types/:id', (req, res) => saveType(req, res, get('types', req)));

  r.get('/history', (req, res) => res.render('admin-history', {
    changes: db.prepare('SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300').all(),
    failed: db.prepare(`SELECT a.*, u.name AS person, d.title, t.name_en, t.name_th, c.name AS customer FROM alerts a
      JOIN users u ON u.id = a.user_id JOIN deadlines d ON d.id = a.deadline_id JOIN types t ON t.id = d.type_id
      LEFT JOIN customers c ON c.id = d.customer_id WHERE a.email_status = 'failed' OR (a.email_status = 'pending' AND a.email_attempts > 0) ORDER BY a.id DESC LIMIT 100`).all(),
  }));
  return r;
}
