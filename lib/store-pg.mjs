// Database store for Neon (Postgres). `q(text, params)` must return an array of rows.
import { langOf, publish, takeBySize } from './signs.mjs';

const SCHEMA = [
  `create table if not exists admins (
     id serial primary key, username text not null unique, email text not null unique, pass_hash text not null,
     status text not null default 'pending' check (status in ('pending','approved','rejected')),
     is_owner boolean not null default false, created_at timestamptz not null default now(), decided_at timestamptz)`,
  `create table if not exists sessions (
     id text primary key, admin_id int not null references admins(id) on delete cascade,
     expires_at timestamptz not null, created_at timestamptz not null default now())`,
  `create index if not exists sessions_admin on sessions(admin_id)`,
  `create table if not exists rate (key text primary key, n int not null, reset_at timestamptz not null)`,
  `create table if not exists signs (
     name text primary key, lang text not null, type text not null, category text,
     clips jsonb not null, pub jsonb not null, size int not null, full_size int not null,
     updated_at timestamptz not null default now())`,
  `create index if not exists signs_lang on signs(lang, name)`,
  `alter table signs add column if not exists created_by int`,
  `create table if not exists contrib (
     id bigserial primary key, admin_id int references admins(id) on delete set null,
     at timestamptz not null default now(), signs int not null default 0, clips int not null default 0)`,
  `create index if not exists contrib_admin on contrib(admin_id, at)`,
  `create table if not exists settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now())`,
  `create table if not exists audit (
     id bigserial primary key, at timestamptz not null default now(), admin_id int, username text not null,
     action text not null, target text, n int not null default 0)`,
  `create table if not exists sign_versions (
     id bigserial primary key, name text not null, at timestamptz not null default now(), admin_id int, username text,
     reason text not null, type text not null, category text, n int not null, clips jsonb not null)`,
  `create index if not exists sign_versions_name on sign_versions(name, id)`,
];
const admin = r => r && ({ id: r.id, username: r.username, email: r.email, hash: r.pass_hash, status: r.status, isOwner: r.is_owner, createdAt: r.created_at });
const pub = r => ({ id: r.id, username: r.username, email: r.email, status: r.status, isOwner: r.is_owner, createdAt: r.created_at });

