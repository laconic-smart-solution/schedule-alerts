# Schedule Alert Web App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A staff-only web app that stores customer and company deadlines and alerts staff in the app and by email before each one.

**Architecture:** One Node.js process serves server-rendered pages, stores data in one SQLite file, and runs an alert check every minute. The alert engine is plain functions that take the current time as an argument, so tests never wait on a clock.

**Tech Stack:** Node.js 26 LTS (`node:sqlite`, `node:test`, `node:crypto`), Express 5, EJS, Nodemailer.

**Spec:** `docs/superpowers/specs/2026-12-22-schedule-alerts-design.md`

## Global Constraints

- Runtime packages: `express`, `ejs`, `nodemailer` only. ES modules.
- All times are stored as UTC milliseconds; dates as `YYYY-MM-DD` in Thailand time (UTC+7, no daylight saving).
- Dates without a time alert at 08:00 Thailand time.
- Every page except `/login` and `/setup` requires login. `/admin/*` requires the admin role.
- Every visible string comes from `src/i18n.js` in English and Thai. Years are Gregorian in both.
- EJS output is always escaped (`<%=`), except for includes.
- Secrets come from `.env`, which is git-ignored. `.env.example` lists the names only.
- No git commits unless the user asks. Each task ends with its tests passing.
- Test files are independent (each opens its own `:memory:` database), so `node --test` runs them in parallel.

## Review Focus

1. The app was off for days: staff expect one alert with the true time left, not a burst. (Task 2)
2. The due date is moved after alerts went out: the new date must alert again. (Task 2)
3. The email server is down: the in-app alert still appears and the email is retried, not lost. (Task 3)
4. The responsible person has left: alerts go to admins, not to nobody. (Task 2)
5. An impossible date (`2027-02-30`) or a name containing HTML: a clear error, and text shown as text. (Tasks 1 and 5)

---

### Task 1: Time and database

**Files:** Create `package.json`, `.gitignore`, `.env.example`, `src/time.js`, `src/db.js`. Test `test/time.test.js`, `test/db.test.js`.

**Interfaces (produces):**
- `isValidDate(s): boolean`, `addDays(date, n): string`, `daysBetween(from, to): number`
- `toUtcMs(date, time = '00:00'): number`, `toBangkok(ms): {date, time}`
- `openDb(path): DatabaseSync` creates tables and seeds the six types once.

**Tables:** `users(id, email unique, name, password_hash, role 'admin'|'staff', lang 'en'|'th', active)`; `sessions(token_hash, user_id, expires_at)`; `customers(id, name, nationality, email, phone, passport_no, passport_expiry, visa_type, visa_expiry, staff_id, notes, archived)`; `types(id, name_en, name_th, offsets JSON minutes, repeat_days null, active)`; `deadlines(id, customer_id null, type_id, title, due_date, due_time null, staff_id null, status 'open'|'done'|'cancelled', notes, completed_on)`; `alerts(id, deadline_id, user_id, alert_key, message_data JSON, created_at, read_at, email_status 'pending'|'sent'|'failed', email_attempts, email_error, next_try_at, unique(deadline_id, user_id, alert_key))`; `audit(id, at, user_id, action, entity, entity_id, details)`.

- [ ] Write tests: `isValidDate('2027-02-30') === false`; `addDays('2026-12-22', 90) === '2027-03-22'`; `toUtcMs('2027-01-01','08:00') === Date.UTC(2027,0,1,1)`; `toBangkok` reverses it; opening the same file twice leaves exactly 6 types; visa offsets are 45, 30, 15, 7, 1 days; meeting offsets are 1440 and 60 minutes; 90-day report has `repeat_days` 90.
- [ ] Run `node --test`; expect failures for missing modules.
- [ ] Implement both modules; rerun; expect all to pass.

### Task 2: Alert engine

**Files:** Create `src/alerts.js`. Test `test/alerts.test.js`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `dueAlertKey(deadline, offsets, nowMs): string | null` and `runAlerts(db, nowMs): number` (alerts created).

**Decisions:** Keys are `before:<minutes>:<due_date>T<due_time>` and `overdue:<today>:<due_date>T<due_time>`. Only the most recent passed threshold counts. A date without a time ignores offsets under one day. Overdue starts at 08:00 on the day after the due date. Recipients are the deadline's staff member, else the customer's, else all active admins; inactive people are skipped at each level.

- [ ] Write tests, each with a fixed `nowMs`: nothing at 07:59, one alert at 08:00 on the 45-day mark; a second run creates 0; three days off across two thresholds creates 1; added 10 days before a visa expiry creates 1; a 14:00 meeting alerts at 13:00 and not at 12:59; overdue creates 1 per day; moving the date alerts again; done and cancelled create 0; an inactive staff member sends it to admins.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 3: Email and scheduler

**Files:** Create `src/mailer.js`, `src/scheduler.js`, `src/i18n.js`. Test `test/mailer.test.js`.

**Interfaces:**
- Consumes: `runAlerts`.
- Produces: `sendPending(db, transport, nowMs): Promise<{sent, failed}>`; `makeTransport(env)` returns `null` when `SMTP_HOST` is unset; `startScheduler(db, transport): stop()`; `t(lang, key, params): string`.

