// Team page: scoreboard (everyone), change my password (everyone), manage administrators (owner only).
(() => {
  const $ = s => document.querySelector(s), t = L.t;
  const H = () => ({ 'content-type': 'application/json', 'x-natiq': '1' });
  const call = async (p, o) => {
    const r = await fetch('/api/' + p, o).catch(() => null);
    if (!r) return { _s: 0 };
    if (r.status === 401) { location.href = 'login.html?next=team.html'; return { _s: 401 }; }
    const j = await r.json().catch(() => ({})); j._s = r.status; return j;
  };
  let ME = null, mode = 'all', data = null;
  const say = (id, k, good, vars) => { const m = $(id); m.textContent = k ? t(k, vars) : ''; m.className = 'mut ' + (good ? 'good' : 'bad'); };

  async function boot() {
    const r = await fetch('/api/me').catch(() => null);
    if (!r) { $('#boot').textContent = t('auth.err.server'); return; }
    if (r.status === 401) { location.href = 'login.html?next=team.html'; return; }
    const d = await r.json().catch(() => ({}));
    if (!d.user) { $('#boot').textContent = t('auth.err.server'); return; }
    ME = d.user; $('#boot').style.display = 'none'; $('#main').style.display = ''; $('#out').style.display = ''; $('#who').textContent = ME.username;
    $('#whoami').textContent = t('team.acct.who', { u: ME.username, e: ME.email });
    if (ME.isOwner) { $('#accts').style.display = ''; $('#bk').style.display = ''; loadAccounts(); }
    loadBoard(); loadActivity();
  }

  // ---------- scoreboard
  async function loadBoard() {
    const d = await call('team');
    if (d._s !== 200) { say('#bmsg', 'team.loaderr', false, { c: d._s || 'network' }); return; }
    data = d; say('#bmsg', ''); renderBoard();
  }
  function renderBoard() {
    const w = mode === 'week', rows = (data.board || []).map(x => ({ ...x, s: w ? x.wsigns : x.signs, c: w ? x.wclips : x.clips }));
    rows.sort((a, b) => b.c - a.c || b.s - a.s || b.done - a.done || a.username.localeCompare(b.username));
    const tb = $('#board'); tb.innerHTML = ''; const medal = ['🥇', '🥈', '🥉'];
    const cell = (txt, cls) => { const td = document.createElement('td'); td.textContent = txt; if (cls) td.className = cls; return td; };
    rows.forEach((x, i) => {
      const tr = document.createElement('tr'); if (x.id === data.me) tr.className = 'me';
      const nm = cell(x.username + (x.id === data.me ? ' ' + t('team.you') : '')); nm.dir = 'auto';
      tr.append(cell(i < 3 && x.c > 0 ? medal[i] : String(i + 1), 'n'), nm, cell(x.s, 'n'), cell(x.c, 'n'), cell(w ? '—' : x.done, 'n'));
      tb.append(tr);
    });
    if (rows.length) {
      const sum = k => rows.reduce((a, x) => a + x[k], 0), tr = document.createElement('tr'); tr.className = 'tot';
      tr.append(cell(''), cell(t('team.total')), cell(sum('s'), 'n'), cell(sum('c'), 'n'), cell(w ? '—' : sum('done'), 'n')); tb.append(tr);
    } else say('#bmsg', 'team.empty', true);
    $('#rAll').className = w ? 'ghost' : 'ok'; $('#rWeek').className = w ? 'ok' : 'ghost';
  }
  $('#rAll').onclick = () => { mode = 'all'; if (data) renderBoard(); };
  $('#rWeek').onclick = () => { mode = 'week'; if (data) renderBoard(); };

  // ---------- change my password
  $('#pw').onsubmit = async e => {
    e.preventDefault(); say('#pmsg', '');
    if ($('#pn').value !== $('#pn2').value) return say('#pmsg', 'auth.err.match');
    const b = $('#pgo'); b.disabled = true;
    const r = await call('password', { method: 'POST', headers: H(), body: JSON.stringify({ current: $('#pc').value, password: $('#pn').value }) });
    b.disabled = false;
    if (r.ok) { $('#pc').value = $('#pn').value = $('#pn2').value = ''; return say('#pmsg', 'team.pw.ok', true); }
    say('#pmsg', r._s === 429 ? 'auth.err.many' : r.error === 'current' ? 'team.err.current' : r.error === 'password' ? 'auth.err.password' : 'auth.err.server');
  };

  // ---------- administrator accounts (owner only)
  async function loadAccounts() {
    const d = await call('admin-accounts');
    if (d._s !== 200) { say('#amsg', 'team.loaderr', false, { c: d._s || 'network' }); return; }
    renderAccounts(d.accounts || []);
  }
  function renderAccounts(list) {
    const box = $('#acctlist'); box.innerHTML = ''; say('#amsg', '');
    const order = { pending: 0, approved: 1, rejected: 2 };
    list.sort((a, b) => order[a.status] - order[b.status] || a.id - b.id);
    list.forEach(a => {
      const d = document.createElement('div'); d.className = 'row'; d.style.cssText = 'padding:10px 0;border-top:1px solid var(--line)';
      const tx = document.createElement('div'); tx.className = 'grow';
      const nm = document.createElement('b'); nm.textContent = a.username; nm.dir = 'ltr';
      const em = document.createElement('span'); em.className = 'mut'; em.dir = 'ltr'; em.textContent = ' ' + a.email;
      const st = document.createElement('span'); st.className = 'chip tok'; st.style.cursor = 'default'; st.textContent = t('adm.acc.' + (a.isOwner ? 'owner' : a.status));
      tx.append(nm, em, ' ', st); d.append(tx);
      const b = (key, act, cls, confirmKey) => {
        const x = document.createElement('button'); x.textContent = t(key); x.className = cls || 'ghost';
        x.onclick = async () => {
          if (confirmKey && !confirm(t(confirmKey, { n: a.username }))) return;
          x.disabled = true;
          const r = await call('admin-accounts', { method: 'POST', headers: H(), body: JSON.stringify({ id: a.id, action: act }) });
          if (r.accounts) { renderAccounts(r.accounts); loadBoard(); } else { x.disabled = false; say('#amsg', 'auth.err.server'); }
        };
        d.append(x);
      };
      if (!a.isOwner) {
        if (a.status === 'pending') { b('adm.acc.approve', 'approve', 'ok'); b('adm.acc.reject', 'reject', 'ghost'); }
        else if (a.status === 'approved') b('adm.acc.revoke', 'revoke', 'ghost');
        else b('adm.acc.approve', 'approve', 'ok');
        b('adm.acc.delete', 'delete', 'bad', 'adm.acc.delconfirm');
      }
      box.append(d);
    });
    if (!list.length) box.textContent = t('adm.acc.none');
  }
  // ---------- activity log (everyone can read it)
  async function loadActivity() {
    const d = await call('audit'), box = $('#actlist'); box.innerHTML = '';
    if (d._s !== 200) { say('#actmsg', 'team.loaderr', false, { c: d._s || 'network' }); return; }
    const rows = d.audit || []; if (!rows.length) { say('#actmsg', 'act.none', true); return; } say('#actmsg', '');
    rows.forEach(x => {
      const row = document.createElement('div'); row.style.cssText = 'padding:7px 0;border-top:1px solid var(--line);font-size:15px';
      const key = 'act.' + x.action, label = t(key) === key ? x.action : t(key, { n: x.n });
      const who = document.createElement('b'); who.textContent = x.username; who.dir = 'auto';
      const tg = document.createElement('bdi'); tg.textContent = x.target ? ' ' + L.signName(x.target) : '';
      const tm = document.createElement('span'); tm.className = 'mut'; tm.textContent = '  ·  ' + new Date(x.at).toLocaleString(L.lang === 'ar' ? 'ar-EG' : undefined);
      row.append(who, ' ' + label, tg, tm); box.append(row);
    });
  }
  // ---------- email a backup now (owner)
  $('#bkNow').onclick = async () => {
    const b = $('#bkNow'); b.disabled = true; say('#bkmsg', 'bk.sending', true);
    const r = await call('backup-now', { method: 'POST', headers: H() });
    b.disabled = false;
    if (r.ok) { say('#bkmsg', 'bk.done', true, { p: r.parts, s: r.signs }); loadActivity(); }
    else say('#bkmsg', r._s === 429 ? 'auth.err.many' : r.error === 'no_owner_email' ? 'bk.noemail' : 'bk.fail', false, { c: r._s || 'network' });
  };
  $('#out').onclick = async () => { await call('logout', { method: 'POST', headers: H() }); location.href = 'login.html'; };
  boot();
})();
