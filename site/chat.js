{const $=i=>document.getElementById(i),get=(k,d)=>{try{return JSON.parse(localStorage.getItem('syz.'+k))??d}catch{return d}},put=(k,v)=>{try{localStorage.setItem('syz.'+k,JSON.stringify(v))}catch{}window.dispatchEvent(new CustomEvent('saved',{detail:k}))};
const HI={vera:'Hello, I am Vera. Tell me what is on your heart.',mark:'Mark here. Let us get to it: what needs deciding?',ada:'I am Ada. Which image will not let you go today?',ilya:'Hello, I am Elias. Sit down, there is no hurry. What are you thinking about?'},IDEAS=['Help me understand my spread','I cannot make a decision','I had a strange dream'];
const day=Pay.day;
const offer=(title,id='')=>`<div class="pic"><img src="${IMAGES.hero}" alt=""></div><div class="deal"><h2${id}>${title}</h2><ul><li>Up to 100 messages a day to Vera, Mark, Ada and Elias</li><li>Guides remember your last 24 messages</li><li>Works on your phone and your computer</li></ul>
${Pay.terms()}</div>`;
const fill=(id,title,x)=>{const k=`${st?.trial!==false}${!!st?.pk}`,e=$(id);if(e.dataset.k!=k){e.dataset.k=k;delete e.dataset.on;e.innerHTML=offer(title,x)}};
const claim=Pay.claim;
Pay.init({st:()=>st,live:()=>mode=='live',post:(u,b)=>post(u,b),back:'/?paid=1#plan',already:()=>{$('pay').close();draw()},
done:()=>{$('pay').close();err=null;draw();$('planMsg').textContent='Payment received. Thank you!';$('plan').scrollIntoView();if(!st.user)openProfile('paid')},
slow:()=>{$('pay').close();draw();$('planMsg').textContent='Your payment is being processed. Access opens here as soon as it clears: refresh the page in a minute. Do not pay again.';$('plan').scrollIntoView()}});
const drawPlan=()=>{$('offer').hidden=!!st?.paid;$('mine').hidden=!st?.paid;fill('offer','Full access to your guides');if(!st?.paid)return;const s=st.sub;
$('mine').innerHTML=`<h2>Your full access is active</h2><p>${s?.cancel?`Your subscription is cancelled. Access stays open until ${day(s.ends)}, with no more payments.`:s?`Next payment: $12.99 on ${day(s.ends)}.`:`Access is open until ${day(st.until)}.`}</p>${st.user||!(st.login?.google||st.login?.mail)?'':'<p>Save your access once to open your plan, journal and chats on any device.</p><p><button class="go" data-do="profile">Save my access</button></p>'}<p>Access code: <b>${st.code}</b>. It opens full access on up to three devices without a profile.</p>${s?`<div class="row">${s.cancel?'<button class="go" data-do="resume">Resume subscription</button>':'<button class="ghost" data-do="ask">Cancel subscription</button>'}${s.owner?'<button class="ghost" data-do="portal">Card and receipts</button>':''}</div><div class="row" id="sure" hidden><p>Cancel the subscription? You keep access until ${day(s.ends)}.</p><button class="go" data-do="cancel">Yes, cancel</button><button class="ghost" data-do="keep">Keep it</button></div>`:''}`};
const paywall=()=>{fill('payOffer','Keep talking to your guides',' id="payT"');if(!$('pay').open)$('pay').showModal();Pay.mount($('payOffer'))};
let g=GUIDES.some(x=>x.id==get('guide'))?get('guide'):'vera',C=get('chat',{}),busy=null,err=null,mode='wait',st=null,sample=null;
const draw=()=>{const L=C[g]?.m||[],o=GUIDES.find(x=>x.id==g);
$('faces').innerHTML=GUIDES.map(x=>`<button data-c="${x.id}" aria-pressed="${x.id==g}">${IMAGES[x.id]?`<img src="${IMAGES[x.id]}" alt="">`:''}<b>${x.n}</b></button>`).join('');
$('ctx').hidden=!C[g]?.ctx;$('ctx').textContent=C[g]?.ctx?'Discussing: '+C[g].ctx:'';
$('log').replaceChildren(...[{role:'assistant',content:HI[g]},...L,...busy==g?[{role:'assistant',content:o.n+' is thinking…'}]:[]].map(m=>{const p=document.createElement('p');p.className=m.role;p.textContent=m.content;return p}));
if(err?.g==g){const p=document.createElement('p');p.className='err';p.textContent=err.t+' ';if(err.limit){const a=document.createElement('button');a.className='link';a.textContent='Get full access';a.onclick=paywall;p.append(a)}$('log').append(p)}
$('log').scrollTop=1e6;$('ideas').innerHTML=L.length?'':IDEAS.map(x=>`<button type="button">${x}</button>`).join('');
$('send').disabled=!!busy||mode=='wait'||mode=='off';$('clearC').hidden=!L.length;
$('left').textContent=mode=='wait'?'Connecting…':mode=='off'?'The chat starts working once the site runs on its server.':mode=='preview'?'Preview: Claude answers for the guides here. On your server it will be DeepSeek.':`${st.paid?'Messages left today':'Free messages left'}: ${st.left} of ${st.max}`;
drawPlan();window.dispatchEvent(new CustomEvent('st',{detail:st}))};
const post=async(u,b)=>{const r=await fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),d=await r.json();if('left' in d)st=d;if(!r.ok)throw Object.assign(new Error(d.error),{say:d.error,limit:d.limit});return d};
const send=async t=>{t=t.trim();if(!t||busy||!['live','preview'].includes(mode))return;const who=g,c=C[who]??={m:[]};c.m.push({role:'user',content:t});$('msg').value='';put('draft','');busy=who;err=null;put('chat',C);draw();
try{let text;if(mode=='live')text=(await post('api/chat',{guide:who,ctx:c.ctx||'',messages:c.m.slice(-24)})).text;
else{const m=c.m.slice(-12);while(m[0].role!='user')m.shift();text=(await sample([{role:'user',content:promptFor(who,c.ctx||'')+"\n\nThe person's message: "+m[0].content},...m.slice(1)],{modelTier:'default',cache:false})).text}
c.m.push({role:'assistant',content:text});c.m=c.m.slice(-60)}
catch(e){c.m.pop();if(!$('msg').value&&who==g){$('msg').value=t;put('draft',t)}err={g:who,t:e.say||'No reply came. Check your connection and send it again.',limit:e.limit}}
busy=null;put('chat',C);draw();if(err?.limit&&g==who)paywall()};
$('cf').onsubmit=e=>{e.preventDefault();send($('msg').value)};$('msg').onkeydown=e=>{if(e.key=='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send($('msg').value)}};
$('msg').value=get('draft','');$('msg').oninput=()=>put('draft',$('msg').value);
$('ideas').onclick=e=>{if(e.target.matches('button')){if(e.target.textContent==IDEAS[0]&&TALK.taro)(C[g]??={m:[]}).ctx=TALK.taro;send(e.target.textContent)}};
$('faces').onclick=e=>{const b=e.target.closest('button');if(b){g=b.dataset.c;pickGuide(g);draw();document.querySelector(`[data-c=${g}]`).focus()}};addEventListener('guide',e=>{g=e.detail;draw()});
$('clearC').onclick=()=>{if(busy==g)return;delete C[g];err=null;put('chat',C);draw()};
document.addEventListener('click',e=>{const k=e.target.closest?.('[data-talk]')?.dataset.talk;if(!k)return;(C[g]??={m:[]}).ctx=TALK[k];put('chat',C);if(!$('msg').value)$('msg').value='Help me understand what this means for me.';draw();$('chat').scrollIntoView();$('msg').focus({preventScroll:true})});
$('payX').onclick=()=>$('pay').close();$('pay').onclick=e=>{if(e.target==$('pay'))$('pay').close()};
$('mine').onclick=async e=>{const k=e.target.dataset?.do;if(!k)return;if(k=='profile'){openProfile();return}if(k=='ask'||k=='keep'){$('sure').hidden=k=='keep';return}e.target.disabled=true;$('planMsg').textContent='One moment…';try{const d=await post('api/'+k,{});if(d.url)return location.href=d.url;$('planMsg').textContent=k=='cancel'?'Subscription cancelled. You will not be charged again.':'Subscription resumed.';draw()}catch(x){e.target.disabled=false;$('planMsg').textContent=x.say||'Something went wrong. Please try again.'}};
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
$('codeF').onsubmit=async e=>{e.preventDefault();if(mode!='live'){$('planMsg').textContent='Codes start working once the site runs on its server.';return}try{await post('api/code',{code:$('code').value});$('code').value='';err=null;$('planMsg').textContent='Access code activated.';draw()}catch(x){$('planMsg').textContent=x.say||'The code could not be checked. Please try again.'}};
draw();(async()=>{try{const r=await fetch('api/status'),d=await r.json();if(!d.ok)throw 0;st=d;mode='live'}catch{try{sample=await window.claude?.use?.('sample')}catch{}mode=sample?'preview':'off'}draw();
if(st?.pk)new IntersectionObserver((a,o)=>{if(a[0].isIntersecting){o.disconnect();Pay.mount($('offer'))}},{rootMargin:'600px'}).observe($('plan'));
const paid=new URLSearchParams(location.search).get('paid');if(paid&&mode=='live'){$('planMsg').textContent='Confirming your payment…';if(paid=='1'){history.replaceState(null,'','./#plan');$('plan').scrollIntoView();return claim()}try{await post('api/claim',{session:paid});history.replaceState(null,'','./#plan');$('planMsg').textContent='Payment received. Thank you!';draw();if(!st.user)openProfile('paid')}catch(x){$('planMsg').textContent=x.say||'We could not confirm the payment yet. Refresh this page in a minute.'}$('plan').scrollIntoView()}})()}
