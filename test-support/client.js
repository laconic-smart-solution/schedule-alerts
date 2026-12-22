import { seededDb } from './seed.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth.js';
import { toUtcMs } from '../src/time.js';

export const PASSWORD = 'correct-horse-9';
const HASH = await hashPassword(PASSWORD, 1024); // light setting: these tests are not about hashing

// Starts the real app on a free port. Each client keeps its own cookies.
export async function startApp(t, options = {}) {
  const s = seededDb();
  const clock = { now: toUtcMs('2026-12-22', '10:00') };
  const app = createApp({ db: s.db, setupCode: 'CODE-123', now: () => clock.now, ...options });
  const server = await new Promise((ok) => { const x = app.listen(0, '127.0.0.1', () => ok(x)); });
  t.after(() => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;

  function client() {
    const jar = new Map();
    async function call(path, { form, headers = {} } = {}) {
      const res = await fetch(base + path, {
        method: form ? 'POST' : 'GET', redirect: 'manual',
        headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
        body: form ? new URLSearchParams(form) : undefined,
      });
      for (const c of res.headers.getSetCookie()) {
        const [k, v] = c.split(';')[0].split('=');
        if (v) jar.set(k, v); else jar.delete(k);
      }
      return { status: res.status, location: res.headers.get('location'), headers: res.headers, text: await res.text() };
    }
    return { get: (p, o) => call(p, o), post: (p, form = {}, headers) => call(p, { form, headers }) };
  }
  async function signIn(user = {}) {
    const email = user.email ?? `p${Math.random()}@example.test`;
    const id = s.addUser({ ...user, email, hash: HASH });
    const c = client();
    const res = await c.post('/login', { email, password: PASSWORD });
    if (res.status !== 303) throw new Error(`sign-in failed: ${res.status}`);
    return Object.assign(c, { id, email });
  }
  return { ...s, clock, base, client, signIn };
}
