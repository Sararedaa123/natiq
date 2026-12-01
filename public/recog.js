import {Recorder,frameVec,staticVec,resample,classify,buildDB,motion,api,gate} from './sign.js';
const $=s=>document.querySelector(s),say=t=>$('#status').textContent=t;
let sdb=[],cdb=[],types={},hist=[],locked=null,gone=0,prev=null;
L.loadSigns(L.lang).then(all=>{const S=Object.fromEntries(Object.entries(all).filter(([k])=>L.signLang(k)===L.lang));types=Object.fromEntries(Object.entries(S).map(([n,s])=>[n,s.type]));
 sdb=buildDB(S,70,true);cdb=buildDB(S,40,false);say(sdb.length||cdb.length?L.t('st.ready'):L.t('st.nosigns'))}).catch(()=>say(L.t('st.noload')));
const fire=k=>{const n=L.signName(k);window.onSignRecognized&&window.onSignRecognized(n,types[k]==='letter'?'letter':'word');say('✅ '+n);const p=$('#pop');if(p){p.textContent=types[k]==='letter'?n.toUpperCase():n;p.classList.remove('show');void p.offsetWidth;p.classList.add('show')}};
// moving signs
const rec=new Recorder(frames=>{if(!cdb.length)return;let p=0;for(let i=1;i<frames.length;i++)p+=motion(frames[i-1],frames[i]);if(p<0.15)return;
 const r=classify(resample(frames),cdb,'dtw');if(new Set(cdb.map(c=>c.name)).size<2||r.conf>=0.12)fire(r.top[0][0]);else say(L.t('st.unsure'))},
 s=>{if(s==='ready')say(L.t('st.ready'));else if(cdb.length)say(s==='rec'?L.t('st.signing'):L.t('st.thinking'))});
// still signs (letters, numbers): recognized live, fires after ~5 steady frames, no waiting
window.onFrame=r=>{const now=performance.now(),g=r.gestures?.[0]?.[0],thumb=g&&g.score>.6&&/Thumb/.test(g.categoryName),has=!!r.landmarks?.length&&!thumb;
 const fv=frameVec(r),m=has&&prev?motion(prev,fv):0;prev=has?fv:null;rec.push(fv,has,now);
 if(!has){hist=[];gone=gone||now;if(now-gone>300)locked=null;return}gone=0;if(!sdb.length)return;
 if(m>0.03){hist=[];return}
 const q=classify(staticVec(r),sdb),lab=q.top[0][1]<=gate()&&(q.conf>=0.12||q.top.length<2)?q.top[0][0]:null;
 hist.push(lab);if(hist.length>6)hist.shift();
 if(lab!==locked&&hist.slice(-3).every(x=>x!==locked))locked=null;
 if(lab&&lab!==locked&&hist.length>=5&&hist.slice(-5).every(x=>x===lab)){locked=lab;fire(lab);rec.cancel(now)}
 else if(rec.state!=='rec'&&!locked)say(lab?'… '+L.signName(lab):L.t('st.ready'))};
