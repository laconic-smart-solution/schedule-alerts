// Use when an admin forgot their password:  node src/reset-password.js name@company.com
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { endAllSessions, hashPassword, logChange } from './auth.js';
import { openDb } from './db.js';

export async function resetPassword(db, email) {
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim());
  if (!user) return null;
  const password = randomBytes(12).toString('base64url');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), user.id);
  endAllSessions(db, user.id);
  logChange(db, null, 'update', 'user', user.id, 'password reset on the server');
  return password;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const email = process.argv[2];
  if (!email) { console.error('Write the email address after the command.'); process.exit(1); }
  const db = openDb(resolve(fileURLToPath(new URL('..', import.meta.url)), process.env.DB_PATH || 'data/alerts.db'));
  const password = await resetPassword(db, email);
  db.close();
  console.log(password ? `New password: ${password}\nSign in, then change it under My account.` : 'No one has that email address.');
}
