import {GestureRecognizer,FilesetResolver,DrawingUtils,WASM,MODEL} from './mp.js';
const $=s=>document.querySelector(s),box=$('#chat');let toks=[],edited=false,spell='',tp='',fT=0;
const C=L.C,STARTERS=C.starters,FOLLOW=C.follow,WORDS=C.words,N=L.norm,tr=L.t;
A.onMsg=(m,q)=>{A.render(box);if(m.from==='employee'){if(!q){box.classList.add('flash');setTimeout(()=>box.classList.remove('flash'),800)}suggest()}};
A.join('customer');A.render(box);
function sentence(){if(!toks.length)return'';if(C.sentence)return C.sentence(toks);let s=toks.join(' ').replace(/\bi\b/g,'I').replace(/^me\b/i,'I');s=s[0].toUpperCase()+s.slice(1);return /[.?!]$/.test(s)?s:(/^(what|where|when|who|why|how|which|can|do|does|is|are)\b/i.test(s)?s+'?':s+'.')}
function draw(){spellUI();const t=$('#toks');t.innerHTML='';toks.forEach((w,i)=>{const c=document.createElement('span');c.className='chip tok';c.textContent=w;const x=document.createElement('b');x.textContent='✕';x.title=tr('cust.delword');x.onclick=()=>{toks.splice(i,1);edited=false;draw()};c.append(x);t.append(c)});
 if(!edited)$('#prev').value=sentence();suggest()}
const NEXT={};function buildNext(){for(const k in NEXT)delete NEXT[k];STARTERS.forEach(p=>{const w=p.replace(/[?.!,؟،]/g,'').split(' ');w.forEach((x,i)=>{if(w[i+1])(NEXT[N(x)]=NEXT[N(x)]||[]).push(L.lang==='ar'?w[i+1]:w[i+1].toLowerCase())})})}buildNext();
const STOP=L.lang==='ar'?['انا']:['i','me','my','the','a','an','to'];
function suggest(){const s=$('#sug');s.innerHTML='';const cur=N(toks.join(' ')),ws=cur?cur.split(' '):[],add=(txt,fn,gen)=>{const c=document.createElement('span');c.className='chip'+(gen?' gen':'');c.textContent=txt;c.onclick=fn;s.append(c)};
 if(tp)WORDS.filter(x=>N(x).startsWith(tp)&&x!==tp).slice(0,5).forEach(x=>add(x,()=>{const p=$('#typed').value.trim().split(/\s+/);p.pop();p.push(x);p.forEach(w=>toks.push(w));$('#typed').value='';tp='';edited=false;draw()}));
 let list=[],gen=[];const pick=p=>()=>{toks=p.split(' ');edited=false;$('#prev').value=p;draw()};
if(cur){gen=window.NatiqEngine?NatiqEngine.suggest(toks,L.lang):[];gen.forEach(g=>add(g,pick(g),true));[...new Set(NEXT[ws[ws.length-1]]||[])].slice(0,4).forEach(w=>add('+ '+w,()=>{toks.push(w);edited=false;draw()}));
  const kw=ws.filter(w=>!STOP.includes(w)),key=kw.length?kw:ws;
  list=STARTERS.filter(p=>{const q=N(p);return q!==cur&&(q.startsWith(cur)||key.every(w=>q.includes(w)))}).sort((a,b)=>N(b).startsWith(cur)-N(a).startsWith(cur));}
 else{const last=[...A.msgs].reverse().find(m=>m.from==='employee');if(last)FOLLOW.forEach(([r,a])=>{if(r.test(last.text))list.push(...a)});list.push(...STARTERS)}
 const seen=new Set(gen);[...new Set(list)].filter(p=>!seen.has(p)).slice(0,Math.max(3,6-gen.length)).forEach(p=>add(p,pick(p)))}
