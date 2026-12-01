import {GestureRecognizer,FilesetResolver,DrawingUtils,WASM,MODEL} from './mp.js';
export const N=12;
export const api=(p,o)=>fetch('/api/'+p,o).then(r=>r.json());
// 88 numbers per frame: for each hand 21 points (x,y) relative to wrist and scaled by hand size, plus the wrist's position on screen (the hand's path)
export function frameVec(r){const v=new Array(112).fill(0);
 (r.landmarks||[]).forEach((l,i)=>{const side=r.handedness?.[i]?.[0]?.categoryName==='Left'?0:1,w=l[0];let s=0;
  l.forEach(p=>{s=Math.max(s,Math.hypot(p.x-w.x,p.y-w.y))});s=s||1;const o=side*44;
  l.forEach((p,k)=>{v[o+k*2]=(p.x-w.x)/s;v[o+k*2+1]=(p.y-w.y)/s});v[o+42]=w.x*2;v[o+43]=w.y*2;
  {const w3=r.worldLandmarks?.[i]||l,W=w3[0],h=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);let Z=0;w3.forEach(p=>{Z=Math.max(Z,h(p,W))});Z=Z||1;const e=88+side*12,T=[4,8,12,16,20];
   T.forEach((t,j)=>{v[e+j]=h(w3[t],W)/Z;if(j)v[e+4+j]=h(w3[t],w3[T[j-1]])/Z});const m=w3[9],L=h(m,W)||1;v[e+9]=(m.x-W.x)/L;v[e+10]=(m.y-W.y)/L;v[e+11]=(m.z-W.z)/L}});return v}
export function resample(f){const o=[];for(let i=0;i<N;i++)o.push(...f[Math.round(i*(f.length-1)/(N-1))]);return o}
export const round=v=>Array.from(v,x=>Math.round(x*100)/100);
const euc=(a,b)=>{let d=0;for(let i=0;i<a.length;i++){const e=a[i]-b[i];d+=e*e}return Math.sqrt(d)};
// moving signs: dynamic time warping, so signing a little faster or slower still matches (old 88-number clips still work)
function dtw(a,b){const sa=a.length/N,sb=b.length/N,d=Math.min(sa,sb),C=[];
 for(let i=0;i<N;i++){C.push([]);for(let j=0;j<N;j++){if(Math.abs(i-j)>3){C[i].push(1e9);continue}let s=0;for(let k=0;k<d;k++){const e=a[i*sa+k]-b[j*sb+k];s+=e*e}
  const m=i||j?Math.min(i&&j?C[i-1][j-1]:1e9,i?C[i-1][j]:1e9,j?C[i][j-1]:1e9):0;C[i].push(m+Math.sqrt(s))}}return C[N-1][N-1]/N}
export function classify(vec,db,mode){const f=mode==='dtw'?dtw:euc,all={};
 for(const c of db)(all[c.name]=all[c.name]||[]).push(f(vec,c.x));
 const r=Object.entries(all).map(([n,a])=>{a.sort((x,y)=>x-y);return[n,a.length>1?(a[0]+a[1])/2:a[0]]}).sort((a,b)=>a[1]-b[1]);
 return{top:r.slice(0,3),conf:r.length<2?1:Math.max(0,1-r[0][1]/r[1][1])}}
export const STATIC=['letter','number','still'];
export const gate=()=>parseFloat(localStorage.getItem('gate'))||2.5;
// samples are picked evenly across ALL recordings (so both hands are always included); still signs are also mirrored so one hand teaches the other
const even=(a,k)=>a.length<=k?a:Array.from({length:k},(_,i)=>a[Math.floor(i*a.length/k)]);
const flip=x=>{const o=new Float32Array(336);for(let h=0;h<2;h++)for(let i=0;i<168;i++){const v=x[(1-h)*168+i];o[h*168+i]=i<63&&i%3===0?-v:v}return o};
export const buildDB=(signs,k=25,stat=null)=>Object.entries(signs).filter(([n,s])=>stat===null||STATIC.includes(s.type)===stat).flatMap(([n,s])=>{const st=STATIC.includes(s.type);
 return even(s.clips.filter(x=>st?x.length===336:(x.length===N*88||x.length===N*112)),k).flatMap(x=>{const f=Float32Array.from(x);return st?[{name:n,x:f},{name:n,x:flip(f)}]:[{name:n,x:f}]})});
