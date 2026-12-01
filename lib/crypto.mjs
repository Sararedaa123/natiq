// Passwords, tokens and small crypto helpers (Node built-ins only).
import crypto from 'node:crypto';

const b64u = b => Buffer.from(b).toString('base64url');
export const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
export const randomToken = (n = 32) => crypto.randomBytes(n).toString('base64url');
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// scrypt: slow on purpose, so stolen hashes are hard to crack. Format: scrypt$N$r$p$salt$hash
const N = 16384, R = 8, P = 1, KEYLEN = 64, MAXMEM = 64 * 1024 * 1024;
export const hashPassword = pw => new Promise((ok, bad) => {
  const salt = crypto.randomBytes(16);
  crypto.scrypt(String(pw), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM }, (e, key) =>
    e ? bad(e) : ok(['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$')));
});
export const verifyPassword = (pw, stored) => new Promise(ok => {
  try {
    const [alg, n, r, p, s, k] = String(stored).split('$');
    if (alg !== 'scrypt') return ok(false);
    const key = Buffer.from(k, 'base64');
    crypto.scrypt(String(pw), Buffer.from(s, 'base64'), key.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM },
      (e, d) => ok(!e && d.length === key.length && crypto.timingSafeEqual(d, key)));
  } catch { ok(false); }
});
let dummy;
// used when the username does not exist, so the response time does not reveal it
export const dummyHash = () => dummy || (dummy = hashPassword('natiq-dummy-password'));

// signed, expiring tokens (for the owner's approval link)
export function signToken(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  return body + '.' + crypto.createHmac('sha256', secret).update(body).digest('base64url');
}
export function verifyToken(tok, secret) {
  try {
    const [body, mac] = String(tok).split('.');
    if (!body || !mac) return null;
    const want = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    if (!safeEqual(mac, want)) return null;
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p && p.exp > Date.now() ? p : null;
  } catch { return null; }
}
