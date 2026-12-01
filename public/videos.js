// Import signs from recorded videos, so they do not have to be recorded again in front of the camera.
// Every video is played frame by frame through the SAME hand tracker (MediaPipe) and the SAME code as the live
// camera (frameVec / staticVec / resample / Recorder from sign.js), so the saved recordings are exactly the kind
// the recognizer already uses. New recordings are ADDED to a sign's existing recordings (nothing is replaced).
import {GestureRecognizer,FilesetResolver,DrawingUtils,WASM,MODEL} from './mp.js';
import {Recorder,frameVec,staticVec,resample,round,motion,STATIC} from './sign.js';

const $=s=>document.querySelector(s),T=(k,v)=>L.t(k,v);
const H=()=>({'content-type':'application/json','x-natiq':'1'});
const call=async(p,o)=>{const r=await fetch('/api/'+p,o).catch(()=>null);if(!r)return{_s:0};if(r.status===401){location.href='login.html?next=videos.html';return{_s:401}}const j=await r.json().catch(()=>({}));j._s=r.status;return j};
const msg=t=>$('#msg').textContent=t;
const log=t=>{const l=$('#log');l.textContent+=t+'\n';l.scrollTop=l.scrollHeight};

const FPS=30, MAX_SEC=20, STILL_GAP=110, STILL_PER_VIDEO=40, MAX_BODY=4_300_000;
const VIDEO_RE=/\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi)$/i;
const even=(a,k)=>a.length<=k?a:Array.from({length:k},(_,i)=>a[Math.floor(i*a.length/k)]);
let groups=[], results={}, stopping=false, tracker=null, TS=0;

// ---------- sign in check (same as the admin page)
(async()=>{
 const r=await fetch('/api/me').catch(()=>null);
 if(!r){$('#boot').textContent=T('adm.err.server');return}
 if(r.status===401){location.href='login.html?next=videos.html';return}
 const d=await r.json().catch(()=>({}));if(!d.user){$('#boot').textContent=T('adm.err.server');return}
 $('#who').textContent=d.user.username;$('#boot').style.display='none';$('#app').style.display='';$('#lg').value=L.lang;
})();

// ---------- which word is each video?
// The word in the file name ("hello_03.mp4", "hello (2).mp4"; numbers at the end are ignored).
// If a file has no word ("1.mp4") or only a generic one ("clip3.mp4", "video_2.mp4"), its folder is the word ("hello/1.mp4").
const GENERIC=/^(clip|video|vid|sample|take|rec|record|recording|movie|mov|img|file|untitled|sign)$/i;
const stemWord=name=>name.replace(/\.[^.]+$/,'').replace(/[\s_.\-]*\(?\d+\)?$/,'').replace(/[\s_.\-]+$/,'').trim();
function wordOf(f){
 const parts=(f.webkitRelativePath||f.name).split('/'),w=stemWord(parts[parts.length-1]),folder=parts.length>=2?parts[parts.length-2].trim():'';
 return (!w||GENERIC.test(w))&&folder?folder:(w||folder||parts[parts.length-1]);
}
function pick(files){
 const vids=[...files].filter(f=>VIDEO_RE.test(f.name)||/^video\//.test(f.type));
 const by={};for(const f of vids){const w=wordOf(f).toLowerCase();if(w)(by[w]=by[w]||[]).push(f)}
 groups=Object.entries(by).sort((a,b)=>a[0].localeCompare(b[0])).map(([name,files])=>({name,files,type:$('#tp').value}));
 results={};$('#dl').disabled=true;draw();
 $('#listCard').style.display='';
 $('#sum').textContent=T('vid.sum',{w:groups.length,v:vids.length})+(files.length>vids.length?' · '+T('vid.skipped',{n:files.length-vids.length}):'');
}

$('#pickDir').onclick=()=>$('#dir').click();$('#pickFiles').onclick=()=>$('#files').click();
$('#dir').onchange=e=>{pick(e.target.files);e.target.value=''};$('#files').onchange=e=>{pick(e.target.files);e.target.value=''};
$('#tp').onchange=()=>{groups.forEach(g=>g.type=$('#tp').value);draw()};

function draw(){
 const box=$('#words');box.innerHTML='';
 groups.forEach(g=>{
  const row=document.createElement('div');row.className='w';
  const nm=document.createElement('input');nm.value=g.name;nm.dir='auto';nm.oninput=()=>{g.name=nm.value.trim().toLowerCase()};
  const tp=document.createElement('select');['word','still','letter','number','command'].forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=T('adm.t.'+v);tp.append(o)});tp.value=g.type;tp.onchange=()=>{g.type=tp.value};
  const n=document.createElement('span');n.className='mut';n.textContent=T('vid.nvid',{n:g.files.length});
  const st=document.createElement('span');st.className='mut grow';g.el=st;if(g.status)st.textContent=g.status;
  row.append(nm,tp,n,st);box.append(row)});
}

