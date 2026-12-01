// Phrases page: administrators edit the suggested sentences, the spelling word list and the employee quick replies.
(() => {
  const $ = s => document.querySelector(s), t = L.t;
  const H = () => ({ 'content-type': 'application/json', 'x-natiq': '1' });
  const call = async (p, o) => {
    const r = await fetch('/api/' + p, o).catch(() => null);
    if (!r) return { _s: 0 };
    if (r.status === 401) { location.href = 'login.html?next=phrases.html'; return { _s: 401 }; }
    const j = await r.json().catch(() => ({})); j._s = r.status; return j;
  };
  const say = (k, good, v) => { const m = $('#msg'); m.textContent = k ? t(k, v) : ''; m.className = 'mut ' + (good ? 'good' : 'bad'); };
  const lines = s => [...new Set(s.split(/\r?\n/).map(x => x.trim()).filter(Boolean))];
  const words = s => [...new Set(s.split(/\s+/).map(x => x.trim()).filter(Boolean))];
  const defaults = lang => lang === L.lang ? L.DEFAULTS : { starters: I18N[lang].starters, quick: I18N[lang].quick, words: I18N[lang].words };
  const count = () => { $('#cnt').textContent = t('phr.count', { a: lines($('#ps').value).length, b: lines($('#pq').value).length, c: words($('#pw').value).length }); };

  async function load() {
    const lang = $('#pl').value, d = await call('phrases?lang=' + lang), def = defaults(lang);
    const pick = k => (d && Array.isArray(d[k]) && d[k].length ? d[k] : def[k]);
    $('#ps').value = pick('starters').join('\n'); $('#pq').value = pick('quick').join('\n'); $('#pw').value = pick('words').join(' ');
    $('#ps').dir = $('#pq').dir = $('#pw').dir = lang === 'ar' ? 'rtl' : 'ltr';
    count(); say('');
  }
  ['#ps', '#pq', '#pw'].forEach(i => $(i).addEventListener('input', count));
  $('#pl').onchange = load;
  $('#save').onclick = async () => {
    const lang = $('#pl').value, b = $('#save'); b.disabled = true; say('');
    const r = await call('phrases', { method: 'PUT', headers: H(), body: JSON.stringify({ lang, starters: lines($('#ps').value), quick: lines($('#pq').value), words: words($('#pw').value) }) });
    b.disabled = false;
    if (r.ok) { try { localStorage.removeItem('natiq:phrases:' + lang); } catch (e) {} return say('phr.saved', true); }
    say('phr.err', false, { c: r._s || 'network' });
  };
  $('#reset').onclick = async () => {
    const lang = $('#pl').value; if (!confirm(t('phr.confirm'))) return;
    const r = await call('phrases?lang=' + lang, { method: 'DELETE', headers: H() });
    if (r.ok) { try { localStorage.removeItem('natiq:phrases:' + lang); } catch (e) {} await load(); say('phr.resetdone', true); } else say('phr.err', false, { c: r._s || 'network' });
  };
  $('#out').onclick = async () => { await call('logout', { method: 'POST', headers: H() }); location.href = 'login.html'; };
  (async () => {
    const r = await fetch('/api/me').catch(() => null);
    if (!r) { $('#boot').textContent = t('auth.err.server'); return; }
    if (r.status === 401) { location.href = 'login.html?next=phrases.html'; return; }
    const d = await r.json().catch(() => ({})); if (!d.user) { $('#boot').textContent = t('auth.err.server'); return; }
    $('#boot').style.display = 'none'; $('#main').style.display = ''; $('#out').style.display = ''; $('#who').textContent = d.user.username;
    $('#pl').value = L.lang; load();
  })();
})();
