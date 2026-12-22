import { Router } from 'express';
import { httpError, logChange } from '../auth.js';
import { transaction } from '../db.js';
import {
  LINKED, activeTypes, checkDate, closeDeadline, describeChange, idOrNull, line, listDeadlines, openLinked, restartAlerts, staffList, stampOf, syncExpiry, text,
} from '../records.js';

const LINES = ['name', 'nationality', 'email', 'phone', 'passport_no', 'visa_type'];
const COLUMNS = [...LINES, 'passport_expiry', 'visa_expiry', 'staff_id', 'notes'];

export function customerRoutes({ db, now }) {
  const r = Router();
  const find = (req) => {
    const row = db.prepare('SELECT c.*, u.name AS staff_name FROM customers c LEFT JOIN users u ON u.id = c.staff_id WHERE c.id = ?').get(idOrNull(req.params.id));
    if (!row) throw httpError(404);
    return row;
  };
  const findActive = (req) => { const c = find(req); if (c.archived) throw httpError(404, 'error.archived'); return c; };

  function list(res, q, archived = false) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const customers = db.prepare(`
      SELECT c.*, u.name AS staff_name, (SELECT min(due_date) FROM deadlines d WHERE d.customer_id = c.id AND d.status = 'open') AS next_date
      FROM customers c LEFT JOIN users u ON u.id = c.staff_id
      WHERE c.archived = ?2 AND (c.name LIKE ?1 ESCAPE '\\' OR c.nationality LIKE ?1 ESCAPE '\\' OR c.phone LIKE ?1 ESCAPE '\\'
        OR c.email LIKE ?1 ESCAPE '\\' OR c.passport_no LIKE ?1 ESCAPE '\\') ORDER BY c.name COLLATE NOCASE`).all(like, archived ? 1 : 0);
    res.render('customers', { customers, q, archived });
  }
  function read(req) {
    const values = { stamp: text(req.body.stamp) || undefined, notes: text(req.body.notes, 5000), staff_id: idOrNull(req.body.staff_id) };
    for (const k of LINES) values[k] = line(req.body[k]);
    for (const k of Object.values(LINKED)) values[k] = text(req.body[k]) || null;
    const errors = [];
    if (!values.name) errors.push(req.t('error.required', { field: req.t('field.name') }));
    for (const k of Object.values(LINKED)) checkDate(req.t, errors, `field.${k}`, values[k]);
    if (values.staff_id && !db.prepare('SELECT 1 FROM users WHERE id = ?').get(values.staff_id)) errors.push(req.t('error.choice', { field: req.t('field.staff') }));
    return { values, errors };
  }
  const form = (res, customer, values, errors = [], status = errors.length ? 400 : 200) => res.status(status)
    .render('customer-form', { customer, values, errors, stamp: values.stamp ?? (customer && stampOf(customer, COLUMNS)), staff: staffList(db, values.staff_id) });

  r.get('/', (req, res) => list(res, '', req.query.archived === '1'));
  // Searching uses a form post so names and passport numbers stay out of web addresses.
  r.get('/search', (req, res) => res.redirect(303, '/customers'));
  r.post('/search', (req, res) => list(res, line(req.body.q)));

  r.get('/new', (req, res) => form(res, null, { staff_id: req.user.id }));
  r.post('/new', (req, res) => {
    const { values, errors } = read(req);
    if (errors.length) return form(res, null, values, errors);
    const id = transaction(db, () => {
      const added = Number(db.prepare(`INSERT INTO customers (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`)
        .run(...COLUMNS.map((k) => values[k])).lastInsertRowid);
      logChange(db, req.user.id, 'create', 'customer', added, values.name);
      for (const [code, k] of Object.entries(LINKED)) if (values[k]) syncExpiry(db, req.user.id, added, code, values[k], now());
      return added;
    });
    res.redirect(303, `/customers/${id}`);
  });

  r.get('/:id', (req, res) => {
    const customer = find(req);
    res.render('customer', {
      customer, noAlert: Object.entries(LINKED).filter(([code, k]) => customer[k] && !openLinked(db, customer.id, code)).map(([, k]) => k), types: activeTypes(db).filter((x) => !LINKED[x.code]),
      open: listDeadlines(db, { customerId: customer.id }), closed: listDeadlines(db, { status: 'closed', customerId: customer.id }),
    });
  });
  r.get('/:id/edit', (req, res) => { const c = findActive(req); form(res, c, c); });
  r.post('/:id/edit', (req, res) => {
    const before = findActive(req);
    const { values: { stamp, ...values }, errors } = read(req);
    if (stamp && stamp !== stampOf(before, COLUMNS)) return form(res, before, before, [req.t('error.stale')], 409);
    if (errors.length) return form(res, before, { ...values, stamp }, errors);
    transaction(db, () => {
      db.prepare(`UPDATE customers SET ${COLUMNS.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...COLUMNS.map((k) => values[k]), before.id);
      const change = describeChange(before, values);
      if (change) logChange(db, req.user.id, 'update', 'customer', before.id, `${values.name}: ${change}`);
      if (values.staff_id !== before.staff_id) {
        const theirs = db.prepare(`SELECT id FROM deadlines WHERE customer_id = ? AND status = 'open'
          AND (staff_id IS NULL OR staff_id IN (SELECT id FROM users WHERE active = 0))`).all(before.id);
        for (const d of theirs) restartAlerts(db, d.id, now());
      }
      // Only a changed date touches the deadlines, so a finished one is not brought back.
      for (const [code, k] of Object.entries(LINKED)) if (values[k] !== before[k]) syncExpiry(db, req.user.id, before.id, code, values[k], now());
    });
    res.redirect(303, `/customers/${before.id}`);
  });
  r.get('/:id/archive', (req, res) => {
    const c = findActive(req);
    res.render('confirm', {
      title: req.t('archive.title', { name: c.name }), help: req.t('archive.help', { n: listDeadlines(db, { customerId: c.id }).length }),
      button: req.t('action.archive'), back: `/customers/${c.id}`,
    });
  });
  r.post('/:id/archive', (req, res) => {
    const c = findActive(req);
    transaction(db, () => {
      for (const d of listDeadlines(db, { customerId: c.id })) {
        closeDeadline(db, req.user.id, d.id, 'cancelled', now());
        db.prepare('UPDATE deadlines SET archived_with = 1 WHERE id = ?').run(d.id);
      }
      db.prepare('UPDATE customers SET archived = 1 WHERE id = ?').run(c.id);
      logChange(db, req.user.id, 'archive', 'customer', c.id, c.name);
    });
    res.redirect(303, '/customers');
  });
  // Brings back the dates that archiving cancelled, but not ones cancelled by hand before that.
  r.post('/:id/restore', (req, res) => {
    const c = find(req);
    if (c.archived) transaction(db, () => {
      for (const d of db.prepare('SELECT id FROM deadlines WHERE customer_id = ? AND archived_with = 1').all(c.id)) {
        db.prepare("UPDATE deadlines SET status = 'open', archived_with = 0 WHERE id = ?").run(d.id);
        restartAlerts(db, d.id, now());
      }
      db.prepare('UPDATE customers SET archived = 0 WHERE id = ?').run(c.id);
      logChange(db, req.user.id, 'restore', 'customer', c.id, c.name);
    });
    res.redirect(303, `/customers/${c.id}`);
  });
  return r;
}