export function createPgStore(q) {
  let ready;
  const init = () => ready || (ready = (async () => {
    for (const s of SCHEMA) {
      try { await q(s, []); }
      catch (e) { if (!/already exists|duplicate key/i.test(String(e && e.message))) throw e; } // two cold starts at once
    }
  })().catch(e => { ready = null; throw e; }));

  return {
    init,
    async countAdmins() { return +(await q('select count(*)::int as n from admins', []))[0].n; },
    async createOwner({ username, email, hash }) {
      const r = await q(`insert into admins(username,email,pass_hash,status,is_owner,decided_at)
        select $1,$2,$3,'approved',true,now() where not exists (select 1 from admins) returning id`, [username, email, hash]);
      return r[0] ? r[0].id : null;
    },
    async createAdmin({ username, email, hash }) {
      try {
        const r = await q(`insert into admins(username,email,pass_hash) values($1,$2,$3) returning id`, [username, email, hash]);
        return { id: r[0].id };
      } catch (e) {
        if (e && e.code === '23505') {
          const x = await q('select username from admins where username=$1', [username]);
          return { dup: x.length ? 'username' : 'email' };
        }
        throw e;
      }
    },
    async getAdminByUsername(u) { return admin((await q('select * from admins where username=$1', [u]))[0]); },
    async getAdminByEmail(e) { return admin((await q('select * from admins where email=$1', [e]))[0]); },
    async getAdminById(id) { return admin((await q('select * from admins where id=$1', [id]))[0]); },
    async listAdmins() { return (await q('select * from admins order by id', [])).map(pub); },
    async setStatus(id, status) {
      const r = await q('update admins set status=$2, decided_at=now() where id=$1 and is_owner=false returning *', [id, status]);
      if (status !== 'approved') await q('delete from sessions where admin_id=$1', [id]);
      return admin(r[0]);
    },
    async setPassword(id, hash) { await q('update admins set pass_hash=$2 where id=$1', [id, hash]); },
    async deleteSessionsExcept(adminId, keepHash) { await q('delete from sessions where admin_id=$1 and id<>$2', [adminId, keepHash || '']); },
    async deleteAdmin(id) { return (await q('delete from admins where id=$1 and is_owner=false returning id', [id])).length > 0; },
    async createSession(idHash, adminId, expMs) {
      await q('delete from sessions where expires_at<now()', []);
      await q('delete from rate where reset_at<now()', []);
      await q(`insert into sessions(id,admin_id,expires_at) values($1,$2,to_timestamp($3::double precision/1000.0))`, [idHash, adminId, expMs]);
    },
    async getSession(idHash) {
      const r = await q(`select admin_id, extract(epoch from expires_at)*1000 as exp from sessions where id=$1 and expires_at>now()`, [idHash]);
      return r[0] ? { adminId: r[0].admin_id, expires: Number(r[0].exp) } : null;
    },
    async extendSession(idHash, expMs) { await q(`update sessions set expires_at=to_timestamp($2::double precision/1000.0) where id=$1`, [idHash, expMs]); },
    async deleteSession(idHash) { await q('delete from sessions where id=$1', [idHash]); },
    async hit(key, windowSec) {
      const r = await q(`insert into rate(key,n,reset_at) values($1,1,now()+$2::int*interval '1 second')
        on conflict(key) do update set
          n = case when rate.reset_at<=now() then 1 else rate.n+1 end,
          reset_at = case when rate.reset_at<=now() then now()+$2::int*interval '1 second' else rate.reset_at end
        returning n`, [key, windowSec]);
      return +r[0].n;
    },
    async resetHit(key) { await q('delete from rate where key=$1', [key]); },

    // ---- editable settings (phrases) ----
    async getSetting(key) { const r = await q('select value from settings where key=$1', [key]); return r[0] ? r[0].value : null; },
    async setSetting(key, value) {
      await q(`insert into settings(key,value,updated_at) values($1,$2::jsonb,now())
        on conflict(key) do update set value=excluded.value, updated_at=now()`, [key, JSON.stringify(value)]);
    },
    async deleteSetting(key) { await q('delete from settings where key=$1', [key]); },
    // ---- activity log ----
    async logAudit({ adminId, username, action, target, n }) {
      await q('insert into audit(admin_id,username,action,target,n) values($1,$2,$3,$4,$5)', [adminId || null, username, action, target || null, n || 0]);
    },
    // many recordings in a row are merged into one line (same person, same sign, within 15 minutes)
    async logRecord(adminId, username, target, delta) {
      const u = await q(`update audit set n=n+$3, at=now() where id=(select id from audit where admin_id=$1 and target=$2 and action='record'
        and at>now()-interval '15 minutes' order by id desc limit 1) returning id`, [adminId, target, delta]);
      if (!u.length) await q(`insert into audit(admin_id,username,action,target,n) values($1,$4,'record',$2,$3)`, [adminId, target, delta, username]);
    },
    async listAudit(limit) {
      return (await q('select id, extract(epoch from at)*1000 as at, username, action, target, n from audit order by id desc limit $1', [limit]))
        .map(r => ({ id: +r.id, at: Math.round(+r.at), username: r.username, action: r.action, target: r.target, n: r.n }));
    },
    // ---- cache stamps + counts ----
    async signsVersion(lang) {
      const r = (await q(`select count(*)::int as n, coalesce(max(extract(epoch from updated_at)*1000),0)::float8 as m from signs where ($1::text is null or lang=$1)`, [lang || null]))[0];
      return r.n + ':' + Math.round(+r.m);
    },
    async countByLang() {
      const r = await q('select lang, count(*)::int as n from signs group by lang', []), o = { ar: 0, en: 0 };
      for (const x of r) o[x.lang] = +x.n; return o;
    },
    // ---- version history / recycle bin ----
    async getSignFull(name) {
      const r = await q('select name, type, category, clips, created_by from signs where name=$1', [name]);
      return r[0] ? { name: r[0].name, type: r[0].type, category: r[0].category, clips: r[0].clips, createdBy: r[0].created_by } : null;
    },
    async lastVersionAt(name, reason) {
      const r = await q(`select extract(epoch from at)*1000 as t from sign_versions where name=$1 and reason=$2 order by id desc limit 1`, [name, reason]);
      return r[0] ? +r[0].t : 0;
    },
    async addVersion({ name, adminId, username, reason, type, category, clips }) {
      await q(`insert into sign_versions(name,admin_id,username,reason,type,category,n,clips) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [name, adminId || null, username || null, reason, type, category || null, clips.length, JSON.stringify(clips)]);
      await q('delete from sign_versions where name=$1 and id not in (select id from sign_versions where name=$1 order by id desc limit 5)', [name]);
      await q('delete from sign_versions where id not in (select id from sign_versions order by id desc limit 200)', []);
    },
    async listVersions() {
      return (await q(`select id, name, extract(epoch from at)*1000 as at, username, reason, type, category, n from sign_versions order by id desc limit 200`, []))
        .map(r => ({ id: +r.id, name: r.name, at: Math.round(+r.at), username: r.username, reason: r.reason, type: r.type, category: r.category, n: r.n }));
    },
    async getVersion(id) {
      const r = await q('select id, name, type, category, clips from sign_versions where id=$1', [id]);
      return r[0] ? { id: +r[0].id, name: r[0].name, type: r[0].type, category: r[0].category, clips: r[0].clips } : null;
    },
    async getSignMeta(name) {
      const r = await q('select type, created_by, jsonb_array_length(clips) as n from signs where name=$1', [name]);
      return r[0] ? { type: r[0].type, createdBy: r[0].created_by, n: +r[0].n } : null;
    },
    // createdBy is only used when the sign is new (the author never changes afterwards)
    async putSign(name, { type, category, clips, createdBy }) {
      const p = publish(type, clips), pj = JSON.stringify(p), cj = JSON.stringify(clips);
      await q(`insert into signs(name,lang,type,category,clips,pub,size,full_size,updated_at,created_by)
        values($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,now(),$9::int)
        on conflict(name) do update set lang=excluded.lang,type=excluded.type,category=excluded.category,
          clips=excluded.clips,pub=excluded.pub,size=excluded.size,full_size=excluded.full_size,updated_at=now()`,
        [name, langOf(name), type, category || null, cj, pj, pj.length, cj.length, createdBy || null]);
    },
    // rename / change language / type / category WITHOUT re-uploading the recordings; keeps the author
    async renameSign(from, to, { type, category }) {
      const r = await q('select clips from signs where name=$1', [from]);
      if (!r[0]) return 'missing';
      if (to !== from && (await q('select 1 from signs where name=$1', [to])).length) return 'exists';
      const pj = JSON.stringify(publish(type, r[0].clips));
      await q('update signs set name=$2, lang=$3, type=$4, category=$5, pub=$6::jsonb, size=$7, updated_at=now() where name=$1',
        [from, to, langOf(to), type, category || null, pj, pj.length]);
      return 'ok';
    },
    async addContribution(adminId, signs, clips) { await q('insert into contrib(admin_id,signs,clips) values($1,$2,$3)', [adminId, signs, clips]); },
    async scoreboard() {
      const rows = await q(`select a.id, a.username,
          coalesce(sum(c.signs),0)::int as signs, coalesce(sum(c.clips),0)::int as clips,
          coalesce(sum(c.signs) filter (where c.at > now() - interval '7 days'),0)::int as wsigns,
          coalesce(sum(c.clips) filter (where c.at > now() - interval '7 days'),0)::int as wclips
        from admins a left join contrib c on c.admin_id=a.id where a.status='approved' group by a.id, a.username order by a.id`, []);
      const done = await q(`select created_by as id, count(*)::int as n from signs where created_by is not null
        and jsonb_array_length(clips) >= (case when type in ('letter','number','still') then 80 else 30 end) group by created_by`, []);
      const dm = Object.fromEntries(done.map(d => [d.id, +d.n]));
      return rows.map(r => ({ id: r.id, username: r.username, signs: +r.signs, clips: +r.clips, wsigns: +r.wsigns, wclips: +r.wclips, done: dm[r.id] || 0 }));
    },
    async stats() {
      const a = (await q('select count(*)::int as n, coalesce(sum(jsonb_array_length(clips)),0)::int as c from signs', []))[0];
      const b = (await q(`select count(*) filter (where status='approved')::int as ok, count(*) filter (where status='pending')::int as wait from admins`, []))[0];
      return { signs: +a.n, clips: +a.c, admins: +b.ok, pending: +b.wait };
    },
    async deleteSign(name) { await q('delete from signs where name=$1', [name]); },
    // One page of signs. `full` = every recording (admin); otherwise the trimmed published copy (customers).
    async listSigns({ lang, after, full, maxBytes }) {
      const sz = full ? 'full_size' : 'size', LIMIT = 400;
      const rows = (await q(`select name, ${sz} as size from signs
        where ($1::text is null or lang=$1) and ($2::text is null or name collate "C" > $2::text collate "C")
        order by name collate "C" limit ${LIMIT}`, [lang || null, after || null])).map(r => ({ name: r.name, size: +r.size }));
      const n = takeBySize(rows, maxBytes), names = rows.slice(0, n).map(r => r.name);
      if (!names.length) return { signs: {}, next: null };
      const col = full ? 'clips' : 'pub';
      const data = await q(`select name, type, category, ${col} as clips from signs where name = any($1::text[])`, [names]);
      const signs = {};
      for (const r of data.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name))) {
        signs[r.name] = { type: r.type, clips: r.clips };
        if (r.category) signs[r.name].category = r.category;
      }
      return { signs, next: n < rows.length || rows.length === LIMIT ? names[names.length - 1] : null };
    },
  };
}
