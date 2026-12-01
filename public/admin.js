import {startTracker,Recorder,frameVec,staticVec,STATIC,resample,classify,buildDB,round,api,gate,accuracy} from './sign.js';
const $=s=>document.querySelector(s);let sdb=null,auth='',signs={},cur='',mode='rec',sl=L.lang;const sub=()=>Object.fromEntries(Object.entries(signs).filter(([k])=>L.signLang(k)===sl));
$('#sl').value=sl;$('#sl').onchange=e=>{sl=e.target.value;cur='';render()};
const H=()=>({'content-type':'application/json','x-natiq':'1'}),msg=t=>$('#msg').textContent=t;
let ME=null;
// every request goes through here: a lost login sends you back to the sign-in page
const call=async(p,o)=>{const r=await fetch('/api/'+p,o).catch(()=>null);if(!r)return{_s:0};if(r.status===401){location.href='login.html?next=admin.html';return{_s:401}}const j=await r.json().catch(()=>({}));j._s=r.status;return j};
const saveRaw=(n,imp)=>{const s=signs[n];return call('sign',{method:'PUT',headers:imp?{...H(),'x-import':'1'}:H(),body:JSON.stringify({name:n,type:s.type,clips:s.clips,category:s.category})})};
const saveMsg=r=>r.ok?L.t('adm.saved'):(r._s===413||r.error==='too_large')?L.t('adm.toolarge'):L.t('adm.savefail')+(r._s?' ('+r._s+')':'');
const save=async n=>{msg(L.t('adm.saving'));const r=await saveRaw(n);msg(saveMsg(r));return !!r.ok};
const srvLine=async()=>{const st=await call('status');if(st.signs!==undefined)$('#srv').textContent=L.t('adm.srv',{s:st.signs,c:st.clips})};
$('#out').onclick=async()=>{await call('logout',{method:'POST',headers:H()});location.href='login.html'};
async function boot(){
 const r=await fetch('/api/me').catch(()=>null);
 if(!r){$('#boot').textContent=L.t('adm.err.server');return}
 if(r.status===401){location.href='login.html?next=admin.html';return}
 const d=await r.json().catch(()=>({}));if(!d.user){$('#boot').textContent=L.t('adm.err.server');return}
 ME=d.user;$('#boot').style.display='none';$('#app').style.display='';$('#out').style.display='';$('#who').textContent=ME.username;
 init()}
// signs come in pages (Vercel limits one response to 4.5 MB)
async function loadAll(){const out={};let after='';for(;;){const d=await call('admin-signs?after='+encodeURIComponent(after));if(d._s!==200){msg(L.t('adm.loaderr',{c:d._s||'network'}));return out}Object.assign(out,d.signs||{});msg(L.t('adm.loading',{n:Object.keys(out).length}));if(!d.next||d.next<=after)break;after=d.next}msg('');return out}
document.querySelectorAll('[name=m]').forEach(r=>r.onchange=()=>{mode=r.value;$('#res').textContent=''});
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let editing='';const sel=new Set();let shownNames=[];
const updSel=()=>{const b=$('#expSel');b.disabled=!sel.size;b.textContent=L.t('adm.sel.exp',{n:sel.size})};
const downloadJSON=(obj,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)]));a.download=name;a.click()};
const warns=s=>{const st=STATIC.includes(s.type),w=[];if(s.clips.length<(st?80:30))w.push(L.t('adm.w.few',{n:s.clips.length,r:st?80:30}));if(st&&s.clips.length){const Lh=s.clips.some(x=>x.slice(0,168).some(Boolean)),Rh=s.clips.some(x=>x.slice(168).some(Boolean));if(Lh!==Rh)w.push(L.t('adm.w.hand',{h:L.t(Lh?'adm.left':'adm.right')}))}return w};
function cats(){return [...new Set(Object.entries(signs).filter(([n])=>L.signLang(n)===sl).map(([n,s])=>s.category).filter(Boolean))].sort()}
function fillFilters(){const fc=$('#fc'),v=fc.value,c=cats();fc.innerHTML='';
 [['',L.t('adm.f.allcats')],['__none',L.t('adm.f.nocat')],...c.map(x=>[x,x])].forEach(([val,t])=>{const o=document.createElement('option');o.value=val;o.textContent=t;fc.append(o)});
 fc.value=[...fc.options].some(o=>o.value===v)?v:'';
 const dl=$('#cats');dl.innerHTML='';c.forEach(x=>{const o=document.createElement('option');o.value=x;dl.append(o)})}
