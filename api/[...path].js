// Vercel function: every /api/* request lands here.
import { getApi } from '../lib/vercel.mjs';
import { readBody, send, clientIp } from '../lib/http.mjs';

export default async function handler(req, res) {
  try {
    const api = await getApi();
    const url = new URL(req.url, 'http://x');
    let path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    if (!path && req.query && req.query.path) path = [].concat(req.query.path).join('/');
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query || {})) if (k !== 'path') query.set(k, [].concat(v)[0]);
    for (const [k, v] of url.searchParams) if (!query.has(k) && k !== 'path') query.set(k, v);
    const body = await readBody(req);
    send(res, await api.handle({
      method: req.method, path, query, headers: req.headers, body, ip: clientIp(req),
      https: String(req.headers['x-forwarded-proto'] || 'https').split(',')[0] === 'https',
    }));
  } catch (e) {
    console.error(e);
    send(res, { status: e && e.code === 'TOO_LARGE' ? 413 : 500, body: { error: e && e.code === 'TOO_LARGE' ? 'too_large' : e && e.code === 'CONFIG' ? 'config' : 'server' } });
  }
}
