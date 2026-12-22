import { Router } from 'express';
import { httpError } from '../auth.js';
import { activeTypes, idOrNull, listDeadlines } from '../records.js';
import { daysBetween } from '../time.js';

export function groupDeadlines(rows, today) {
  const groups = { overdue: [], today: [], week: [], month: [] };
  for (const row of rows) {
    const days = daysBetween(today, row.due_date);
    if (days < 0) groups.overdue.push(row);
    else if (days === 0) groups.today.push(row);
    else if (days <= 7) groups.week.push(row);
    else if (days <= 30) groups.month.push(row);
  }
  return groups;
}

export function readFilter(req, db) {
  const who = req.query.who === 'me' ? 'me' : 'all';
  const typeId = idOrNull(req.query.type);
  return { who, typeId, types: activeTypes(db, typeId), query: { mine: who === 'me' ? req.user.id : null, typeId } };
}

export function dashboardRoutes({ db, now, today }) {
  const r = Router();
  r.get('/', (req, res) => {
    const filter = readFilter(req, db);
    res.render('dashboard', { filter, groups: groupDeadlines(listDeadlines(db, filter.query), today()), refresh: true });
  });
  r.get('/alerts', (req, res) => {
    const alerts = db.prepare(`
      SELECT a.*, d.title, d.status, d.due_date AS current_date_, d.due_time AS current_time_, t.name_en, t.name_th, c.name AS customer
      FROM alerts a JOIN deadlines d ON d.id = a.deadline_id JOIN types t ON t.id = d.type_id
      LEFT JOIN customers c ON c.id = d.customer_id WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 200`).all(req.user.id);
    for (const a of alerts) a.current = a.status === 'open' && a.due_date === a.current_date_ && a.due_time === a.current_time_;
    res.render('alerts', { alerts, refresh: true });
  });
  r.post('/alerts/read-all', (req, res) => {
    db.prepare('UPDATE alerts SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now(), req.user.id);
    res.redirect(303, '/alerts');
  });
  r.post('/alerts/:id/read', (req, res) => {
    const { changes } = db.prepare('UPDATE alerts SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?').run(now(), idOrNull(req.params.id), req.user.id);
    if (!changes) throw httpError(404);
    res.redirect(303, '/alerts');
  });
  return r;
}