function editForm(d,n,s){const f=document.createElement('div');f.className='row';f.style.marginTop='8px';
 const mk=(tag,attrs)=>Object.assign(document.createElement(tag),attrs),nm=mk('input',{value:L.signName(n)}),lg=mk('select'),tp=mk('select'),ct=mk('input',{value:s.category||'',placeholder:L.t('adm.cat')});
 nm.style.width='160px';ct.style.width='150px';ct.setAttribute('list','cats');nm.placeholder=L.t('adm.e.name');
 [['ar','العربية'],['en','English']].forEach(([v,t])=>lg.append(mk('option',{value:v,textContent:t})));lg.value=L.signLang(n);
 ['word','still','letter','number','command'].forEach(v=>tp.append(mk('option',{value:v,textContent:L.t('adm.t.'+v)})));tp.value=s.type;
 const ok=mk('button',{textContent:L.t('adm.e.save'),className:'ok'}),no=mk('button',{textContent:L.t('adm.e.cancel'),className:'ghost'});
 no.onclick=()=>{editing='';render()};ok.onclick=()=>applyEdit(n,{name:nm.value,lang:lg.value,type:tp.value,cat:ct.value.trim()});
 f.append(nm,lg,tp,ct,ok,no);d.append(f)}
async function applyEdit(old,{name,lang,type,cat}){const s=signs[old];name=name.trim().toLowerCase();if(!name)return;
 if(STATIC.includes(type)!==STATIC.includes(s.type)){msg(L.t('adm.e.family'));return}
 const nk=L.signKey(name,lang);if(nk!==old&&signs[nk]){msg(L.t('adm.e.exists'));return}
 const r=await call('sign-edit',{method:'POST',headers:H(),body:JSON.stringify({name:old,newName:nk,type,category:cat||null})});
 if(!r.ok){msg(r.error==='exists'?L.t('adm.e.exists'):r.error==='family'?L.t('adm.e.family'):L.t('adm.savefail')+(r._s?' ('+r._s+')':''));return}
 const ns={...s,type};if(cat)ns.category=cat;else delete ns.category;
 if(nk!==old){signs[nk]=ns;delete signs[old];if(cur===old)cur=nk}else signs[old]=ns;
 editing='';msg(L.t('adm.saved'));render()}
