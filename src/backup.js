import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { toBangkok } from './time.js';

const OURS = /^alerts-\d{4}-\d{2}-\d{2}\.db$/;

// Saves one complete copy per day next to the database and keeps the newest ones.
export function backupIfNeeded(db, dir, nowMs, keep = 14) {
  const file = join(dir, `alerts-${toBangkok(nowMs).date}.db`);
  if (existsSync(file)) return null;
  mkdirSync(dir, { recursive: true });
  const part = `${file}.part`;
  rmSync(part, { force: true });
  db.prepare('VACUUM INTO ?').run(part);
  renameSync(part, file); // a copy that was cut short never looks finished
  for (const old of readdirSync(dir).filter((f) => OURS.test(f)).sort().slice(0, -keep)) rmSync(join(dir, old));
  return file;
}