// ---------- hand tracker (one for the whole run). VIDEO mode, like the live camera.
async function getTracker(){
 if(tracker)return tracker;
 const fs=await FilesetResolver.forVisionTasks(WASM);
 const mk=d=>GestureRecognizer.createFromOptions(fs,{baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2});
 try{tracker=await mk('GPU')}catch(e){tracker=await mk('CPU')}
 return tracker;
}

// Plays one video frame by frame (30 per second, like the camera) and returns the tracker result of every frame.
// The picture is fitted into a 640x480 frame (black bars, never cropped) so it has the same shape as the webcam.
async function trackVideo(file){
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
 const url=URL.createObjectURL(file);v.src=url;
 try{
  await new Promise((ok,bad)=>{v.onloadeddata=ok;v.onerror=()=>bad(new Error(T('vid.e.play')))});
  const dur=Math.min(v.duration||0,MAX_SEC);if(!(dur>0))throw new Error(T('vid.e.play'));
  const cv=$('#prev'),x=cv.getContext('2d'),du=new DrawingUtils(x),W=cv.width,Hh=cv.height;
  const sc=Math.min(W/v.videoWidth,Hh/v.videoHeight),dw=v.videoWidth*sc,dh=v.videoHeight*sc,dx=(W-dw)/2,dy=(Hh-dh)/2;
  const rec=await getTracker(),out=[];
  for(let i=0;i*1/FPS<dur;i++){
   if(stopping)break;
   await new Promise(ok=>{v.onseeked=ok;v.currentTime=i/FPS});
   x.fillStyle='#000';x.fillRect(0,0,W,Hh);x.save();if($('#mirror').checked){x.translate(W,0);x.scale(-1,1)}x.drawImage(v,dx,dy,dw,dh);x.restore();
   TS+=Math.round(1000/FPS);const r=rec.recognizeForVideo(cv,TS);
   (r.landmarks||[]).forEach(l=>{du.drawConnectors(l,GestureRecognizer.HAND_CONNECTIONS,{color:'#3b6cf6',lineWidth:3});du.drawLandmarks(l,{color:'#fff',radius:2})});
   out.push({r,t:i*1000/FPS});
  }
  return {frames:out,long:(v.duration||0)>MAX_SEC};
 }finally{URL.revokeObjectURL(url);v.removeAttribute('src');v.load()}
}

const pathLen=f=>{let p=0;for(let i=1;i<f.length;i++)p+=motion(f[i-1],f[i]);return p};

// Moving signs: cut the sign out exactly like the live camera does (Recorder: starts when the hand moves, ends when it rests).
// If a video has several movements (raising the hands, then the sign), the one with the most movement is the sign.
// If the Recorder finds nothing (hands never rest), all frames that show a hand are used.
function movingClips(frames,extra){
 const segs=[],R=new Recorder(f=>segs.push(f),()=>{});
 for(const {r,t} of frames)R.push(frameVec(r),!!r.landmarks?.length,t);
 const end=frames.length?frames[frames.length-1].t:0,empty=new Array(112).fill(0);
 for(let i=1;i<=30;i++)R.push(empty,false,end+i*1000/FPS);   // video ended: let the Recorder finish
 let best=segs.filter(f=>pathLen(f)>=0.15).sort((a,b)=>pathLen(b)-pathLen(a))[0],how='live';
 if(!best){const h=frames.filter(f=>f.r.landmarks?.length).map(f=>frameVec(f.r));let moves=0;for(let i=1;i<h.length;i++)if(motion(h[i-1],h[i])>0.012)moves++;if(h.length>=6&&moves>=3&&pathLen(h)>=0.15){best=h;how='whole'}}
 if(!best)return {clips:[],how:'none'};
 const clips=[round(resample(best))];
 if(extra&&best.length>=10){const k=Math.max(1,Math.round(best.length*0.1));clips.push(round(resample(best.slice(k))),round(resample(best.slice(0,-k))))}
 return {clips,how};
}
// Still signs (letters, numbers): like the admin "burst": one sample every 110 ms while a hand is shown and steady.
function stillClips(frames){
 const out=[];let prev=null,last=-1e9;
 for(const {r,t} of frames){
  if(!r.landmarks?.length){prev=null;continue}
  const fv=frameVec(r),m=prev?motion(prev,fv):1;prev=fv;
  if(m>0.03||t-last<STILL_GAP)continue;               // the live recognizer ignores moving frames too
  last=t;out.push(round(staticVec(r)));
 }
 return {clips:even(out,STILL_PER_VIDEO),how:'still'};
}

