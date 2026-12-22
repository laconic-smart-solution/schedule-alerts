import express from 'express';
import { fileURLToPath } from 'node:url';
import {
  MIN_PASSWORD, SESSION_MS, createSession, endAllSessions, endSession, findUser, hashPassword, httpError,
  isKnownDevice, logChange, loginLimiter, rememberDevice, requireAdmin, requireLogin, verifyPassword,
} from './auth.js';
import { formatDate, formatDue, t as translate, timeLeft } from './i18n.js';
import { line, text } from './records.js';
import { toBangkok } from './time.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { customerRoutes } from './routes/customers.js';
import { deadlineRoutes } from './routes/deadlines.js';
import { adminRoutes, isEmail } from './routes/admin.js';

const folder = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const readCookie = (req, name) => (req.headers.cookie ?? '').split(/; */).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const UNKNOWN_USER_HASH = await hashPassword('no such user');

export function createApp({ db, setupCode, now = Date.now, secureCookies = false, emailReady = true, baseUrl = '' }) {
  const app = express();
  const ctx = { db, now, today: () => toBangkok(now()).date };
  const limiter = loginLimiter();
  const cookie = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' };
  const noUsers = () => !db.prepare('SELECT 1 FROM users').get();

  app.set('view engine', 'ejs');
  app.set('views', folder('views'));
  app.enable('view cache'); // pages only change when the app restarts
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
      ...(secureCookies && { 'Strict-Transport-Security': 'max-age=31536000' }),
    });
    next();
  });
  app.use(express.static(folder('public')));
  app.get('/healthz', (req, res) => { db.prepare('SELECT 1').get(); res.type('text').send('ok'); });

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const token = readCookie(req, 'sid');
    req.token = token;
    req.user = token ? findUser(db, token, now()) : undefined;
    const lang = req.user?.lang ?? (readCookie(req, 'lang') === 'th' ? 'th' : 'en');
    req.t = (key, params) => translate(lang, key, params);
    Object.assign(res.locals, {
      lang, t: req.t, user: req.user, path: req.path, errors: [], refresh: false,
      typeName: (row) => row[`name_${lang}`],
      date: (d) => formatDate(lang, d), due: (d, time) => formatDue(lang, d, time), left: (d, time) => timeLeft(lang, d, time, now()),
      moment: (ms) => { const b = toBangkok(ms); return formatDue(lang, b.date, b.time); },
      unread: req.user ? db.prepare('SELECT count(*) AS n FROM alerts WHERE user_id = ? AND read_at IS NULL').get(req.user.id).n : 0,
      emailMissing: !emailReady && req.user?.role === 'admin',
      emailFailing: req.user?.role !== 'admin' ? 0 : db.prepare(`SELECT count(*) AS n FROM alerts
        WHERE (email_status = 'pending' AND email_attempts >= 2) OR (email_status = 'failed' AND created_at > ?)`).get(now() - 3 * 86_400_000).n,
    });
    next();
  });

  // Refuse forms posted from other websites.
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const { origin, host } = req.headers;
    const own = [`http://${host}`, `https://${host}`, baseUrl];
    if (origin ? !own.includes(origin) : req.headers['sec-fetch-site'] === 'cross-site') return next(httpError(403));
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use((req, res, next) => { req.body ??= {}; next(); });

  function signIn(res, user) {
    res.cookie('sid', createSession(db, user.id, now()), { ...cookie, maxAge: SESSION_MS });
    res.redirect(303, '/');
  }

  app.get('/setup', (req, res) => (noUsers() ? res.render('setup', { values: {} }) : res.redirect(303, '/login')));
  app.post('/setup', async (req, res) => {
    if (!noUsers()) return res.redirect(303, '/login');
    const values = { name: line(req.body.name), email: line(req.body.email) };
    const password = String(req.body.password ?? '');
    const errors = [];
    if (!setupCode || text(req.body.code) !== setupCode) errors.push(req.t('setup.badCode'));
    if (!values.name) errors.push(req.t('error.required', { field: req.t('field.name') }));
    if (!isEmail(values.email)) errors.push(req.t('error.email'));
    if (password.length < MIN_PASSWORD) errors.push(req.t('error.password'));
    if (errors.length) return res.status(400).render('setup', { values, errors });
    const hash = await hashPassword(password);
    if (!noUsers()) return res.redirect(303, '/login');
    const id = Number(db.prepare("INSERT INTO users (email, name, password_hash, role, lang) VALUES (?, ?, ?, 'admin', ?)")
      .run(values.email, values.name, hash, res.locals.lang).lastInsertRowid);
    logChange(db, id, 'create', 'user', id, values.name);
    signIn(res, { id });
  });

  app.get('/login', (req, res) => {
    if (noUsers()) return res.redirect(303, '/setup');
    if (req.user) return res.redirect(303, '/');
    res.render('login', { email: '' });
  });
  app.post('/login', async (req, res) => {
    const email = line(req.body.email).toLowerCase();
    const fail = (status, key) => res.status(status).render('login', { email, errors: [req.t(key)] });
    const user = db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(email);
    const device = readCookie(req, 'device');
    const known = Boolean(user) && isKnownDevice(db, user.id, device);
    const bucket = known ? `${email} ${device}` : email;
    if (!limiter.allow(bucket, now())) return fail(429, 'login.blocked');
    const ok = await verifyPassword(String(req.body.password ?? ''), user?.password_hash ?? UNKNOWN_USER_HASH);
    if (!user || !ok) return fail(401, 'login.wrong');
    limiter.clear(bucket);
    if (!known) res.cookie('device', rememberDevice(db, user.id), { ...cookie, maxAge: 365 * 86_400_000 });
    signIn(res, user);
  });

  app.post('/language', (req, res) => {
    const lang = text(req.body.lang);
    if (!['en', 'th'].includes(lang)) throw httpError(400);
    if (req.user) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, req.user.id);
    res.cookie('lang', lang, { ...cookie, maxAge: 365 * 86_400_000 });
    let back = '/';
    try {
      const from = new URL(req.headers.referer);
      if (from.host === req.headers.host) back = from.pathname.replace(/^\/+/, '/') + from.search;
    } catch { /* no usable address: go to the dashboard */ }
    res.redirect(303, back);
  });

  app.use(requireLogin);
  app.post('/logout', (req, res) => {
    endSession(db, req.token);
    res.clearCookie('sid', cookie);
    res.redirect(303, '/login');
  });
  app.get('/account', (req, res) => res.render('account'));
  app.post('/account', async (req, res) => {
    const password = String(req.body.password ?? '');
    const errors = [];
    const { password_hash } = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!await verifyPassword(String(req.body.current ?? ''), password_hash)) errors.push(req.t('error.currentPassword'));
    if (password.length < MIN_PASSWORD) errors.push(req.t('error.password'));
    if (errors.length) return res.status(400).render('account', { errors });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), req.user.id);
    endAllSessions(db, req.user.id);
    logChange(db, req.user.id, 'update', 'user', req.user.id, 'password');
    signIn(res, req.user);
  });

  app.use(dashboardRoutes(ctx));
  app.use('/customers', customerRoutes(ctx));
  app.use('/deadlines', deadlineRoutes(ctx));
  app.use('/admin', requireAdmin, adminRoutes(ctx));

  app.use((req, res, next) => next(httpError(404)));
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    if (res.headersSent) return next(err);
    const known = err.key ?? (status === 500 ? 'error.500' : 'error.400');
    res.status(status).render('error', { message: translate(res.locals.lang ?? 'en', known) });
  });
  return app;
}