export function motion(a,b){let m=0;for(const o of[42,86])if((a[o]||a[o+1])&&(b[o]||b[o+1]))m=Math.max(m,Math.hypot(a[o]-b[o],a[o+1]-b[o+1])/2);return m}
// Still signs: 3D hand shape (coordinates + finger-to-finger distances, independent of rotation and distance) for both hands
const IDX=[0,2,4,5,6,8,9,10,12,13,14,16,17,18,20];
export function staticVec(r){const v=new Array(336).fill(0);
 (r.landmarks||[]).forEach((l,i)=>{const w3=r.worldLandmarks?.[i]||l,o=(r.handedness?.[i]?.[0]?.categoryName==='Left'?0:1)*168,w=w3[0];let s=0;
  w3.forEach(p=>{s=Math.max(s,Math.hypot(p.x-w.x,p.y-w.y,p.z-w.z))});s=s||1;
  w3.forEach((p,k)=>{v[o+k*3]=(p.x-w.x)/s;v[o+k*3+1]=(p.y-w.y)/s;v[o+k*3+2]=(p.z-w.z)/s});
  let q=63;for(let a=0;a<15;a++)for(let b=a+1;b<15;b++){const A=w3[IDX[a]],B=w3[IDX[b]];v[o+q++]=Math.hypot(A.x-B.x,A.y-B.y,A.z-B.z)/s}});return v}
// Moving signs: recording starts when the hand starts moving, ends when it rests/leaves for 0.4s, and re-arms after 0.3s (no need to take the hand out)
export class Recorder{constructor(cb,st){this.cb=cb;this.st=st;this.reset()}
 reset(){this.state='ready';this.f=[];this.t=[];this.pre=[];this.lastv=null;this.until=0}
 cancel(now){this.state='wait';this.until=now+300;this.f=[]}
 push(vec,has,now){const m=has&&this.lastv?motion(this.lastv,vec):0;this.lastv=has?vec:null;
  if(this.state==='wait'){if(now>this.until){this.state='ready';this.pre=[];this.st('ready')}return}
  if(this.state==='ready'){if(has){this.pre.push([vec,now]);if(this.pre.length>8)this.pre.shift()}else this.pre=[];
   if(m>0.012&&this.pre.length>=2){this.state='rec';this.f=this.pre.map(p=>p[0]);this.t=this.pre.map(p=>p[1]);this.st('rec')}return}
  if(has){this.f.push(vec);this.t.push(now)}
  const L=this.t.length-1,i=this.t.findIndex(x=>x>=now-400);let end=!has&&now-this.t[L]>400;
  if(has&&i>=0&&this.t[L]-this.t[i]>=350&&this.t[L]-this.t[0]>=500){const e=this.f[L];
   end=this.f.slice(i).every(g=>{let s=0;for(let k=0;k<88;k++)if(k%44<42)s+=Math.abs(g[k]-e[k]);return s/84<0.08&&Math.hypot(g[42]-e[42],g[43]-e[43])<0.1&&Math.hypot(g[86]-e[86],g[87]-e[87])<0.1})}
  if(end){const f=this.f;this.state='wait';this.until=now+300;this.st('think');if(f.length>=6)this.cb(f);else this.st('ready')}}}
export async function startTracker(video,canvas,onResult){
 const fs=await FilesetResolver.forVisionTasks(WASM);
 const mk=d=>GestureRecognizer.createFromOptions(fs,{baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2});
 let rec;try{rec=await mk('GPU')}catch(e){rec=await mk('CPU')}
 video.srcObject=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,frameRate:30}});await video.play();
 canvas.width=video.videoWidth;canvas.height=video.videoHeight;const x=canvas.getContext('2d'),du=new DrawingUtils(x);let last=-1;
 const loop=()=>{if(video.currentTime!==last){last=video.currentTime;const r=rec.recognizeForVideo(video,performance.now());x.clearRect(0,0,canvas.width,canvas.height);
  (r.landmarks||[]).forEach(l=>{du.drawConnectors(l,GestureRecognizer.HAND_CONNECTIONS,{color:'#3b6cf6',lineWidth:3});du.drawLandmarks(l,{color:'#fff',radius:2})});onResult(r)}
  video.requestVideoFrameCallback?video.requestVideoFrameCallback(loop):requestAnimationFrame(loop)};loop()}

// accuracy report: tests each sign on recordings it was NOT trained on (still signs: whole blocks of 10 held out)
export async function accuracy(signs){const out=[];
 for(const [stat,k,cap] of [[true,70,20],[false,40,8]]){const tr={},te=[],blk=stat?10:1;
  for(const [n,s] of Object.entries(signs)){if(STATIC.includes(s.type)!==stat)continue;
   const c=s.clips.filter(x=>stat?x.length===336:(x.length===N*88||x.length===N*112));if(c.length<4)continue;
   const t=c.filter((_,i)=>Math.floor(i/blk)%4===3),r=c.filter((_,i)=>Math.floor(i/blk)%4!==3);if(!t.length||!r.length)continue;
   tr[n]={type:s.type,clips:r};te.push(...even(t,cap).map(x=>[n,x]))}
  if(Object.keys(tr).length<2)continue;
  const db=buildDB(tr,k,stat),per={},conf={};
  for(let i=0;i<te.length;i++){const [n,x]=te[i],p=classify(Float32Array.from(x),db,stat?undefined:'dtw').top[0][0];(per[n]=per[n]||[0,0])[1]++;
   if(p===n)per[n][0]++;else conf[n+' → '+p]=(conf[n+' → '+p]||0)+1;if(i%20===0)await new Promise(r=>setTimeout(r))}
  out.push({stat,per,conf})}
 return out}
