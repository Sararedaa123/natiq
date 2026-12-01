// Small helpers to connect the API to Node's HTTP objects (used by the Vercel function and the local server).
export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
}
export async function readBody(req, max = 4_800_000) {
  let b = req.body;
  if (b === undefined || b === null) {
    if (req.method === 'GET' || req.method === 'HEAD') return {};
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('too large'), { code: 'TOO_LARGE' }); chunks.push(c); }
    b = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') { try { return b ? JSON.parse(b) : {}; } catch { return {}; } }
  return b && typeof b === 'object' ? b : {};
}
export function send(res, r) {
  res.statusCode = r.status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  if (r.cookies && r.cookies.length) res.setHeader('set-cookie', r.cookies);
  res.end(JSON.stringify(r.body));
}