function render(){sdb=null;fillFilters();const l=$('#list');l.innerHTML='';let tot=0,shown=0,all=0;shownNames=[];
 const q=L.norm($('#q').value.trim()),ft=$('#ft').value,fc=$('#fc').value,fw=$('#fw').checked;
 Object.entries(signs).filter(([n])=>L.signLang(n)===sl).forEach(([n,s])=>{tot+=s.clips.length;all++;const w=warns(s);
  if(q&&!L.norm(L.signName(n)).includes(q)&&!L.norm(s.category||'').includes(q))return;
  if(ft&&s.type!==ft)return;if(fc&&(fc==='__none'?s.category:s.category!==fc))return;if(fw&&!w.length)return;shown++;shownNames.push(n);
  const d=document.createElement('div');d.className='card';d.style.cssText='padding:10px;margin-bottom:8px'+(n===cur?';border-color:var(--pri)':'');
  d.innerHTML=`<div class="row"><b class="grow"><bdi>${esc(L.signName(n))}</bdi> <span class="mut">(${L.t('adm.t.'+s.type)}${s.category?' · <bdi>'+esc(s.category)+'</bdi>':''}) · ${L.t('adm.clips',{n:s.clips.length})}</span></b></div>`;
  const r=d.firstChild;const cb=document.createElement('input');cb.type='checkbox';cb.style.width='auto';cb.checked=sel.has(n);cb.setAttribute('aria-label',L.signName(n));cb.onchange=()=>{cb.checked?sel.add(n):sel.delete(n);updSel()};r.prepend(cb);
  const b=(t,f,c)=>{const x=document.createElement('button');x.textContent=t;x.className=c||'ghost';x.onclick=f;r.append(x)};
  b(n===cur?L.t('adm.selected'):L.t('adm.select'),()=>{cur=n;render()},n===cur?'ok':'ghost');
  b(L.t('adm.edit'),()=>{editing=n;render()});
  b(L.t('adm.undoclip'),async()=>{s.clips.pop();render();await save(n)});
  b(L.t('adm.delete'),async()=>{if(!confirm(L.t('adm.confirm',{n:L.signName(n)})))return;delete signs[n];if(cur===n)cur='';render();await call('sign?name='+encodeURIComponent(n),{method:'DELETE',headers:H()});msg(L.t('adm.deleted'))},'bad');
  if(editing===n)editForm(d,n,s);
  if(w.length)d.insertAdjacentHTML('beforeend','<div style="color:var(--bad);font-size:13px;margin-top:6px">⚠ '+w.join(' · ')+'</div>');l.append(d)});
 updSel();$('#tot').textContent='· '+L.t('adm.tot',{n:tot});$('#cnt').textContent=all?L.t('adm.f.count',{a:shown,b:all}):'';
 if(!l.children.length)l.innerHTML='<p class="mut">'+L.t(all?'adm.f.none':'adm.nosigns')+'</p>'}
['q','ft','fc','fw'].forEach(i=>{$('#'+i).addEventListener(i==='q'?'input':'change',render)});
$('#add').onclick=async()=>{if(!$('#nm').value.trim())return;const n=L.signKey($('#nm').value.trim().toLowerCase(),sl);if(!signs[n]){signs[n]={type:$('#tp').value,clips:[]};if($('#nc').value.trim())signs[n].category=$('#nc').value.trim()}cur=n;$('#nm').value='';render();await save(n)};
async function init(){signs=await loadAll();render();chkBackup();srvLine();
 const say=t=>$('#status').textContent=t,ST={ready:L.t('st.ready'),rec:L.t('adm.st.rec'),think:L.t('adm.st.think')};
 const rec=new Recorder(frames=>{const v=resample(frames);
  if(mode==='test'){const db=buildDB(sub(),40,false);if(!db.length){$('#res').textContent=L.t('adm.noclips');return}const r=classify(v,db,'dtw');
   $('#res').innerHTML=r.top.map(([n,d],i)=>`${i?'':'<b>'}${L.signName(n)}${i?'':'</b>'} <span class="mut">(${L.t('adm.dist')} ${d.toFixed(1)})</span>`).join('<br>')+`<br><span class="mut">${L.t('adm.conf')} ${Math.round(r.conf*100)}%</span>`;return}
  if(!cur){$('#res').textContent=L.t('adm.selfirst');return}
  signs[cur].clips.push(round(v));render();save(cur);$('#res').textContent=L.t('adm.clipsaved',{n:signs[cur].clips.length,s:L.signName(cur)})},s=>say(ST[s]));
 let burst=null,armed=true,lastCap=0,gone=0;const stat=()=>cur&&signs[cur]&&STATIC.includes(signs[cur].type);
 const endBurst=()=>{if(burst&&burst.length>=5){signs[cur].clips.push(...burst);render();save(cur);$('#res').textContent=L.t('adm.samplessaved',{n:burst.length,s:L.signName(cur)});say(L.t('adm.lower'))}burst=null;armed=false};
 const onFrame=r=>{const now=performance.now(),has=!!r.landmarks?.length;
  if(mode==='test'&&has){if(!sdb)sdb=buildDB(sub(),70,true);if(sdb.length){const q=classify(staticVec(r),sdb);$('#live').textContent=L.t('adm.live')+q.top.map(([n,d])=>L.signName(n)+' ('+d.toFixed(1)+')').join(' · ')+(q.top[0][1]<=gate()?L.t('adm.acc'):L.t('adm.far'))}}
  if(mode==='rec'&&stat()){if(!has){gone=gone||now;if(now-gone>400){if(burst)endBurst();armed=true;if(!burst)say(L.t('st.ready'))}return}gone=0;
   if(!burst&&armed)burst=[];if(burst&&now-lastCap>110){lastCap=now;burst.push(round(staticVec(r)));say(L.t('adm.burst',{n:burst.length}))}
   if(burst&&burst.length>=40)endBurst();return}
  rec.push(frameVec(r),has,now)};
 try{await startTracker($('#v'),$('#c'),onFrame);say(L.t('st.ready'))}catch(e){say(L.t('err.cam')+e.message)}}