// ---------- the existing signs on the server (so new recordings are added, not replacing old ones)
async function loadAll(){const out={};let after='';for(;;){const d=await call('admin-signs?after='+encodeURIComponent(after));if(d._s!==200)throw new Error(T('adm.loaderr',{c:d._s||'network'}));Object.assign(out,d.signs||{});if(!d.next||d.next<=after)break;after=d.next}return out}

$('#stop').onclick=()=>{stopping=true;$('#stop').disabled=true};
$('#go').onclick=async()=>{
 if(!groups.length)return;
 const lang=$('#lg').value,cat=$('#cat').value.trim(),toSrv=$('#saveSrv').checked,extra=$('#extra').checked;
 const bad=groups.find(g=>!g.name||g.name.length>200||/[\u0000-\u001f]/.test(g.name));if(bad){msg(T('vid.e.name'));return}
 const keys=groups.map(g=>L.signKey(g.name,lang));if(new Set(keys).size<keys.length){msg(T('vid.e.dup'));return}
 stopping=false;$('#go').disabled=true;$('#stop').style.display='';$('#stop').disabled=false;$('#runCard').style.display='';$('#log').textContent='';results={};
 let existing={};
 try{
  if(toSrv){msg(T('vid.loading'));existing=await loadAll()}
  msg(T('vid.model'));await getTracker();
 }catch(e){msg('❌ '+e.message);$('#go').disabled=false;$('#stop').style.display='none';return}
 const total=groups.reduce((s,g)=>s+g.files.length,0);let done=0,saved=0,newClips=0;
 for(const g of groups){
  if(stopping)break;
  const key=L.signKey(g.name,lang),st=STATIC.includes(g.type),old=existing[key];
  if(old&&STATIC.includes(old.type)!==st){g.status='⚠ '+T('vid.e.family');g.el.textContent=g.status;log(g.name+': '+g.status);done+=g.files.length;continue}
  const clips=[];
  for(const f of g.files){
   if(stopping)break;
   done++;msg(T('vid.prog',{i:done,n:total,w:g.name}));g.el.textContent='⏳ '+T('vid.prog.w',{i:clips.length});
   try{
    const {frames,long}=await trackVideo(f);
    const seen=frames.filter(x=>x.r.landmarks?.length).length;
    const r=st?stillClips(frames):movingClips(frames,extra);
    clips.push(...r.clips);
    log(`${f.webkitRelativePath||f.name}: `+(r.clips.length?T('vid.l.ok',{n:r.clips.length})+(r.how==='whole'?' · '+T('vid.l.whole'):''):(seen?T('vid.l.nomove'):T('vid.l.nohand')))+(long?' · '+T('vid.l.long',{s:MAX_SEC}):''));
   }catch(e){log(`${f.webkitRelativePath||f.name}: ❌ ${e.message}`)}
  }
  if(!clips.length){g.status='⚠ '+T('vid.st.none');g.el.textContent=g.status;continue}
  results[key]={type:old?old.type:g.type,clips};if(cat)results[key].category=cat;
  newClips+=clips.length;$('#dl').disabled=false;
  if(toSrv){
   const merged={name:key,type:old?old.type:g.type,category:(old&&old.category)||cat||null,clips:[...(old?old.clips:[]),...clips]};
   if(JSON.stringify(merged).length>MAX_BODY){g.status='⚠ '+T('vid.e.big');g.el.textContent=g.status;log(g.name+': '+g.status);continue}
   // x-import: the old version of the sign is kept in the history (can be restored) and it does not count on the team board
   const r=await call('sign',{method:'PUT',headers:{...H(),'x-import':'1'},body:JSON.stringify(merged)});
   if(r.ok){saved++;existing[key]=merged;g.status='✅ '+T('vid.st.saved',{n:clips.length,t:merged.clips.length})}
   else g.status='❌ '+T('adm.savefail')+' ('+(r.error||r._s)+')';
  }else g.status='✅ '+T('vid.st.ready',{n:clips.length});
  g.el.textContent=g.status;
 }
 if(toSrv&&saved)call('audit-note',{method:'POST',headers:H(),body:JSON.stringify({action:'import',n:saved})});
 msg((stopping?T('vid.stopped')+' ':'')+T('vid.done',{c:newClips,w:Object.keys(results).length})+(toSrv?' '+T('vid.done.srv',{n:saved}):''));
 $('#go').disabled=false;$('#stop').style.display='none';
};

$('#dl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({signs:results})]));a.download='natiq-from-videos-'+Object.keys(results).length+'.json';a.click()};
