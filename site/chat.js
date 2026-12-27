{const $=i=>document.getElementById(i),get=(k,d)=>{try{return JSON.parse(localStorage.getItem('syz.'+k))??d}catch{return d}},put=(k,v)=>{try{localStorage.setItem('syz.'+k,JSON.stringify(v))}catch{}};
const HI={vera:'Hello, I am Vera. Tell me what is on your heart.',mark:'Mark here. Let us get to it: what needs deciding?',ada:'I am Ada. Which image will not let you go today?',ilya:'Hello, I am Elias. Sit down, there is no hurry. What are you thinking about?'},IDEAS=['Help me understand my spread','I cannot make a decision','I had a strange dream'];
let g=GUIDES.some(x=>x.id==get('guide'))?get('guide'):'vera',C=get('chat',{}),busy=null,err=null,mode='wait',st=null,sample=null;
const draw=()=>{const L=C[g]?.m||[],o=GUIDES.find(x=>x.id==g);
$('faces').innerHTML=GUIDES.map(x=>`<button data-c="${x.id}" aria-pressed="${x.id==g}">${IMAGES[x.id]?`<img src="${IMAGES[x.id]}" alt="">`:''}<b>${x.n}</b></button>`).join('');
$('ctx').hidden=!C[g]?.ctx;$('ctx').textContent=C[g]?.ctx?'Discussing: '+C[g].ctx:'';
$('log').replaceChildren(...[{role:'assistant',content:HI[g]},...L,...busy==g?[{role:'assistant',content:o.n+' is thinking…'}]:[]].map(m=>{const p=document.createElement('p');p.className=m.role;p.textContent=m.content;return p}));
if(err?.g==g){const p=document.createElement('p');p.className='err';p.textContent=err.t+' ';if(err.limit){const a=document.createElement('a');a.href='#plan';a.textContent='Get full access';p.append(a)}$('log').append(p)}
$('log').scrollTop=1e6;$('ideas').innerHTML=L.length?'':IDEAS.map(x=>`<button type="button">${x}</button>`).join('');
$('send').disabled=!!busy||mode=='wait'||mode=='off';$('clearC').hidden=!L.length;
$('left').textContent=mode=='wait'?'Connecting…':mode=='off'?'The chat starts working once the site runs on its server.':mode=='preview'?'Preview: Claude answers for the guides here. On your server it will be DeepSeek.':`Messages left today: ${st.left} of ${st.max}`;
$('buy').hidden=!!st?.paid;if(st?.paid)$('planMsg').textContent=`Full access is active until ${new Date(st.until).toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric'})}. Your access code for other devices: ${st.code}. Please save it.`};
const post=async(u,b)=>{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),d=await r.json();if('left' in d)st=d;if(!r.ok)throw Object.assign(new Error(d.error),{say:d.error,limit:d.limit});return d};
const send=async t=>{t=t.trim();if(!t||busy||!['live','preview'].includes(mode))return;const who=g,c=C[who]??={m:[]};c.m.push({role:'user',content:t});$('msg').value='';put('draft','');busy=who;err=null;put('chat',C);draw();
try{let text;if(mode=='live')text=(await post('api/chat',{guide:who,ctx:c.ctx||'',messages:c.m.slice(-24)})).text;
else{const m=c.m.slice(-12);while(m[0].role!='user')m.shift();text=(await sample([{role:'user',content:promptFor(who,c.ctx||'')+"\n\nThe person's message: "+m[0].content},...m.slice(1)],{modelTier:'default',cache:false})).text}
c.m.push({role:'assistant',content:text});c.m=c.m.slice(-60)}
catch(e){c.m.pop();if(!$('msg').value&&who==g){$('msg').value=t;put('draft',t)}err={g:who,t:e.say||'No reply came. Check your connection and send it again.',limit:e.limit}}
busy=null;put('chat',C);draw()};
$('cf').onsubmit=e=>{e.preventDefault();send($('msg').value)};$('msg').onkeydown=e=>{if(e.key=='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send($('msg').value)}};
$('msg').value=get('draft','');$('msg').oninput=()=>put('draft',$('msg').value);
$('ideas').onclick=e=>{if(e.target.matches('button')){if(e.target.textContent==IDEAS[0]&&TALK.taro)(C[g]??={m:[]}).ctx=TALK.taro;send(e.target.textContent)}};
$('faces').onclick=e=>{const b=e.target.closest('button');if(b){g=b.dataset.c;pickGuide(g);draw();document.querySelector(`[data-c=${g}]`).focus()}};addEventListener('guide',e=>{g=e.detail;draw()});
$('clearC').onclick=()=>{if(busy==g)return;delete C[g];err=null;put('chat',C);draw()};
document.addEventListener('click',e=>{const k=e.target.closest?.('[data-talk]')?.dataset.talk;if(!k)return;(C[g]??={m:[]}).ctx=TALK[k];put('chat',C);if(!$('msg').value)$('msg').value='Help me understand what this means for me.';draw();$('chat').scrollIntoView();$('msg').focus({preventScroll:true})});
$('buy').onclick=async()=>{if(mode!='live'){$('planMsg').textContent='Payment starts working once the site runs on its server.';return}$('buy').disabled=true;$('planMsg').textContent='Opening the payment page…';try{location.href=(await post('api/checkout',{})).url}catch(x){$('planMsg').textContent=x.say||'Could not open the payment page. Please try again.';$('buy').disabled=false}};
addEventListener('pageshow',e=>{if(e.persisted){$('buy').disabled=false;$('planMsg').textContent=''}});
$('codeF').onsubmit=async e=>{e.preventDefault();if(mode!='live'){$('planMsg').textContent='Codes start working once the site runs on its server.';return}try{await post('api/code',{code:$('code').value});$('code').value='';err=null;draw()}catch(x){$('planMsg').textContent=x.say||'The code could not be checked. Please try again.'}};
draw();(async()=>{try{const r=await fetch('api/status'),d=await r.json();if(!d.ok)throw 0;st=d;mode='live'}catch{try{sample=await window.claude?.use?.('sample')}catch{}mode=sample?'preview':'off'}draw();
const paid=new URLSearchParams(location.search).get('paid');if(paid&&mode=='live'){$('planMsg').textContent='Confirming your payment…';try{await post('api/claim',{session:paid});history.replaceState(null,'','./#plan');draw()}catch(x){$('planMsg').textContent=x.say||'We could not confirm the payment yet. Refresh this page in a minute.'}$('plan').scrollIntoView()}})()}
