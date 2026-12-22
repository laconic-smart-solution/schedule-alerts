import { runAlerts } from './alerts.js';
import { backupIfNeeded } from './backup.js';
import { sendPending } from './mailer.js';

// Checks every minute. A slow mail server never delays the in-app alerts.
export function startScheduler(db, transport, options) {
  let sending = false;
  async function tick() {
    try { runAlerts(db, Date.now()); } catch (e) { console.error('Alert check failed:', e); }
    if (options?.backupDir) try { backupIfNeeded(db, options.backupDir, Date.now()); } catch (e) { console.error('Backup failed:', e); }
    if (sending) return;
    sending = true;
    try { await sendPending(db, transport, Date.now(), options); }
    catch (e) { console.error('Email sending failed:', e); }
    finally { sending = false; }
  }
  tick();
  const timer = setInterval(tick, 60_000);
  return () => clearInterval(timer);
}
