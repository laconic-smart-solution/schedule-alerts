import { Router } from 'express';
import { httpError, logChange } from '../auth.js';
import { transaction } from '../db.js';
import {
  LINKED, activeCustomers, activeTypes, checkDate, closeDeadline, describeChange, getDeadline, idOrNull, insertDeadline,
  line, listDeadlines, openLinked, restartAlerts, staffList, stampOf, text,
} from '../records.js';
import { addDays, isValidDate, isValidTime } from '../time.js';
import { readFilter } from './dashboard.js';

const EDITED = ['type_id', 'customer_id', 'staff_id', 'title', 'due_date', 'due_time', 'notes', 'status'];
const RESTARTS = ['type_id', 'customer_id', 'staff_id', 'due_date', 'due_time'];

export function deadlineRoutes({ db, now, today }) {
  const r = Router();
  const find = (req) => { const d = getDeadline(db, idOrNull(req.params.id)); if (!d) throw httpError(404); return d; };
  const home = (d) => (d.customer_id ? `/customers/${d.customer_id}` : '/deadlines');
  const setCustomerDate = (customerId, code, date) => {
    if (customerId && LINKED[code]) db.prepare(`UPDATE customers SET ${LINKED[code]} = ? WHERE id = ?`).run(date, customerId);
  };

  function read(req, current) {
    const b = req.body;
    const v = {
      type_id: idOrNull(b.type_id), customer_id: idOrNull(b.customer_id), staff_id: idOrNull(b.staff_id),
      title: line(b.title), due_date: text(b.due_date), due_time: text(b.due_time) || null, notes: text(b.notes, 5000),
    };
    const errors = [];
    const type = activeTypes(db, current?.type_id ?? null).find((x) => x.id === v.type_id);
    if (!type) errors.push(req.t('error.choice', { field: req.t('field.type') }));
    checkDate(req.t, errors, 'field.date', v.due_date, true);
    if (v.due_time && !isValidTime(v.due_time)) errors.push(req.t('error.time'));
    if (v.customer_id && !activeCustomers(db).some((c) => c.id === v.customer_id)) errors.push(req.t('error.choice', { field: req.t('field.customer') }));
    if (v.staff_id && !staffList(db, current?.staff_id ?? null).some((s) => s.id === v.staff_id)) errors.push(req.t('error.choice', { field: req.t('field.staff') }));
    if (type && LINKED[type.code] && v.customer_id && openLinked(db, v.customer_id, type.code, current?.id)) errors.push(req.t('error.duplicate'));
    return { values: v, errors, type };
  }
  const form = (res, deadline, values, errors = [], status = errors.length ? 400 : 200) => res.status(status).render('deadline-form', {
    deadline, values, errors, stamp: values.stamp ?? (deadline && stampOf(deadline, EDITED)), types: activeTypes(db, values.type_id), customers: activeCustomers(db), staff: staffList(db, values.staff_id),
  });

  r.get('/', (req, res) => {
    const filter = readFilter(req, db);
    const status = req.query.status === 'closed' ? 'closed' : 'open';
    res.render('deadlines', { filter, status, rows: listDeadlines(db, { ...filter.query, status }) });
  });
  r.get('/new', (req, res) => form(res, null, { customer_id: idOrNull(req.query.customer), type_id: idOrNull(req.query.type) }));
  r.post('/new', (req, res) => {
    const { values, errors, type } = read(req);
    if (errors.length) return form(res, null, values, errors);
    transaction(db, () => {
      insertDeadline(db, req.user.id, values);
      setCustomerDate(values.customer_id, type.code, values.due_date);
    });
    res.redirect(303, home(values));
  });

  r.get('/:id/edit', (req, res) => { const d = find(req); form(res, d, d); });
  r.post('/:id/edit', (req, res) => {
    const before = find(req);
    const stamp = text(req.body.stamp) || undefined;
    if (stamp && stamp !== stampOf(before, EDITED)) return form(res, before, before, [req.t('error.stale')], 409);
    if (before.status !== 'open') throw httpError(400);
    const { values, errors, type } = read(req, before);
    if (errors.length) return form(res, before, { ...values, stamp }, errors);
    transaction(db, () => {
      db.prepare('UPDATE deadlines SET type_id = ?, customer_id = ?, staff_id = ?, title = ?, due_date = ?, due_time = ?, notes = ? WHERE id = ?')
        .run(values.type_id, values.customer_id, values.staff_id, values.title, values.due_date, values.due_time, values.notes, before.id);
      // The date no longer belongs to that customer's visa or passport, so it leaves their details too.
      if (values.type_id !== before.type_id || values.customer_id !== before.customer_id) setCustomerDate(before.customer_id, before.code, null);
      if (RESTARTS.some((k) => values[k] !== before[k])) restartAlerts(db, before.id, now());
      setCustomerDate(values.customer_id, type.code, values.due_date);
      const change = describeChange(before, values);
      if (change) logChange(db, req.user.id, 'update', 'deadline', before.id, change);
    });
    res.redirect(303, home(values));
  });

  const suggest = (d, completed) => (d.repeat_days ? addDays(completed, d.repeat_days) : '');
  const doneForm = (res, d, values, errors = []) => res.status(errors.length ? 400 : 200).render('deadline-done', { d, values, errors });
  r.get('/:id/done', (req, res) => {
    const d = find(req);
    if (d.status !== 'open') return res.redirect(303, `/deadlines/${d.id}/edit`);
    doneForm(res, d, { completed_on: today(), next_date: suggest(d, today()) });
  });
  r.post('/:id/done', (req, res) => {
    const d = find(req);
    if (d.status !== 'open') return res.redirect(303, home(d)); // pressed twice
    const v = { completed_on: text(req.body.completed_on), next_date: text(req.body.next_date) };
    const errors = [];
    checkDate(req.t, errors, 'done.completed', v.completed_on, true);
    if (!errors.length && v.completed_on > today()) errors.push(req.t('error.future'));
    if (req.body.recalculate && !errors.length) return doneForm(res, d, { ...v, next_date: suggest(d, v.completed_on) });
    checkDate(req.t, errors, 'done.next', v.next_date);
    if (!errors.length && v.next_date) {
      if (v.next_date <= v.completed_on) errors.push(req.t('error.nextDate'));
      else if (!req.body.checked) errors.push(req.t('error.check'));
    }
    if (errors.length) return doneForm(res, d, v, errors);
    transaction(db, () => {
      closeDeadline(db, req.user.id, d.id, 'done', now(), v.completed_on);
      if (!v.next_date) return;
      insertDeadline(db, req.user.id, { ...d, due_date: v.next_date });
      setCustomerDate(d.customer_id, d.code, v.next_date);
    });
    res.redirect(303, home(d));
  });

  r.get('/:id/cancel', (req, res) => {
    const d = find(req);
    if (d.status !== 'open') return res.redirect(303, `/deadlines/${d.id}/edit`);
    const what = [res.locals.typeName(d), d.title, d.customer, res.locals.due(d.due_date, d.due_time)].filter(Boolean).join(' · ');
    res.render('confirm', { title: req.t('cancel.title'), help: `${what}. ${req.t('cancel.help')}`, button: req.t('action.cancelDate'), back: `/deadlines/${d.id}/edit` });
  });
  r.post('/:id/cancel', (req, res) => {
    const d = find(req);
    if (d.status === 'open') transaction(db, () => closeDeadline(db, req.user.id, d.id, 'cancelled', now()));
    res.redirect(303, home(d));
  });
  r.post('/:id/reopen', (req, res) => {
    const d = find(req);
    if (d.archived) throw httpError(400, 'error.archived');
    if (d.customer_id && LINKED[d.code] && openLinked(db, d.customer_id, d.code, d.id)) throw httpError(400, 'error.duplicate');
    transaction(db, () => {
      db.prepare("UPDATE deadlines SET status = 'open', completed_on = NULL WHERE id = ?").run(d.id);
      restartAlerts(db, d.id, now());
      setCustomerDate(d.customer_id, d.code, d.due_date);
      logChange(db, req.user.id, 'reopen', 'deadline', d.id);
    });
    res.redirect(303, home(d));
  });
  return r;
}
