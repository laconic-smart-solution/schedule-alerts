# Schedule Alert Web App: Design

Status: approach and scope approved in chat on 2026-12-22 ("Staff only first").
Items marked **(my call)** were not discussed and can be changed.

## Why

A service company in Thailand looks after local and international customers.
Customers have dates that must not be missed (visa expiry, 90-day report) and
the team has other dates (meetings, anything noted). Staff need a warning
before each date, so nothing is missed because someone forgot.

## Goals

- **Dashboard:** overdue, due today, next 7 days, next 30 days.
- **Customers:** name, nationality, contact details, passport and visa dates,
  responsible staff member, and all of the customer's deadlines.
- **Any type of date:** visa, 90-day report, passport, work permit, meeting,
  or a type the company creates. A deadline does not have to belong to a customer.
- **Alert timing per type**, editable.
- **Alerts in the app and by email.**
- **Overdue items** alert again every day until marked done.
- **Repeating dates:** marking a repeating item done offers the next one.
- **Access:** staff log in; admins manage users and settings; changes are logged.
- **Language:** English and Thai. Thailand time.

## Not in this version

- Messages to customers.
- LINE. It comes next and needs a LINE Official Account. LINE Notify has closed.
- Putting the app online, and automatic backups. Both belong to the go-live step.
- File uploads and passport scans.

## What would make it a failure

- An alert is silently lost, for example because the app was off or email failed.
- The same alert arrives again and again, so staff start ignoring alerts.
- A calculated 90-day date is trusted without a person checking it.

## Alert rules

| Type | Default alerts before the date |
|---|---|
| Visa expiry | 45, 30, 15, 7, 1 days |
| 90-day report | 15, 7, 3, 1 days (my call) |
| Passport expiry | 180, 90, 30 days (my call) |
| Work permit expiry | 45, 30, 15, 7, 1 days (my call) |
| Meeting | 1 day, 1 hour |
| Other | 7, 1 days (my call) |

- Dates without a time alert at 08:00 Thailand time **(my call)**. Dates with a
  time alert exactly that long before.
- If the app was off, or a date is added late, staff get one alert with the real
  time left, not every alert that was missed.
- Changing the date starts its alerts again. Done or cancelled items never alert.
- Overdue alerts are sent at 08:00 each day, starting the day after the date.
- The alert goes to the responsible staff member. If there is none, or that
  person is deactivated, it goes to all admins **(my call)**.
- Failed emails are retried for one day, and admins see a notice while they fail
  (changed after the review: 5 tries ended after about 80 minutes).
  The in-app alert appears whether or not email works.
- 90-day report: the app suggests the completion date plus 90 days. Staff must
  confirm or correct it from the immigration receipt, because leaving and
  re-entering Thailand restarts the count.

## Constraints

- Holds passport and contact data: login on every page, hashed passwords, no
  customer data in web addresses beyond a record number, no secrets in the code.
- Email passwords are set by the company in a settings file, never in chat.
- Years are shown as 2026, not 2569, in both languages, to match passports and
  visas **(my call)**.

## Approaches

1. **One small web app with its own database file (chosen).** One program shows
   the pages, stores the data and sends the alerts. Cheap to host, simple to
   back up, and right for one office team. It needs one always-on server.
2. **Hosted parts (online database plus a cloud timer).** Less server care, but
   several accounts and monthly services to manage, and customer data sits with
   more companies.
3. **Google Sheets or Calendar with scripts.** Fastest to start, but weak on
   login roles, change history and proof that an alert was sent.

Approach 1 follows from the approved design: run and test on this computer
first, then move to an always-on server.

## Left to the builder

Technology **(my call)**: Node.js 26 LTS with its built-in SQLite database and
test runner, Express, EJS and Nodemailer. Visual style: calm, readable, works on
a phone, with overdue items impossible to overlook.
