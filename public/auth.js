// Sign-in, registration, waiting page, owner approval page and first-time setup (one file, chosen by <body data-page>).
(() => {
  const $ = s => document.querySelector(s), page = document.body.dataset.page, t = L.t;
  const say = (k, good, vars) => { const m = $('#msg'); if (!m) return; m.textContent = k ? t(k, vars) : ''; m.className = 'mut ' + (good ? 'good' : 'bad'); };
  const nextUrl = () => { const n = new URLSearchParams(location.search).get('next'); return /^[a-z0-9._-]+\.html$/i.test(n || '') ? n : 'admin.html'; };
  const err = r => ({ wrong: 'auth.err.wrong', too_many: 'auth.err.many', username: 'auth.err.username', email: 'auth.err.email', password: 'auth.err.password', exists: 'auth.err.exists', key: 'auth.err.key', closed: 'auth.err.closed', link: 'auth.err.link' }[r._s === 429 ? 'too_many' : r.error] || 'auth.err.server');
  const busy = (b, on) => { if (b) b.disabled = on; };

  if (page === 'login') {
    fetch('/api/me').then(r => { if (r.ok) location.replace(nextUrl()); }).catch(() => {});
    $('#f').onsubmit = async e => {
      e.preventDefault(); const b = $('#go'); busy(b, true); say('');
      const r = await L.post('login', { u: $('#u').value.trim(), p: $('#p').value });
      if (r.ok) return location.href = nextUrl();
      busy(b, false);
      if (r.status === 'pending') return location.href = 'pending.html';
      say(r.status === 'rejected' ? 'auth.err.rejected' : err(r));
    };
  }
  if (page === 'register') {
    $('#f').onsubmit = async e => {
      e.preventDefault(); const b = $('#go'); say('');
      if ($('#p').value !== $('#p2').value) return say('auth.err.match');
      busy(b, true);
      const r = await L.post('register', { username: $('#u').value.trim(), email: $('#e').value.trim(), password: $('#p').value });
      if (r.ok) return location.href = 'pending.html';
      busy(b, false); say(err(r));
    };
  }
  if (page === 'forgot') {
    $('#f').onsubmit = async e => {
      e.preventDefault(); const b = $('#go'); busy(b, true); say('');
      const r = await L.post('forgot', { email: $('#e').value.trim() });
      busy(b, false); say(r.ok ? 'auth.forgot.done' : err(r), !!r.ok);
    };
  }
  if (page === 'reset') {
    const tok = new URLSearchParams(location.search).get('t') || '';
    $('#f').onsubmit = async e => {
      e.preventDefault(); const b = $('#go'); say('');
      if ($('#p').value !== $('#p2').value) return say('auth.err.match');
      busy(b, true);
      const r = await L.post('reset', { t: tok, password: $('#p').value });
      if (r.ok) { say('auth.reset.done', true); setTimeout(() => location.href = 'login.html', 1500); return; }
      busy(b, false); say(err(r));
    };
  }
  if (page === 'approve') {
    const tok = new URLSearchParams(location.search).get('t') || '';
    const show = (s, already) => { $('#info').style.display = 'none'; say(s === 'approved' ? (already ? 'auth.app.already.approved' : 'auth.app.done.approved') : (already ? 'auth.app.already.rejected' : 'auth.app.done.rejected'), true); };
    fetch('/api/approval?t=' + encodeURIComponent(tok)).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) return say('auth.err.link');
      $('#iu').textContent = d.username; $('#ie').textContent = d.email; say('');
      if (d.status !== 'pending') return show(d.status, true);
      $('#info').style.display = '';
    }).catch(() => say('auth.err.server'));
    const act = action => async () => {
      $('#yes').disabled = $('#no').disabled = true;
      const r = await L.post('approval', { t: tok, action });
      if (r.ok) show(r.status, !!r.already); else { $('#yes').disabled = $('#no').disabled = false; say(err(r)); }
    };
    $('#yes').onclick = act('approve'); $('#no').onclick = act('reject');
  }
  if (page === 'setup') {
    fetch('/api/setup').then(r => r.json()).then(d => {
      if (d.open) $('#f').style.display = ''; else { $('#sp').style.display = 'none'; say('auth.setup.closed'); }
    }).catch(() => say('auth.err.server'));
    $('#f').onsubmit = async e => {
      e.preventDefault(); const b = $('#go'); busy(b, true); say('');
      const r = await L.post('setup', { key: $('#k').value, username: $('#u').value.trim(), email: $('#e').value.trim(), password: $('#p').value });
      if (r.ok) { say('auth.setup.done', true); setTimeout(() => location.href = 'login.html', 1200); return; }
      busy(b, false); say(err(r));
    };
  }
})();
