// Local store (no database needed): signs in data/*.json (same format as before), accounts in data/_meta/*.json.
import fs from 'node:fs'; import path from 'node:path';
import { langOf, publish, takeBySize, NEED } from './signs.mjs';

export function createFileStore(DATA) {
  const META = path.join(DATA, '_meta');
  fs.mkdirSync(META, { recursive: true });
  const mf = n => path.join(META, n + '.json');
  const read = (n, d) => { try { return JSON.parse(fs.readFileSync(mf(n), 'utf8')); } catch { return d; } };
  const write = (n, v) => { const t = mf(n) + '.tmp'; fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, mf(n)); };
  const sf = n => path.join(DATA, encodeURIComponent(n) + '.json');
  const pubAdmin = a => ({ id: a.id, username: a.username, email: a.email, status: a.status, isOwner: a.isOwner, createdAt: a.createdAt });
  const A = () => read('admins', { next: 1, list: [] });

  return {
    async init() {},
    async countAdmins() { return A().list.length; },
    async createOwner({ username, email, hash }) {
      const d = A(); if (d.list.length) return null;
      const id = d.next++; d.list.push({ id, username, email, hash, status: 'approved', isOwner: true, createdAt: new Date().toISOString() }); write('admins', d); return id;
    },
    async createAdmin({ username, email, hash }) {
      const d = A();
      if (d.list.some(a => a.username === username)) return { dup: 'username' };
      if (d.list.some(a => a.email === email)) return { dup: 'email' };
      const id = d.next++; d.list.push({ id, username, email, hash, status: 'pending', isOwner: false, createdAt: new Date().toISOString() }); write('admins', d); return { id };
    },
    async getAdminByUsername(u) { return A().list.find(a => a.username === u) || null; },
    async getAdminByEmail(e) { return A().list.find(a => a.email === e) || null; },
    async getAdminById(id) { return A().list.find(a => a.id === id) || null; },
    async listAdmins() { return A().list.map(pubAdmin); },
    async setStatus(id, status) {
      const d = A(), a = d.list.find(x => x.id === id && !x.isOwner); if (!a) return null;
      a.status = status; write('admins', d);
      if (status !== 'approved') { const s = read('sessions', {}); for (const k of Object.keys(s)) if (s[k].adminId === id) delete s[k]; write('sessions', s); }
      return a;
    },
    async setPassword(id, hash) { const d = A(), a = d.list.find(x => x.id === id); if (a) { a.hash = hash; write('admins', d); } },
    async deleteSessionsExcept(adminId, keepHash) { const s = read('sessions', {}); for (const k of Object.keys(s)) if (s[k].adminId === adminId && k !== keepHash) delete s[k]; write('sessions', s); },
    async deleteAdmin(id) {
      const d = A(), i = d.list.findIndex(x => x.id === id && !x.isOwner); if (i < 0) return false;
      d.list.splice(i, 1); write('admins', d);
      const s = read('sessions', {}); for (const k of Object.keys(s)) if (s[k].adminId === id) delete s[k]; write('sessions', s);
      return true;
    },
    async createSession(idHash, adminId, expMs) {
      const s = read('sessions', {}), now = Date.now();
      for (const k of Object.keys(s)) if (s[k].expires < now) delete s[k];
      s[idHash] = { adminId, expires: expMs }; write('sessions', s);
    },
    async getSession(idHash) { const s = read('sessions', {})[idHash]; return s && s.expires > Date.now() ? s : null; },
    async extendSession(idHash, expMs) { const s = read('sessions', {}); if (s[idHash]) { s[idHash].expires = expMs; write('sessions', s); } },
    async deleteSession(idHash) { const s = read('sessions', {}); delete s[idHash]; write('sessions', s); },
    async hit(key, windowSec) {
      const r = read('rate', {}), now = Date.now();
      for (const k of Object.keys(r)) if (r[k].reset <= now) delete r[k];
      const e = r[key] || (r[key] = { n: 0, reset: now + windowSec * 1000 }); e.n++; write('rate', r); return e.n;
    },
    async resetHit(key) { const r = read('rate', {}); delete r[key]; write('rate', r); },

    // ---- editable settings (phrases) ----
    async getSetting(key) { return read('settings', {})[key] ?? null; },
    async setSetting(key, value) { const o = read('settings', {}); o[key] = value; write('settings', o); },
    async deleteSetting(key) { const o = read('settings', {}); delete o[key]; write('settings', o); },
    // ---- activity log ----
    async logAudit({ adminId, username, action, target, n }) {
      const a = read('audit', { next: 1, list: [] }); a.list.unshift({ id: a.next++, at: Date.now(), adminId: adminId || null, username, action, target: target || null, n: n || 0 });
      a.list = a.list.slice(0, 1000); write('audit', a);
    },
    async logRecord(adminId, username, target, delta) {
      const a = read('audit', { next: 1, list: [] }), hit = a.list.find(x => x.action === 'record' && x.adminId === adminId && x.target === target && x.at > Date.now() - 15 * 60e3);
      if (hit) { hit.n += delta; hit.at = Date.now(); write('audit', a); }
      else { a.list.unshift({ id: a.next++, at: Date.now(), adminId, username, action: 'record', target, n: delta }); a.list = a.list.slice(0, 1000); write('audit', a); }
    },
    async listAudit(limit) { return read('audit', { list: [] }).list.slice(0, limit).map(x => ({ id: x.id, at: x.at, username: x.username, action: x.action, target: x.target, n: x.n })); },
    // ---- cache stamps + counts ----
    async signsVersion(lang) {
      let n = 0, m = 0;
      for (const f of fs.readdirSync(DATA)) {
        if (!f.endsWith('.json')) continue;
        if (lang && langOf(decodeURIComponent(f.slice(0, -5))) !== lang) continue;
        n++; m = Math.max(m, Math.round(fs.statSync(path.join(DATA, f)).mtimeMs));
      }
      return n + ':' + m;
    },
    async countByLang() { const o = { ar: 0, en: 0 }; for (const f of fs.readdirSync(DATA)) if (f.endsWith('.json')) o[langOf(decodeURIComponent(f.slice(0, -5)))]++; return o; },
    // ---- version history / recycle bin ----
    async getSignFull(name) {
      try { const s = JSON.parse(fs.readFileSync(sf(name), 'utf8')); return { name, type: s.type, category: s.category || null, clips: s.clips, createdBy: s.createdBy || null }; } catch { return null; }
    },
    async lastVersionAt(name, reason) { const v = read('versions', { next: 1, list: [] }).list.find(x => x.name === name && x.reason === reason); return v ? v.at : 0; },
    async addVersion({ name, adminId, username, reason, type, category, clips }) {
      const v = read('versions', { next: 1, list: [] }), id = v.next++;
      fs.mkdirSync(path.join(META, 'v'), { recursive: true }); fs.writeFileSync(path.join(META, 'v', id + '.json'), JSON.stringify({ type, category: category || null, clips }));
      v.list.unshift({ id, name, at: Date.now(), adminId: adminId || null, username: username || null, reason, type, category: category || null, n: clips.length });
      const keep = []; const per = {};
      for (const x of v.list) { per[x.name] = (per[x.name] || 0) + 1; if (per[x.name] <= 5 && keep.length < 200) keep.push(x); else { try { fs.unlinkSync(path.join(META, 'v', x.id + '.json')); } catch {} } }
      v.list = keep; write('versions', v);
    },
    async listVersions() { return read('versions', { list: [] }).list.map(x => ({ id: x.id, name: x.name, at: x.at, username: x.username, reason: x.reason, type: x.type, category: x.category, n: x.n })); },
    async getVersion(id) {
      const m = read('versions', { list: [] }).list.find(x => x.id === id); if (!m) return null;
      try { const d = JSON.parse(fs.readFileSync(path.join(META, 'v', id + '.json'), 'utf8')); return { id, name: m.name, type: d.type, category: d.category, clips: d.clips }; } catch { return null; }
    },
    async getSignMeta(name) {
      try { const s = JSON.parse(fs.readFileSync(sf(name), 'utf8')); return { type: s.type, createdBy: s.createdBy || null, n: (s.clips || []).length }; } catch { return null; }
    },
    async putSign(name, { type, category, clips, createdBy }) {
      let by = createdBy || null;
      try { const old = JSON.parse(fs.readFileSync(sf(name), 'utf8')); by = old.createdBy || null; } catch {}
      const o = { type, clips }; if (category) o.category = category; if (by) o.createdBy = by;
      fs.writeFileSync(sf(name), JSON.stringify(o));
    },
    async renameSign(from, to, { type, category }) {
      let s; try { s = JSON.parse(fs.readFileSync(sf(from), 'utf8')); } catch { return 'missing'; }
      if (to !== from && fs.existsSync(sf(to))) return 'exists';
      const o = { type, clips: s.clips }; if (category) o.category = category; if (s.createdBy) o.createdBy = s.createdBy;
      fs.writeFileSync(sf(to), JSON.stringify(o)); if (to !== from) fs.unlinkSync(sf(from));
      return 'ok';
    },
    async addContribution(adminId, signs, clips) { const c = read('contrib', []); c.push({ adminId, at: Date.now(), signs, clips }); write('contrib', c); },
    async scoreboard() {
      const c = read('contrib', []), week = Date.now() - 7 * 864e5, done = {};
      for (const f of fs.readdirSync(DATA)) {
        if (!f.endsWith('.json')) continue;
        try { const s = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); if (s.createdBy && (s.clips || []).length >= NEED(s.type)) done[s.createdBy] = (done[s.createdBy] || 0) + 1; } catch {}
      }
      return A().list.filter(a => a.status === 'approved').map(a => {
        const mine = c.filter(x => x.adminId === a.id), w = mine.filter(x => x.at > week), sum = (l, k) => l.reduce((t, x) => t + x[k], 0);
        return { id: a.id, username: a.username, signs: sum(mine, 'signs'), clips: sum(mine, 'clips'), wsigns: sum(w, 'signs'), wclips: sum(w, 'clips'), done: done[a.id] || 0 };
      });
    },
    async stats() {
      let signs = 0, clips = 0;
      for (const f of fs.readdirSync(DATA)) { if (!f.endsWith('.json')) continue; try { const s = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); signs++; clips += (s.clips || []).length; } catch {} }
      const l = A().list; return { signs, clips, admins: l.filter(a => a.status === 'approved').length, pending: l.filter(a => a.status === 'pending').length };
    },
    async deleteSign(name) { try { fs.unlinkSync(sf(name)); } catch {} },
    async listSigns({ lang, after, full, maxBytes }) {
      const rows = [];
      for (const f of fs.readdirSync(DATA)) {
        if (!f.endsWith('.json')) continue;
        const name = decodeURIComponent(f.slice(0, -5));
        if (lang && langOf(name) !== lang) continue;
        if (after && !(name > after)) continue;
        let s; try { s = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { continue; }
        const clips = full ? s.clips : publish(s.type, s.clips || []);
        rows.push({ name, size: JSON.stringify(clips).length, type: s.type, category: s.category, clips });
      }
      rows.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      const n = takeBySize(rows, maxBytes), signs = {};
      for (const r of rows.slice(0, n)) { signs[r.name] = { type: r.type, clips: r.clips }; if (r.category) signs[r.name].category = r.category; }
      return { signs, next: n < rows.length ? rows[n - 1].name : null };
    },
  };
}