$('#exp').onclick=()=>{localStorage.setItem('lastExport',Date.now());chkBackup();downloadJSON({signs},'natiq-samples.json');call('audit-note',{method:'POST',headers:H(),body:JSON.stringify({action:'export',n:Object.keys(signs).length})})};
$('#selAll').onclick=()=>{shownNames.forEach(n=>sel.add(n));render()};$('#selNone').onclick=()=>{sel.clear();render()};
$('#expSel').onclick=()=>{const o=Object.fromEntries([...sel].filter(n=>signs[n]).map(n=>[n,signs[n]]));downloadJSON({signs:o},'natiq-signs-'+Object.keys(o).length+'.json');call('audit-note',{method:'POST',headers:H(),body:JSON.stringify({action:'export',n:Object.keys(o).length})})};
$('#imp').onclick=()=>$('#file').click();
// reads one backup file: plain .json or compressed .json.gz (like the emailed weekly backups)
const readBackup=async f=>{const gz=/\.gz$/i.test(f.name);const text=gz?await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text():await f.text();return JSON.parse(text)};
$('#file').onchange=async e=>{
 const files=[...e.target.files];if(!files.length)return;
 try{
  const entries=[];for(const f of files){const d=await readBackup(f);entries.push(...Object.entries(d.signs||{}))}
  let ok=0,i=0;const failed=[],count={ar:0,en:0};
  for(const[n,s]of entries){i++;msg(L.t('adm.imp.prog',{i,n:entries.length}));
   if(!s||!Array.isArray(s.clips)||!s.type){failed.push(n+' (invalid)');continue}
   signs[n]=s;const r=await saveRaw(n,true);
   if(r.ok){ok++;count[L.signLang(n)]++}else{delete signs[n];failed.push(n+' ('+(r.error||r._s||'network')+')')}}
  e.target.value='';
  call('audit-note',{method:'POST',headers:H(),body:JSON.stringify({action:'import',n:ok})});
  signs=await loadAll();                       // show exactly what the SERVER now holds
  if(count.ar>count.en){sl='ar'}else if(count.en>0){sl='en'}$('#sl').value=sl;
  cur='';render();srvLine();
  const st=await call('status');
  msg(L.t('adm.imp.done',{ok,total:entries.length,srv:st.signs!==undefined?st.signs:'?'})+(failed.length?' '+L.t('adm.imp.failed',{n:failed.length,list:failed.slice(0,5).join(', ')}):''));
 }catch(x){msg(L.t('adm.impfail')+x.message)}};
// ---- version history and recycle bin
async function loadHist(){
 const box=$('#hist');box.textContent=L.t('adm.hist.loading');
 const d=await call('versions');if(d._s!==200){box.textContent=L.t('adm.loaderr',{c:d._s||'network'});return}
 box.innerHTML='';const v=d.versions||[];if(!v.length){box.textContent=L.t('adm.hist.none');return}
 v.forEach(x=>{const row=document.createElement('div');row.className='row';row.style.cssText='padding:8px 0;border-top:1px solid var(--line)';
  const t=document.createElement('div');t.className='grow';const nm=document.createElement('b');nm.textContent=L.signName(x.name);nm.dir='auto';
  const m=document.createElement('span');m.className='mut';m.textContent=' · '+L.t('adm.hist.r.'+x.reason)+' · '+L.t('adm.clips',{n:x.n})+' · '+(x.username||'')+' · '+new Date(x.at).toLocaleString(L.lang==='ar'?'ar-EG':undefined);
  t.append(nm,m);row.append(t);
  const b=document.createElement('button');b.className='ghost';b.textContent=L.t('adm.hist.restore');
  b.onclick=async()=>{b.disabled=true;const r=await call('restore',{method:'POST',headers:H(),body:JSON.stringify({id:x.id})});if(r.ok){signs=await loadAll();render();srvLine();msg(L.t('adm.hist.restored',{n:L.signName(x.name)}));loadHist()}else{b.disabled=false;msg(L.t('adm.savefail')+(r._s?' ('+r._s+')':''))}};
  row.append(b);box.append(row)})}
