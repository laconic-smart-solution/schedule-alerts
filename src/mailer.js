import nodemailer from 'nodemailer';
import { formatDue, t, timeLeft } from './i18n.js';

const MIN = 60_000;
const RETRY_MINUTES = [1, 5, 15, 60];
const GIVE_UP = 1440 * MIN; // after the first steps, try hourly for a day
const TOO_OLD = 2 * 1440 * MIN; // the alert stays in the app; an old email would only confuse

export function makeTransport(env) {
  if (!env.SMTP_HOST) return null;
  const google = env.SMTP_HOST === 'smtp.gmail.com';
  // Half-filled settings would fail for every alert, so they count as not set up.
  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD) || (google && !env.SMTP_USER)) return null;
  const port = Number(env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: env.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465 && Boolean(env.SMTP_USER), // never send the password unencrypted
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: google ? env.SMTP_PASSWORD.replace(/\s/g, '') : env.SMTP_PASSWORD } : undefined,
    // A slow server may already have accepted the message. Giving up early would send it twice.
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 600_000,
  });
}

export function buildEmail(row, nowMs, { from, baseUrl } = {}) {
  const { lang } = row;
  const what = [row[`name_${lang}`], row.title].filter(Boolean).join(': ');
  const left = timeLeft(lang, row.due_date, row.due_time, nowMs);
  const lines = [
    t(lang, 'email.hello', { name: row.user_name }), '',
    `${t(lang, 'field.type')}: ${what}`,
    row.customer && `${t(lang, 'field.customer')}: ${row.customer}`,
    `${t(lang, 'field.date')}: ${formatDue(lang, row.due_date, row.due_time)} (${left})`, '',
    baseUrl && !/\/\/(localhost|127\.)/.test(baseUrl) && `${t(lang, 'email.open')}: ${baseUrl}/deadlines/${row.deadline_id}/edit`,
    t(lang, 'email.done'),
  ];
  return {
    from, to: row.email,
    messageId: `<alert-${row.id}-${row.created_at}@${/@([\w.-]+)>?\s*$/.exec(from ?? '')?.[1] ?? 'schedule-alerts.local'}>`,
    subject: `${what}${row.customer ? ` - ${row.customer}` : ''} (${left})`,
    text: lines.filter((l) => l || l === '').join('\n'),
  };
}

export async function sendPending(db, transport, nowMs, options) {
  const result = { sent: 0, failed: 0 };
  if (!transport) return result;
  db.prepare(`UPDATE alerts SET email_status = 'skipped' WHERE email_status = 'pending' AND (created_at < ?
    OR deadline_id IN (SELECT id FROM deadlines WHERE status <> 'open')
    OR user_id IN (SELECT id FROM users WHERE active = 0)
    OR rev <> (SELECT rev FROM deadlines d WHERE d.id = alerts.deadline_id)
    OR EXISTS (SELECT 1 FROM alerts n WHERE n.deadline_id = alerts.deadline_id AND n.user_id = alerts.user_id AND n.id > alerts.id))`).run(nowMs - TOO_OLD);
  const rows = db.prepare(`
    SELECT a.*, u.email, u.name AS user_name, u.lang, d.title, t.name_en, t.name_th, c.name AS customer
    FROM alerts a JOIN users u ON u.id = a.user_id JOIN deadlines d ON d.id = a.deadline_id
    JOIN types t ON t.id = d.type_id LEFT JOIN customers c ON c.id = d.customer_id
    WHERE a.email_status = 'pending' AND a.next_try_at <= ? ORDER BY a.id`).all(nowMs);
  const stillTrue = db.prepare("SELECT 1 FROM alerts a JOIN deadlines d ON d.id = a.deadline_id WHERE a.id = ? AND d.status = 'open' AND d.rev = a.rev");
  for (const row of rows) {
    if (!stillTrue.get(row.id)) continue; // changed while earlier emails were being sent
    try {
      await transport.sendMail(buildEmail(row, nowMs, options));
      db.prepare("UPDATE alerts SET email_status = 'sent', email_error = NULL WHERE id = ?").run(row.id);
      result.sent++;
    } catch (e) {
      const wait = RETRY_MINUTES[row.email_attempts] ?? 60;
      const status = nowMs - row.created_at >= GIVE_UP ? 'failed' : 'pending';
      db.prepare('UPDATE alerts SET email_status = ?, email_attempts = email_attempts + 1, email_error = ?, next_try_at = ? WHERE id = ?')
        .run(status, String(e?.message ?? e).slice(0, 300), nowMs + wait * MIN, row.id);
      result.failed++;
    }
  }
  return result;
}
