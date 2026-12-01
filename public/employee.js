const $=s=>document.querySelector(s),box=$('#chat'),txt=$('#txt');
A.onMsg=(m,q)=>{A.render(box);if(m.from==='customer'&&!q)document.body.classList.add('flash'),setTimeout(()=>document.body.classList.remove('flash'),800)};
A.join('employee');A.render(box);
function renderQuick(){$('#quick').innerHTML='';L.C.quick.forEach(p=>{const c=document.createElement('span');c.className='chip';c.textContent=p;c.onclick=()=>{txt.value=(txt.value+' '+p).trim();txt.focus()};$('#quick').append(c)})}
renderQuick();window.addEventListener('natiq-phrases',renderQuick);L.syncPhrases&&L.syncPhrases();
function send(){const t=txt.value.trim();if(!t)return;A.say('employee',t);txt.value=''}
$('#send').onclick=send;$('#clr').onclick=()=>{txt.value=''};
txt.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}});
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;let rec,on=false,base='',errShown=false;
if(!SR){$('#mic').disabled=true;$('#st').textContent=L.t('emp.nospeech')}
else $('#mic').onclick=()=>{if(on){rec.stop();return}
 errShown=false;rec=new SR();rec.lang=L.lang==='ar'?'ar-EG':'en-US';rec.continuous=true;rec.interimResults=true;base=txt.value?txt.value.trim()+' ':'';
 rec.onresult=e=>{let f='',i='';for(let k=0;k<e.results.length;k++)(e.results[k].isFinal?f+=e.results[k][0].transcript:i+=e.results[k][0].transcript);txt.value=(base+f+i).trim()};
 rec.onstart=()=>{on=true;$('#mic').textContent=L.t('emp.stop');$('#st').textContent=L.t('emp.listening')};
 rec.onend=()=>{on=false;$('#mic').textContent=L.t('emp.speak');if(!errShown)$('#st').textContent=''};
 rec.onerror=e=>{if(e.error==='aborted')return;errShown=true;const k={'network':'emp.err.network','not-allowed':'emp.err.notallowed','service-not-allowed':'emp.err.notallowed','no-speech':'emp.err.nospeech','audio-capture':'emp.err.capture'}[e.error];$('#st').textContent=k?L.t(k):L.t('emp.micerr')+e.error};rec.start()};
