const $ = s => document.querySelector(s);
let wins = {};

function pos() {
  const w = screen.availWidth, h = screen.availHeight;
  const l = screen.availLeft || 0, t = screen.availTop || 0, hw = w >> 1;
  return {
    customer: [l, t, hw, h],
    employee: [l + hw, t, w - hw, h]
  };
}

function openRole(r) {
  const [l, t, w, h] = pos()[r];
  const x = window.open(
    `${r}.html?code=${A.code}`,
    `sb-${r}-${A.code}`,
    `popup=yes,left=${l},top=${t},width=${w},height=${h}`
  );
  if (x) wins[r] = x;
  return x;
}

function activate(code, fresh) {
  A.code = code;
  A.join('main');
  sessionStorage.setItem('mainCode', code);
  $('#code').style.display = '';
  $('#ac').textContent = code;
  $('#active').style.display = '';
  $('#start').style.display = 'none';
  $('#joinCard').style.display = 'none';

  if (fresh) {
    const r = JSON.parse(localStorage.getItem('recent') || '[]').filter(c => c !== code);
    r.unshift(code);
    localStorage.setItem('recent', JSON.stringify(r.slice(0, 8)));
    const ok = ['customer', 'employee'].map(openRole).every(Boolean);
    if (!ok) alert(L.t('start.alert'));
  }
}

$('#create').onclick = () => activate(A.newCode(), true);

$('#join').onclick = () => {
  const c = $('#joinCode').value.trim().toUpperCase();
  if (c.length === 6) {
    A.code = c;
    activate(c, false);
  }
};

document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openRole(b.dataset.open));

$('#end').onclick = () => {
  A.ch.postMessage({ t: 'end' });
  Object.values(wins).forEach(w => {
    try { w.close(); } catch (e) {}
  });
  sessionStorage.removeItem('mainCode');
  location.reload();
};

const m = sessionStorage.getItem('mainCode');
if (m) activate(m, false);

JSON.parse(localStorage.getItem('recent') || '[]').forEach(c => {
  const s = document.createElement('span');
  s.className = 'chip';
  s.dir = 'ltr';
  s.textContent = c;
  s.onclick = () => { $('#joinCode').value = c; };
  $('#recent').append(s);
});

async function test(c, txt) {
  try {
    const s = await navigator.mediaDevices.getUserMedia(c);
    s.getTracks().forEach(t => t.stop());
    $('#chk').textContent = L.t('chk.ok', { x: txt });
  } catch (e) {
    $('#chk').textContent = L.t('chk.fail', { x: txt, e: e.name });
  }
}

$('#tcam').onclick = () => test({ video: true }, L.t('chk.n.cam'));
$('#tmic').onclick = () => test({ audio: true }, L.t('chk.n.mic'));

// Optional tile pictures: put assets/tiles/start.jpg, join.jpg, recent.jpg (jpg, jpeg, png or webp). No file = plain color.
document.querySelectorAll('.tile[data-img]').forEach(t => {
  const ext = ['jpg', 'jpeg', 'png', 'webp'], name = t.dataset.img;
  const tryExt = i => {
    if (i >= ext.length) return;
    const url = 'assets/tiles/' + name + '.' + ext[i], im = new Image();
    im.onload = () => { t.style.backgroundImage = 'url(' + url + ')'; t.classList.add('has-img'); };
    im.onerror = () => tryExt(i + 1);
    im.src = url;
  };
  tryExt(0);
});

// quiet warm-up: wakes the database in the background so the first real request is fast
try { fetch('/api/health').catch(() => {}); } catch (e) {}

// pre-demo check: one button that tests everything the demo needs
$('#tcheck').onclick = async () => {
  const box = $('#demo'), btn = $('#tcheck'); box.style.display = ''; box.innerHTML = ''; btn.disabled = true;
  const line = (state, txt) => { const p = document.createElement('div'); p.textContent = (state === 'ok' ? '✅ ' : state === 'warn' ? '⚠️ ' : '❌ ') + txt; box.append(p); };
  const lang = L.lang, name = L.t('lang.name'), sec = ms => ((Date.now() - ms) / 1000).toFixed(1);
  const media = async (c, okK, badK) => { try { const st = await navigator.mediaDevices.getUserMedia(c); st.getTracks().forEach(x => x.stop()); line('ok', L.t(okK)); } catch (e) { line('bad', L.t(badK, { e: e.name })); } };
  let h = null, t0 = Date.now();
  try { const r = await fetch('/api/health'); h = r.ok ? await r.json() : null; } catch (e) {}
  if (h) { line('ok', L.t('demo.server', { s: sec(t0) })); const n = (h.counts || {})[lang] || 0; line(n > 0 ? 'ok' : 'bad', L.t(n > 0 ? 'demo.signs' : 'demo.signs.none', { n, l: name })); }
  else line('bad', L.t('demo.server.bad'));
  try { const t1 = Date.now(), S = await L.loadSigns(lang), n = Object.keys(S).length; line(n ? 'ok' : 'warn', L.t('demo.loaded', { n, s: sec(t1), src: L.t('demo.src.' + (L.loadSigns.source || 'server')) })); } catch (e) { line('bad', L.t('demo.loaded.bad')); }
  await media({ video: true }, 'demo.cam', 'demo.cam.bad');
  await media({ audio: true }, 'demo.mic', 'demo.mic.bad');
  const sp = window.SpeechRecognition || window.webkitSpeechRecognition; line(sp ? 'ok' : 'bad', L.t(sp ? 'demo.speech' : 'demo.speech.bad'));
  try { const mp = await import('./mp.js'); line(mp.BUNDLED.library ? 'ok' : 'warn', L.t(mp.BUNDLED.library ? 'demo.mp.local' : 'demo.mp.cdn')); line(mp.BUNDLED.model ? 'ok' : 'warn', L.t(mp.BUNDLED.model ? 'demo.model.local' : 'demo.model.cdn')); }
  catch (e) { line('bad', L.t('demo.mp.bad')); }
  line('ok', L.t('demo.phr', { a: L.C.starters.length, b: L.C.quick.length, c: L.C.words.length }));
  const done = document.createElement('div'); done.className = 'mut'; done.textContent = L.t('demo.done'); box.append(done); btn.disabled = false;
};