// phrases edited by the admins arrive after the page opens
window.addEventListener('natiq-phrases',()=>{buildNext();suggest();spellUI()});L.syncPhrases&&L.syncPhrases();
window.onSignRecognized=(w,t)=>{if(t==='letter'){spell+=w;edited=false;draw();clearTimeout(fT);fT=setTimeout(()=>{finish();edited=false;draw()},1800);return}finish();toks.push(w);edited=false;draw()};
function finish(){if(spell){toks.push(spell);spell=''}}
$('#fin').onclick=()=>{finish();edited=false;draw()};
$('#bk').onclick=()=>{spell=spell.slice(0,-1);draw()};
function spellUI(){$('#sp').textContent=spell.toUpperCase();$('#spw').style.display=spell?'':'none';const w=$('#wsug');w.innerHTML='';if(!spell)return;
 [...new Set(WORDS.filter(x=>N(x).startsWith(N(spell))))].filter(x=>x!==spell).slice(0,6).forEach(x=>{const c=document.createElement('span');c.className='chip';c.textContent=x;c.onclick=()=>{toks.push(x);spell='';edited=false;draw()};w.append(c)})}
$('#prev').oninput=()=>{edited=true};
$('#undo').onclick=()=>{if(spell)spell=spell.slice(0,-1);else toks.pop();edited=false;draw()};
$('#clear').onclick=()=>{toks=[];spell='';edited=false;$('#prev').value='';draw()};
$('#nope').onclick=()=>{toks.pop();edited=false;draw();$('#status').textContent=tr('cust.again')};
function confirm(){if(spell){finish();if(!edited)$('#prev').value=sentence()}const t=$('#prev').value.trim();if(!t)return;A.say('customer',t);toks=[];edited=false;$('#prev').value='';draw()}
$('#ok').onclick=confirm;
$('#typed').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.value.trim()){e.target.value.trim().split(/\s+/).forEach(w=>toks.push(w));e.target.value='';tp='';edited=false;draw()}});
$('#typed').addEventListener('input',e=>{tp=N(e.target.value.split(' ').pop());suggest()});
draw();
let rec,hold={g:'',t0:0,cool:0},last=-1;
async function start(){try{
 const fs=await FilesetResolver.forVisionTasks(WASM);
 const mk=d=>GestureRecognizer.createFromOptions(fs,{baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2});
 try{rec=await mk('GPU')}catch(e){rec=await mk('CPU')}
 const v=$('#v');v.srcObject=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,frameRate:30}});await v.play();
 const c=$('#c'),x=c.getContext('2d'),du=new DrawingUtils(x);c.width=v.videoWidth;c.height=v.videoHeight;$('#status').textContent=tr('st.ready');
 const loop=()=>{if(v.currentTime!==last){last=v.currentTime;const r=rec.recognizeForVideo(v,performance.now());x.clearRect(0,0,c.width,c.height);
  (r.landmarks||[]).forEach(l=>{du.drawConnectors(l,GestureRecognizer.HAND_CONNECTIONS,{color:'#3b6cf6',lineWidth:3});du.drawLandmarks(l,{color:'#fff',radius:2})});
  gesture(r.gestures&&r.gestures[0]&&r.gestures[0][0]);window.onFrame&&window.onFrame(r)}
  v.requestVideoFrameCallback?v.requestVideoFrameCallback(loop):requestAnimationFrame(loop)};loop()
}catch(e){$('#status').textContent=tr('err.cam')+e.message}}
function gesture(g){const n=performance.now(),name=g&&g.score>0.6?g.categoryName:'';const ring=$('#ring');
 if(!$('#gest').checked||n<hold.cool||!(name==='Thumb_Up'||name==='Thumb_Down')){hold.g='';ring.style.width='0';return}
 if(name!==hold.g){hold.g=name;hold.t0=n}const need=name==='Thumb_Up'?1500:1000,p=Math.min(1,(n-hold.t0)/need);ring.style.width=p*100+'%';
 ring.style.background=name==='Thumb_Up'?'var(--ok)':'var(--bad)';
 if(p>=1){hold.cool=n+1800;hold.g='';ring.style.width='0';name==='Thumb_Up'?confirm():$('#undo').click()}}
start();
