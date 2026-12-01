// Builds the API for Vercel: Neon database + Gmail. All secrets come from Vercel's Environment Variables.
import { createApi } from './api.mjs';
import { createPgStore } from './store-pg.mjs';
import { createMailer } from './mail.mjs';

let api;
export async function getApi() {
  if (api) return api;
  const url = process.env.DATABASE_URL;
  if (!url) throw Object.assign(new Error('DATABASE_URL is not set'), { code: 'CONFIG' });
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);
  api = createApi({ store: createPgStore(async (text, params) => { const out = await sql.query(text, params); return Array.isArray(out) ? out : (out && out.rows) || []; }), mailer: createMailer(process.env), env: process.env });
  return api;
}
