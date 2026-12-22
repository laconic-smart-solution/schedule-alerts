# Schedule Alerts

A staff-only web app that warns your team before visas, 90-day reports, meetings and any other date.

## Start the app

1. Install [Node.js 26 LTS](https://nodejs.org/) once.
2. Double-click `start.cmd` in this folder. The first time, it also downloads three small add-ons.
3. Open <http://localhost:3000>.
4. The first time, the app asks for the setup code shown in the black window.

Keep the black window open. Closing it stops the app and its alerts.
To start it from PowerShell instead, use `npm.cmd install` once, then `npm.cmd start`.

Alerts are sent only while the app is running. If it was off, staff get one alert with the real time left when it starts again.

## Automatic start on this computer

A Windows task named "Schedule Alerts" runs `run-hidden.cmd` when you sign in, with no window.
It checks every minute and starts the app again if it stopped. Messages are in `data/app.log`.

- To turn the app off, double-click `turn-off.cmd`. It stays off, also after a restart, until you turn it on.
- To turn it on, double-click `turn-on.cmd`.
- After changing `.env`, turn it off and on again.

Do not use `start.cmd` while this is on. The app is already running.

## Send alerts by email

1. Copy `.env.example` to a new file named `.env`, unless it is already there.
2. Fill in the email server, user and password from your email provider, and save.
   For Google, use `smtp.gmail.com` and an app password (Google Account, 2-Step Verification must be on).
3. Restart the app (see "Automatic start on this computer").

Double-click `test-email.cmd` to send a test email to that address.

An email that fails is tried again for a day. Admins see a notice on the dashboard, and the reason is under History.
Keep `.env` private. Never send it to anyone.

## Backups

The app saves one full copy a day in the `backups` folder next to its database, and keeps the newest 14.
On this computer that is `data/backups`. On Render, the whole disk is also copied daily and kept for 7 days.
Backups hold passport and contact details, so protect them like the app itself.

## Online, on Render

`render.yaml` describes the service: Singapore, always on, with a 1 GB disk for the data.
Add these under Environment in the Render dashboard to send email:
`SMTP_HOST`, `SMTP_PORT` (587 or 465), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`.
Set `BASE_URL` only if you use your own web address.
The first time, the setup code is in the service's Logs.

## Forgotten admin password

Another admin can set a new one under Staff. If there is no other admin, run this and sign in with the password it shows:

- On Render, in the service's Shell: `node src/reset-password.js name@company.com`
- On this computer: `node src/reset-password.js name@company.com`

## Tests

`npm.cmd test`
