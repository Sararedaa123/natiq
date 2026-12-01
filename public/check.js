// Quick 5-second notice when the camera starts: lighting + hand-position guide, then it disappears
const $=s=>document.querySelector(s),cam=$('.cam'),v=$('#v');
const g=document.createElement('div');g.style.cssText='position:absolute;inset:10% 14%;border:2px dashed #fff8;border-radius:24px;z-index:1;pointer-events:none';
const b=document.createElement('div');b.className='dot';b.style.cssText+=';top:auto;bottom:14px;left:50%;right:auto;white-space:nowrap;transform:translateX(-50%)';cam.append(g,b);
const cv=document.createElement('canvas');cv.width=32;cv.height=24;const cx=cv.getContext('2d',{willReadFrequently:true});
let t0=0,edge=0,L=128,n=0;const prev=window.onFrame;
window.onFrame=r=>{prev&&prev(r);if(!t0){if(!v.videoWidth)return;t0=performance.now()}const e=performance.now()-t0;
 if(e>5000){g.remove();b.remove();window.onFrame=prev;return}
 if(n++%8===0){cx.drawImage(v,0,0,32,24);const d=cx.getImageData(0,0,32,24).data;let s=0;for(let i=0;i<d.length;i+=4)s+=d[i]*.3+d[i+1]*.59+d[i+2]*.11;L=s/(d.length/4)}
 if(r.landmarks?.some(l=>l.some(p=>p.x<.02||p.x>.98||p.y<.02||p.y>.98)))edge=e;
 b.textContent=(L<70?window.L.t('chk.dark'):L>220?window.L.t('chk.bright'):window.L.t('chk.light'))+(edge&&e-edge<800?window.L.t('chk.cut'):window.L.t('chk.keep'))};
