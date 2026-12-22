import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
export const SESSION_MS = 7 * 86_400_000;
export const MIN_PASSWORD = 10;

// The cost is stored with the hash, so it can be raised later without breaking old passwords.
const COST = 32_768;
const derive = (password, salt, cost) => scryptAsync(password, salt, 64, { N: cost, maxmem: 256 * cost * 8 });
export async function hashPassword(password, cost = COST) {
  const salt = randomBytes(16);
  return [cost, salt.toString('hex'), (await derive(password, salt, cost)).toString('hex')].join(':');
}
export async function verifyPassword(password, stored) {
  const [cost, salt, key] = stored.split(':');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), Number(cost)), Buffer.from(key, 'hex'));
}

const digest = (token) => createHash('sha256').update(token).digest('hex');
export function createSession(db, userId, nowMs) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowMs);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(digest(token), userId, nowMs + SESSION_MS);
  return token;
}
export const findUser = (db, token, nowMs) => db.prepare(`
  SELECT u.id, u.email, u.name, u.role, u.lang FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).get(digest(token), nowMs);
export const endSession = (db, token) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest(token));
export const endAllSessions = (db, userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

export function requireLogin(req, res, next) {
  if (req.user) next(); else res.redirect(303, '/login');
}
export function requireAdmin(req, res, next) {
  next(req.user?.role === 'admin' ? undefined : httpError(403));
}
export function httpError(status, key = `error.${status}`) {
  return Object.assign(new Error(key), { status, key });
}

// A browser that signed in before is remembered, so a stranger's wrong guesses cannot lock its owner out.
export function rememberDevice(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO devices (token_hash, user_id) VALUES (?, ?)').run(digest(token), userId);
  return token;
}
export const isKnownDevice = (db, userId, token) => Boolean(token)
  && Boolean(db.prepare('SELECT 1 FROM devices WHERE token_hash = ? AND user_id = ?').get(digest(token), userId));

// Five wrong passwords for one email block it for 15 minutes. A known browser is counted on its own.
export function loginLimiter(max = 5, windowMs = 15 * 60_000) {
  const tries = new Map();
  return {
    // Counts the try before the password is checked, so parallel guesses count too.
    allow(email, nowMs) {
      for (const [k, v] of tries) if (nowMs - v.last > windowMs) tries.delete(k);
      const entry = tries.get(email) ?? { count: 0, last: nowMs };
      if (entry.count >= max) return false;
      tries.set(email, { count: entry.count + 1, last: nowMs });
      return true;
    },
    clear: (email) => tries.delete(email),
  };
}

export function logChange(db, userId, action, entity, entityId, details = '') {
  db.prepare('INSERT INTO audit (at, user_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)')
    .run(Date.now(), userId, action, entity, entityId, details);
}
