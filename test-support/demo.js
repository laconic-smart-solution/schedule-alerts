// Starts the real app on port 3100 with a separate, throwaway database for trying things out.
// Setup code: DEMO. It never touches the real data folder and never sends email.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { startScheduler } from '../src/scheduler.js';

const file = join(tmpdir(), 'schedule-alerts-demo.db');
for (const end of ['', '-wal', '-shm']) rmSync(file + end, { force: true });
const db = openDb(file);
startScheduler(db, null);
createApp({ db, setupCode: 'DEMO', emailReady: false }).listen(3100, '127.0.0.1', () => console.log('Demo: http://localhost:3100'));
