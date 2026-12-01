// Local server: `node server.js` -> http://localhost:3000  (uses the data/ folder, no database needed)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApi } from './lib/api.mjs';
import { createFileStore } from './lib/store-file.mjs';
import { createMailer } from './lib/mail.mjs';
import { readBody, send, clientIp } from './lib/http.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), PUB = path.join(ROOT, 'public'), DATA = path.join(ROOT, 'data');
const PORT = process.env.PORT || 3000;
fs.mkdirSync(DATA, { recursive: true });

// optional .env file (never uploaded to GitHub)
try {
  for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}
// local convenience: make up secrets when none are set
const metaDir = path.join(DATA, '_meta'); fs.mkdirSync(metaDir, { recursive: true });
if (!process.env.AUTH_SECRET) {
  const f = path.join(metaDir, 'secret.txt');
  try { process.env.AUTH_SECRET = fs.readFileSync(f, 'utf8').trim(); } catch { process.env.AUTH_SECRET = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(f, process.env.AUTH_SECRET); }
}
let generatedKey = false;
if (!process.env.SETUP_KEY) { process.env.SETUP_KEY = crypto.randomBytes(5).toString('hex'); generatedKey = true; }

let store;
if (process.env.DATABASE_URL) {
  const { neon } = await import('@neondatabase/serverless'); const { createPgStore } = await import('./lib/store-pg.mjs');
  const sql = neon(process.env.DATABASE_URL); store = createPgStore(async (t, p) => { const o = await sql.query(t, p); return Array.isArray(o) ? o : (o && o.rows) || []; });
} else store = createFileStore(DATA);
const api = createApi({ store, mailer: createMailer(process.env), env: process.env });

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.task': 'application/octet-stream' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      let body; try { body = await readBody(req); } catch { return send(res, { status: 413, body: { error: 'too_large' } }); }
      return send(res, await api.handle({
        method: req.method, path: url.pathname.slice(5).replace(/\/+$/, ''), query: url.searchParams, headers: req.headers, body, ip: clientIp(req),
        https: String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https',
      }));
    }
    let p = decodeURIComponent(url.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('content-type', TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream');
    res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('permissions-policy', 'camera=(self), microphone=(self)');
    fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); res.statusCode = 500; res.end('Server error'); }
}).listen(PORT, async () => {
  console.log('Natiq is running: open http://localhost:' + PORT);
  try { if ((await store.countAdmins()) === 0) {
    console.log('\nFirst time? Create your administrator at http://localhost:' + PORT + '/setup.html');
    console.log('Setup key: ' + process.env.SETUP_KEY + (generatedKey ? '   (made up just for now; set SETUP_KEY in .env to choose your own)' : '') + '\n');
  } } catch {}
});