**Decisions:** Retry after 1, 5, 15 and 60 minutes; the fifth failure sets `failed`. With no transport, rows stay `pending` and admins see a "email is not set up" notice. Ticks never overlap. Email is written in the recipient's language and shows customer, type, date and time left, with no passport number.

- [ ] Write tests with a fake transport: success sets `sent`; failure keeps `pending`, and it is not retried before `next_try_at`; the fifth failure sets `failed`; one bad address does not stop the others; the body has no passport number; `en` and `th` have identical key sets.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 4: Login and app shell

**Files:** Create `src/auth.js`, `src/app.js`, `src/server.js`, `views/layout-top.ejs`, `views/layout-bottom.ejs`, `views/login.ejs`, `views/setup.ejs`, `public/style.css`. Test `test/auth.test.js`.

**Interfaces (produces):** `createApp({db, setupCode}): express.Application`; `hashPassword`, `verifyPassword` (scrypt); `requireLogin`, `requireAdmin`; `logChange(db, userId, action, entity, entityId, details)`.

**Decisions:** With no users, `/setup` creates the first admin and needs a one-time code printed in the server window. Sessions last 7 days; the cookie is HttpOnly and SameSite=Lax. Every POST with a foreign `Origin` gets 403. Five wrong passwords for one email block it for 15 minutes. Passwords need 10 characters or more. The server listens on `127.0.0.1` unless `HOST` is set.

- [ ] Write tests over HTTP on a random port: `/` redirects to `/login`; setup with a wrong code fails; setup is closed once a user exists; login works; the sixth try is blocked; staff get 403 on `/admin/users`; a foreign `Origin` gets 403; a deactivated user's session stops working.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 5: Customers and deadlines

**Files:** Create `src/routes/customers.js`, `src/routes/deadlines.js`, `views/customers.ejs`, `views/customer.ejs`, `views/customer-form.ejs`, `views/deadline-form.ejs`, `views/deadline-done.ejs`. Test `test/records.test.js`.

**Interfaces (produces):** routes `/customers`, `/customers/new`, `/customers/:id`, `/customers/:id/edit`, `/deadlines/new`, `/deadlines/:id/edit`, `/deadlines/:id/done`, `/deadlines/:id/cancel`.

**Decisions:** Saving a customer's visa or passport expiry creates or updates the matching open deadline, so a date is typed once. Editing that deadline updates the customer. Customers are archived, not deleted, and archiving cancels their open deadlines after a confirmation page. Marking a repeating item done shows the suggested next date, and it is saved only when staff tick "I checked this date".

- [ ] Write tests: a visa expiry creates one deadline, and changing it moves the same deadline; `2027-02-30` returns 400 with a message and keeps the typed values; the name `<script>x</script>` appears escaped; completing a 90-day report on 2026-12-22 suggests 2027-03-22; without the tick no next item is created; archiving cancels open deadlines; each change adds an audit row.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 6: Dashboard and in-app alerts

**Files:** Create `src/routes/dashboard.js`, `views/dashboard.ejs`, `views/alerts.ejs`. Test `test/dashboard.test.js`.

**Interfaces (produces):** `groupDeadlines(rows, today): {overdue, today, week, month}`; routes `/`, `/alerts`, `/alerts/:id/read`.

**Decisions:** Each item appears in one group only: week is 1 to 7 days, month is 8 to 30. Filters are "mine" and "everyone", plus type. The unread count shows on every page. Staff see and mark only their own alerts.

- [ ] Write tests: days -1, 0, 1, 7, 8, 30 and 31 land in the right group or none; another person's alert cannot be marked read (404); the unread count falls after reading.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 7: Admin pages and language

**Files:** Create `src/routes/admin.js`, `views/admin-users.ejs`, `views/admin-types.ejs`, `views/admin-history.ejs`, `README.md`. Test `test/admin.test.js`.

**Interfaces (produces):** routes `/admin/users`, `/admin/types`, `/admin/history`, `/language`.

**Decisions:** Alert timing is entered as rows of a number plus days or hours. The last active admin cannot be deactivated or demoted. A type in use is hidden, not deleted. History also lists failed emails. The README covers starting the app, email settings and what going online needs.

- [ ] Write tests: a new type with 10 days and 2 hours stores `[14400, 120]`; changing a type's timing changes the next `runAlerts`; the last admin is protected; switching to Thai changes the page and is remembered at the next login.
- [ ] Run; expect failures. Implement; rerun; expect all to pass.

### Task 8: Check in the browser

- [ ] Run the full `node --test`; expect 0 failures.
- [ ] Start the app with a separate test database and made-up customers. Walk through setup, login, adding a customer with a visa expiry, a meeting, an alert appearing, marking a 90-day report done, and switching to Thai.
- [ ] Repeat the dashboard and forms at phone width. Fix what is wrong and rerun the tests.
- [ ] Have one fresh reviewer check the whole app against the spec. Fix real problems and rerun the tests.