$('#histBtn').onclick=loadHist;

function chkBackup(){const le=+localStorage.getItem('lastExport')||0,days=(Date.now()-le)/864e5;
 $('#warn').innerHTML=Object.keys(signs).length&&(!le||days>7)?'<p style="color:var(--bad);margin:0 0 10px">⚠ '+(le?L.t('adm.bak.days',{n:Math.floor(days)}):L.t('adm.bak.none'))+L.t('adm.bak.use')+'</p>':''}
$('#gate').value=gate();$('#gv').textContent=gate();$('#gate').oninput=e=>{localStorage.setItem('gate',e.target.value);$('#gv').textContent=e.target.value};
$('#rep').onclick=async()=>{const o=$('#report');o.textContent=L.t('adm.rep.run');const R=await accuracy(sub());
 if(!R.length){o.textContent=L.t('adm.rep.few');return}
 // weakest signs first: why each one is weak, and what to do
 const weak=[];R.forEach(g=>Object.entries(g.per).forEach(([n,[a,b]])=>{const s=signs[n];if(!s)return;const acc=a/b,why=[];
  if(acc<.8)why.push(L.t('adm.weak.acc',{p:Math.round(acc*100)}));
  const cf=Object.entries(g.conf).filter(([k])=>k.startsWith(n+' → ')).sort((x,y)=>y[1]-x[1])[0];if(cf)why.push(L.t('adm.weak.conf',{o:L.signName(cf[0].split(' → ')[1])}));
  why.push(...warns(s));if(why.length&&(acc<.8||cf||warns(s).length))weak.push({n,acc,why,c:s.clips.length})}));
 weak.sort((x,y)=>x.acc-y.acc||x.c-y.c);
 const wk=weak.length?'<div class="card" style="padding:12px;background:var(--sun)"><b>'+L.t('adm.weak.h')+'</b>'+weak.slice(0,10).map(w=>'<div style="margin-top:6px"><b><bdi>'+esc(L.signName(w.n))+'</bdi></b> <span class="mut">'+w.why.map(esc).join(' · ')+'</span></div>').join('')+'</div>':'<p class="mut">'+L.t('adm.weak.none')+'</p>';
 o.innerHTML=wk+R.map(g=>{const rows=Object.entries(g.per).map(([n,[a,b]])=>[n,a/b,a,b]).sort((x,y)=>x[1]-y[1]),A=rows.reduce((s,r)=>s+r[2],0),B=rows.reduce((s,r)=>s+r[3],0);
  return `<h3 style="margin:12px 0 4px">${g.stat?L.t('adm.rep.still'):L.t('adm.rep.moving')}: ${Math.round(100*A/B)}% ${L.t('adm.rep.overall')} (${A}/${B})</h3>`+rows.map(r=>`<div>${r[1]<.8?'⚠ ':''}${L.signName(r[0])}: ${Math.round(r[1]*100)}% <span class="mut">(${r[2]}/${r[3]})</span></div>`).join('')+'<div class="mut" style="margin-top:6px">'+L.t('adm.rep.conf')+(Object.entries(g.conf).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([k,v])=>k.replace(/ar:/g,'')+' ('+v+')').join(', ')||L.t('adm.rep.none'))+'</div>'}).join('')+'<p class="mut">'+L.t('adm.rep.note')+'</p>'};

boot();
