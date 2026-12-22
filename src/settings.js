// Render sets RENDER and RENDER_EXTERNAL_URL by itself. Everything else comes from .env or the host.
export function readSettings(env) {
  const port = Number(env.PORT || 3000);
  const baseUrl = (env.BASE_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/+$/, '');
  return { host: env.HOST || (env.RENDER ? '0.0.0.0' : '127.0.0.1'), port, baseUrl, secureCookies: baseUrl.startsWith('https://') };
}
