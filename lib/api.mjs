// The whole Natiq API, independent of where it runs (Vercel function or local server).
import { hashPassword, verifyPassword, dummyHash, randomToken, sha256, safeEqual, signToken, verifyToken } from './crypto.mjs';
import { validateSign, FAMILY, TYPES } from './signs.mjs';
import { sendBackup } from './backup.mjs';

const COOKIE = 'natiq_sid', DAY = 864e5, SESSION_MS = 30 * DAY, PAGE_BYTES = 3_000_000;
const USER_RE = /^[a-z0-9_.-]{3,30}$/, EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const json = (status, body, extra = {}) => ({ status, body, ...extra });

export function createApi({ store, mailer, env }) {
  const SECRET = env.AUTH_SECRET && String(env.AUTH_SECRET).length >= 32 ? String(env.AUTH_SECRET) : null;
  const OWNER_EMAIL = env.OWNER_EMAIL || env.GMAIL_USER || '';
  const siteUrl = req => (env.SITE_URL ? String(env.SITE_URL).replace(/\/+$/, '') : (req.https ? 'https' : 'http') + '://' + (req.headers['x-forwarded-host'] || req.headers.host));
  const cookie = (val, maxAge, https) => `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? '; Secure' : ''}`;
  const cookies = h => { const o = {}; for (const p of String(h || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); } return o; };
  const lower = s => String(s || '').trim().toLowerCase();
  const tooMany = () => json(429, { error: 'too_many' });

  async function auth(req) {
    const sid = cookies(req.headers.cookie)[COOKIE];
    if (!sid || sid.length > 100) return null;
    const idHash = sha256(sid), s = await store.getSession(idHash);
    if (!s) return null;
    const a = await store.getAdminById(s.adminId);
    if (!a || a.status !== 'approved') return null; // checked on EVERY request, so revoking works at once
    if (s.expires - Date.now() < SESSION_MS - DAY) await store.extendSession(idHash, Date.now() + SESSION_MS);
    return { admin: a, idHash };
  }
  const who = a => ({ username: a.username, email: a.email, isOwner: !!a.isOwner });
  const note = (s, action, target, n) => store.logAudit({ adminId: s && s.admin.id, username: s ? s.admin.username : 'system', action, target, n });
  const snapshot = async (name, s, reason, onlyIfDifferent) => { // keep the previous state of a sign so it can be restored
    const old = await store.getSignFull(name); if (!old) return;
    if (onlyIfDifferent && JSON.stringify(old.clips) === JSON.stringify(onlyIfDifferent)) return;
    await store.addVersion({ name, adminId: s.admin.id, username: s.admin.username, reason, type: old.type, category: old.category, clips: old.clips });
  };
  const list = (a, max, len, word) => Array.isArray(a) && a.length <= max && a.every(x => typeof x === 'string' && x.trim() && x.length <= len && (!word || /^\S+$/.test(x.trim()))) ? [...new Set(a.map(x => x.trim()))] : null;

  async function mailOwnerAboutRequest(req, id, username, email) {
    if (!SECRET || (!OWNER_EMAIL && mailer.enabled)) return; // without Gmail, the link is printed in the console (local use)
    const t = signToken({ k: 'approve', id, exp: Date.now() + 7 * DAY }, SECRET), link = siteUrl(req) + '/approve.html?t=' + encodeURIComponent(t);
    try {
      await mailer.send({ to: OWNER_EMAIL || '(owner)', subject: 'Natiq: new administrator request from ' + username,
        text: `Someone asked to become a Natiq administrator.\n\nUsername: ${username}\nEmail: ${email}\n\nReview the request (you accept or reject it on the next page):\n${link}\n\nThis link works for 7 days. If you do not recognise this request, reject it or ignore this email.\n` });
    } catch (e) { console.error('owner email failed:', e && e.message); }
  }
  async function mailApproved(req, a) {
    const link = siteUrl(req) + '/login.html';
    try {
      await mailer.send({ to: a.email, subject: 'Natiq: your administrator account was approved / تمت الموافقة على حسابك',
        text: `Hello ${a.username},\nYour Natiq administrator account was approved. You can now sign in:\n${link}\n\nمرحبًا ${a.username}،\nتمت الموافقة على حساب المشرف الخاص بك في Natiq. يمكنك الآن تسجيل الدخول:\n${link}\n` });
    } catch (e) { console.error('approval email failed:', e && e.message); }
  }
  async function decide(req, id, action) {
    const a = await store.getAdminById(id);
    if (!a || a.isOwner) return null;
    const to = action === 'approve' ? 'approved' : 'rejected';
    if (action === 'approve' && a.status === 'approved') return a;
    const r = await store.setStatus(id, to);
    if (r && to === 'approved') await mailApproved(req, r);
    return r;
  }

  async function route(req) {
    const { method, query } = req, M = method.toUpperCase();
    const path = String(req.path).replace(/\//g, '-'); // 'admin/signs' and 'admin-signs' are the same route
    // Browser protection: state-changing requests must come from our own pages
    if (M !== 'GET') {
      const host = req.headers['x-forwarded-host'] || req.headers.host, origin = req.headers.origin;
      if (origin) { try { if (new URL(origin).host !== host) return json(403, { error: 'origin' }); } catch { return json(403, { error: 'origin' }); } }
      if (!req.headers['x-natiq']) return json(403, { error: 'header' });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    // ---------- public: signs for the camera (trimmed copy, paged)
    if (path === 'samples' && M === 'GET') {
      const lang = query.get('lang'), after = query.get('after') || '';
      if ((lang && lang !== 'ar' && lang !== 'en') || after.length > 300) return json(400, { error: 'bad' });
      return json(200, await store.listSigns({ lang: lang || null, after, full: false, maxBytes: PAGE_BYTES }));
    }
    // ---------- public helpers
    if (path === 'health' && M === 'GET') return json(200, { ok: true, counts: await store.countByLang(), ms: Date.now() - (req._t0 || Date.now()) });
    if (path === 'signs-version' && M === 'GET') {
      const lang = query.get('lang'); if (lang && lang !== 'ar' && lang !== 'en') return json(400, { error: 'bad' });
      return json(200, { v: await store.signsVersion(lang || null) });
    }
    if (path === 'phrases' && M === 'GET') {
      const lang = query.get('lang'); if (lang !== 'ar' && lang !== 'en') return json(400, { error: 'bad' });
      return json(200, (await store.getSetting('phrases:' + lang)) || {});
    }
    if (path === 'cron-backup' && M === 'GET') { // called by Vercel's scheduler (needs CRON_SECRET)
      if (!env.CRON_SECRET || !safeEqual(req.headers.authorization || '', 'Bearer ' + env.CRON_SECRET)) return json(401, { error: 'auth' });
      if (!OWNER_EMAIL) return json(400, { error: 'no_owner_email' });
      const out = await sendBackup({ store, mailer, to: OWNER_EMAIL, partBytes: +env.BACKUP_PART_BYTES || undefined });
      await store.logAudit({ username: 'automatic', action: 'backup', n: out.signs });
      return json(200, { ok: true, ...out });
    }
    // ---------- session
    if (path === 'me' && M === 'GET') { const s = await auth(req); return s ? json(200, { ok: true, user: who(s.admin) }) : json(401, { ok: false }); }
    if (path === 'logout' && M === 'POST') {
      const sid = cookies(req.headers.cookie)[COOKIE]; if (sid) await store.deleteSession(sha256(sid));
      return json(200, { ok: true }, { cookies: [cookie('', 0, req.https)] });
    }
    if (path === 'login' && M === 'POST') {
      const u = lower(body.u), p = typeof body.p === 'string' ? body.p : '';
      if (!u || u.length > 60 || !p || p.length > 200) return json(401, { ok: false, error: 'wrong' });
      if ((await store.hit('login-ip:' + req.ip, 900)) > 40 || (await store.hit('login-user:' + u, 900)) > 30 || (await store.hit('login-pair:' + req.ip + ':' + u, 900)) > 6) return tooMany();
      const a = await store.getAdminByUsername(u), ok = await verifyPassword(p, a ? a.hash : await dummyHash());
      if (!a || !ok) return json(401, { ok: false, error: 'wrong' });
      if (a.status === 'pending') return json(200, { ok: false, status: 'pending' });
      if (a.status !== 'approved') return json(403, { ok: false, status: 'rejected' });
      const sid = randomToken(32);
      await store.createSession(sha256(sid), a.id, Date.now() + SESSION_MS);
      await store.resetHit('login-pair:' + req.ip + ':' + u);
      return json(200, { ok: true, user: who(a) }, { cookies: [cookie(sid, SESSION_MS / 1000, req.https)] });
    }
    // ---------- registration (always creates a PENDING administrator)
    if (path === 'register' && M === 'POST') {
      if ((await store.hit('register-ip:' + req.ip, 3600)) > 5) return tooMany();
      const username = lower(body.username), email = lower(body.email), pw = body.password;
      if (!USER_RE.test(username)) return json(400, { error: 'username' });
      if (email.length > 254 || !EMAIL_RE.test(email)) return json(400, { error: 'email' });
      if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return json(400, { error: 'password' });
      const r = await store.createAdmin({ username, email, hash: await hashPassword(pw) });
      if (r.dup) return json(409, { error: 'exists' });
      await mailOwnerAboutRequest(req, r.id, username, email);
      return json(200, { ok: true });
    }
    // ---------- owner approval page (link from the email)
    if (path === 'approval') {
      if ((await store.hit('approval-ip:' + req.ip, 3600)) > 40) return tooMany();
      const t = M === 'GET' ? query.get('t') : body.t, p = SECRET && t ? verifyToken(t, SECRET) : null;
      if (!p || p.k !== 'approve') return json(400, { error: 'link' });
      const a = await store.getAdminById(p.id);
      if (!a || a.isOwner) return json(404, { error: 'none' });
      if (M === 'GET') return json(200, { ok: true, username: a.username, email: a.email, status: a.status });
      if (M === 'POST' && (body.action === 'approve' || body.action === 'reject')) {
        if (a.status !== 'pending') return json(200, { ok: true, status: a.status, already: true });
        const r = await decide(req, a.id, body.action);
        await store.logAudit({ username: 'email link', action: body.action, target: a.username });
        return json(200, { ok: true, status: r ? r.status : a.status });
      }
      return json(400, { error: 'bad' });
    }
    // ---------- first-time setup (works only while there is no administrator at all)
    if (path === 'setup') {
      if (M === 'GET') return json(200, { open: !!env.SETUP_KEY && (await store.countAdmins()) === 0 });
      if (M === 'POST') {
        if ((await store.hit('setup-ip:' + req.ip, 3600)) > 10) return tooMany();
        if (!env.SETUP_KEY || (await store.countAdmins()) > 0) return json(403, { error: 'closed' });
        if (typeof body.key !== 'string' || !safeEqual(body.key, env.SETUP_KEY)) return json(403, { error: 'key' });
        const username = lower(body.username), email = lower(body.email), pw = body.password;
        if (!USER_RE.test(username)) return json(400, { error: 'username' });
        if (email.length > 254 || !EMAIL_RE.test(email)) return json(400, { error: 'email' });
        if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return json(400, { error: 'password' });
        const id = await store.createOwner({ username, email, hash: await hashPassword(pw) });
        return id ? json(200, { ok: true }) : json(403, { error: 'closed' });
      }
    }

    // ---------- forgot password (always answers ok, so nobody can probe which emails exist)
    if (path === 'forgot' && M === 'POST') {
      if ((await store.hit('forgot-ip:' + req.ip, 3600)) > 5) return tooMany();
      const email = lower(body.email);
      if (SECRET && email && email.length <= 254 && (await store.hit('forgot-mail:' + email, 3600)) <= 3) {
        const a = await store.getAdminByEmail(email);
        if (a && a.status === 'approved') {
          const t = signToken({ k: 'reset', id: a.id, h: sha256(a.hash).slice(0, 16), exp: Date.now() + 3600e3 }, SECRET), link = siteUrl(req) + '/reset.html?t=' + encodeURIComponent(t);
          try { await mailer.send({ to: a.email, subject: 'Natiq: reset your password / إعادة تعيين كلمة المرور', text: `Hello ${a.username},\nUse this link to choose a new password (valid for 1 hour, works once):\n${link}\n\nIf you did not ask for this, ignore this email.\n\nمرحبًا ${a.username}،\nاستخدم هذا الرابط لاختيار كلمة مرور جديدة (صالح لمدة ساعة ويعمل مرة واحدة):\n${link}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.\n` }); }
          catch (e) { console.error('reset email failed:', e && e.message); }
        }
      }
      return json(200, { ok: true });
    }
    if (path === 'reset' && M === 'POST') {
      if ((await store.hit('reset-ip:' + req.ip, 3600)) > 20) return tooMany();
      const p = SECRET && body.t ? verifyToken(body.t, SECRET) : null, pw = body.password;
      if (!p || p.k !== 'reset') return json(400, { error: 'link' });
      if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return json(400, { error: 'password' });
      const a = await store.getAdminById(p.id);
      if (!a || a.status !== 'approved' || sha256(a.hash).slice(0, 16) !== p.h) return json(400, { error: 'link' }); // link already used
      await store.setPassword(a.id, await hashPassword(pw));
      await store.deleteSessionsExcept(a.id, null);
      return json(200, { ok: true });
    }

    // ================= everything below needs a signed-in, approved administrator =================
    const s = await auth(req);
    if (!s) return json(401, { error: 'auth' });

    if (path === 'admin-signs' && M === 'GET') {
      const after = query.get('after') || ''; if (after.length > 300) return json(400, { error: 'bad' });
      return json(200, await store.listSigns({ lang: null, after, full: true, maxBytes: PAGE_BYTES }));
    }
    if (path === 'sign' && M === 'PUT') {
      const err = validateSign(body); if (err) return json(400, { error: err });
      const imported = req.headers['x-import'] === '1', meta = await store.getSignMeta(body.name);
      if (meta && imported) await snapshot(body.name, s, 'import', body.clips);                      // overwritten by an import
      else if (meta && body.clips.length < meta.n && Date.now() - (await store.lastVersionAt(body.name, 'shrink')) > 10 * 60e3) await snapshot(body.name, s, 'shrink'); // recordings removed
      await store.putSign(body.name, { type: body.type, category: body.category || null, clips: body.clips, createdBy: imported ? null : s.admin.id });
      if (!imported) { // imports are not counted for the scoreboard
        const dSigns = meta ? 0 : 1, dClips = body.clips.length - (meta ? meta.n : 0);
        if (dSigns || dClips) await store.addContribution(s.admin.id, dSigns, dClips);
        if (!meta) await note(s, 'create', body.name, body.clips.length); else if (dClips) await store.logRecord(s.admin.id, s.admin.username, body.name, dClips);
      }
      return json(200, { ok: true });
    }
    if (path === 'sign' && M === 'DELETE') {
      const name = query.get('name'); if (!name || name.length > 200) return json(400, { error: 'bad_name' });
      const meta = await store.getSignMeta(name);
      if (meta) await snapshot(name, s, 'delete');                                                 // recycle bin
      await store.deleteSign(name);
      if (meta && meta.createdBy) await store.addContribution(meta.createdBy, -1, -meta.n); // deleting removes the author's credit
      if (meta) await note(s, 'delete', name, meta.n);
      return json(200, { ok: true });
    }
    // rename / change language, type or category without re-uploading recordings
    if (path === 'sign-edit' && M === 'POST') {
      const from = body.name, to = body.newName, type = body.type, category = body.category || null;
      if (typeof from !== 'string' || typeof to !== 'string' || !to.trim() || to.length > 200 || from.length > 200 || /[\u0000-\u001f]/.test(to) || !TYPES.includes(type) || (category != null && (typeof category !== 'string' || category.length > 60))) return json(400, { error: 'bad' });
      const meta = await store.getSignMeta(from); if (!meta) return json(404, { error: 'none' });
      if (FAMILY(meta.type) !== FAMILY(type)) return json(400, { error: 'family' });
      const r = await store.renameSign(from, to, { type, category });
      if (r === 'ok') await note(s, 'edit', from === to ? from : from + ' → ' + to);
      return r === 'ok' ? json(200, { ok: true }) : json(r === 'exists' ? 409 : 404, { error: r });
    }
    if (path === 'status' && M === 'GET') return json(200, await store.stats());
    if (path === 'audit' && M === 'GET') return json(200, { audit: await store.listAudit(100) });
    if (path === 'audit-note' && M === 'POST') {
      if (!['import', 'export'].includes(body.action)) return json(400, { error: 'bad' });
      await note(s, body.action, null, Math.max(0, Math.min(100000, Number(body.n) || 0))); return json(200, { ok: true });
    }
    if (path === 'versions' && M === 'GET') return json(200, { versions: await store.listVersions() });
    if (path === 'restore' && M === 'POST') {
      const v = await store.getVersion(Number(body.id)); if (!v) return json(404, { error: 'none' });
      await snapshot(v.name, s, 'restore', v.clips);       // never lose the current state either
      await store.putSign(v.name, { type: v.type, category: v.category, clips: v.clips, createdBy: null });
      await note(s, 'restore', v.name, v.clips.length);
      return json(200, { ok: true, name: v.name });
    }
    if (path === 'phrases' && (M === 'PUT' || M === 'DELETE')) {
      const lang = M === 'PUT' ? body.lang : query.get('lang'); if (lang !== 'ar' && lang !== 'en') return json(400, { error: 'bad' });
      if (M === 'DELETE') { await store.deleteSetting('phrases:' + lang); await note(s, 'phrases-reset', lang); return json(200, { ok: true }); }
      const starters = list(body.starters, 300, 120), quick = list(body.quick, 30, 160), words = list(body.words, 3000, 40, true);
      if (!starters || !quick || !words) return json(400, { error: 'bad_list' });
      await store.setSetting('phrases:' + lang, { starters, quick, words });
      await note(s, 'phrases', lang, starters.length + quick.length + words.length);
      return json(200, { ok: true });
    }
    if (path === 'backup-now' && M === 'POST') {
      if (!s.admin.isOwner) return json(403, { error: 'owner' });
      if (!OWNER_EMAIL) return json(400, { error: 'no_owner_email' });
      if ((await store.hit('backup:' + s.admin.id, 3600)) > 3) return tooMany();
      const out = await sendBackup({ store, mailer, to: OWNER_EMAIL, partBytes: +env.BACKUP_PART_BYTES || undefined });
      await note(s, 'backup', null, out.signs); return json(200, { ok: true, ...out });
    }
    if (path === 'team' && M === 'GET') return json(200, { board: await store.scoreboard(), me: s.admin.id });
    if (path === 'password' && M === 'POST') {
      if ((await store.hit('pw:' + s.admin.id, 900)) > 6) return tooMany();
      const cur = typeof body.current === 'string' ? body.current : '', nw = body.password;
      if (typeof nw !== 'string' || nw.length < 8 || nw.length > 128) return json(400, { error: 'password' });
      if (!(await verifyPassword(cur, s.admin.hash))) return json(401, { error: 'current' });
      await store.setPassword(s.admin.id, await hashPassword(nw));
      await store.deleteSessionsExcept(s.admin.id, s.idHash); // other devices are signed out
      return json(200, { ok: true });
    }
    // ---------- account management: owner only
    if (path === 'admin-accounts') {
      if (!s.admin.isOwner) return json(403, { error: 'owner' });
      if (M === 'GET') return json(200, { accounts: await store.listAdmins() });
      if (M === 'POST') {
        const id = Number(body.id), act = body.action;
        if (!Number.isInteger(id) || id === s.admin.id || !['approve', 'reject', 'revoke', 'delete'].includes(act)) return json(400, { error: 'bad' });
        if (act === 'delete') { const a = await store.getAdminById(id); if (!a || a.isOwner || !(await store.deleteAdmin(id))) return json(404, { error: 'none' }); await note(s, 'delete-admin', a.username); return json(200, { ok: true, accounts: await store.listAdmins() }); }
        const r = await decide(req, id, act === 'approve' ? 'approve' : 'reject');
        if (r) await note(s, act, r.username);
        return r ? json(200, { ok: true, accounts: await store.listAdmins() }) : json(404, { error: 'none' });
      }
    }
    return json(404, { error: 'not_found' });
  }

  return {
    async handle(req) {
      try { req._t0 = Date.now(); await store.init(); return await route(req); }
      catch (e) { console.error('API error:', e); return json(500, { error: 'server' }); }
    },
  };
}
