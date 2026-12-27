const TALK={};
{const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem('syz.'+k))??d}catch{return d}},put=(k,v)=>{try{localStorage.setItem('syz.'+k,JSON.stringify(v))}catch{}window.dispatchEvent(new CustomEvent('saved',{detail:k}))};
const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,parse=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||'');return m&&+m[1]>=1900?new Date(+m[1],m[2]-1,+m[3],12):null};
const fmt=(d,o={day:'numeric',month:'long',year:'numeric'})=>d.toLocaleDateString('en-US',o);
const go=id=>$(id).scrollIntoView();
const rnd=n=>{const u=new Uint32Array(1),m=Math.floor(2**32/n)*n;do crypto.getRandomValues(u);while(u[0]>=m);return u[0]%n};

// Moon: approximate longitudes of the Sun and Moon
const mod=x=>(x%360+360)%360,S=x=>Math.sin(x*Math.PI/180);
const sky=t=>{const d=t/864e5+2440587.5-2451545,M=357.529+.98560028*d,sun=280.459+.98564736*d+1.915*S(M)+.02*S(2*M),L=218.316+13.176396*d,A=134.963+13.064993*d,F=93.272+13.22935*d,D=297.85+12.190749*d;
const lon=L+6.289*S(A)+1.274*S(2*D-A)+.658*S(2*D)+.214*S(2*A)-.186*S(M)-.114*S(2*F);return{lon:mod(lon),e:mod(lon-sun)}};
const moonOf=d=>{const y=d.getFullYear(),m=d.getMonth(),n=d.getDate(),s=sky(+new Date(y,m,n)),x=sky(+new Date(y,m,n+1)),h=sky(+new Date(y,m,n,12)),q0=Math.floor(s.e/90),q1=Math.floor(x.e/90),hit=q0!=q1;
return{...h,hit,i:hit?q1*2:Math.floor(h.e/90)*2+1,lit:Math.round((1-Math.cos(h.e*Math.PI/180))*50),sign:SIGNS[(Math.floor(h.lon/30)+3)%12][0]}};
const now=new Date(),tm=moonOf(now);
$('scene').innerHTML=IMAGES.hero?`<img src="${IMAGES.hero}" alt="A woman by dark water under a huge moon">`:HERO;
$('tonight').textContent=`Tonight: ${PHASE[tm.i][0].toLowerCase()}, ${tm.lit}% lit, moon in ${tm.sign}.`;

// Journal
let J=get('journal',[]),jf='all',undo=null;
const KIND={all:'All',taro:'Tarot',rune:'Runes'};
const drawJ=()=>{$('jf').innerHTML=Object.entries(KIND).map(([k,v])=>`<button data-k="${k}" aria-pressed="${k==jf}">${v}</button>`).join('');
const L=J.filter(x=>jf=='all'||x.k==jf);$('copyJ').hidden=!J.length;
$('jList').innerHTML=L.length?L.map(x=>`<article class="entry"><time>${esc(fmt(new Date(x.t)))}</time><div><h3>${esc(x.h)}</h3>${x.q?`<p>Question: ${esc(x.q)}</p>`:''}<p>${esc(x.b)}</p><label for="n${+x.t}">Note</label><textarea id="n${+x.t}" data-n="${+x.t}" rows="2" placeholder="What resonated? What happened later?">${esc(x.n||'')}</textarea></div><button class="ghost" data-del="${+x.t}">Delete</button></article>`).join(''):`<p class="empty">${J.length?'No entries here.':'Your spreads and runes will appear here. Open the card of the day and save your first entry.'}</p>`};
const keep=e=>{J.unshift({t:Date.now(),...e});put('journal',J);jf='all';$('jmsg').textContent='';drawJ()};
$('jf').onclick=e=>{const k=e.target.dataset.k;if(k){jf=k;drawJ()}};
$('jList').oninput=e=>{const x=J.find(x=>x.t==e.target.dataset.n);if(x){x.n=e.target.value;put('journal',J)}};
$('jList').onclick=e=>{const t=e.target.dataset.del;if(!t)return;const i=J.findIndex(x=>x.t==t);undo=[i,J.splice(i,1)[0]];put('journal',J);drawJ();$('jmsg').innerHTML='Entry deleted. <button class="ghost" id="undo">Undo</button>';$('undo').onclick=()=>{J.splice(undo[0],0,undo[1]);put('journal',J);$('jmsg').textContent='Entry restored.';drawJ()}};
$('copyJ').onclick=async()=>{try{await navigator.clipboard.writeText(J.map(x=>[fmt(new Date(x.t)),x.h,x.q&&'Question: '+x.q,x.b,x.n&&'Note: '+x.n].filter(Boolean).join('\n')).join('\n\n'));$('jmsg').textContent='Journal copied.'}catch{$('jmsg').textContent='Your browser did not allow copying.'}};

// Tarot
let guide=get('guide','vera'),R=get('reading',null)||{s:'three',q:'',c:[]},order=[];
const today=key(now),sp=()=>SPREADS.find(x=>x[0]==R.s);
if(R.s=='day'&&R.d!=today)R={s:'three',q:'',c:[]};
const shuffle=()=>{order=[...Array(22).keys()];for(let i=21;i;i--){const j=rnd(i+1);[order[i],order[j]]=[order[j],order[i]]}};shuffle();
const saveR=()=>{put('reading',R);if(R.s=='day'&&R.c.length)put('day',{d:today,c:R.c,saved:R.saved})};
const drawT=()=>{const [id,name,pos]=sp(),left=pos.length-R.c.length,used=R.c.map(x=>x[0]);
$('spreads').innerHTML=SPREADS.map(s=>`<button data-s="${s[0]}" aria-pressed="${s[0]==id}">${s[1]}</button>`).join('');
$('deckHint').textContent=left?`Draw a card for: ${pos[R.c.length].toLowerCase()}. Cards left: ${left}.`:id=='day'?'One card a day, until midnight. Tomorrow the deck is shuffled again.':'Your spread is ready.';
$('deck').hidden=!left;$('deck').style.display=left?'':'none';$('auto').hidden=!left;$('reshuffle').hidden=id=='day';
$('deck').innerHTML=left?order.map((n,i)=>`<button data-i="${i}" aria-label="Card ${i+1} in the deck" ${used.includes(n)?'disabled':''}>${BACK}</button>`).join(''):'';
const g=GUIDES.find(x=>x.id==guide)||GUIDES[0],sum=R.c.reduce((s,x)=>s+x[0],0),last=R.c.at(-1);
$('reading').innerHTML=R.c.length?`<div class="cards ${pos.length==1?'one':''}" style="--n:${pos.length}">${R.c.map(([n,r],i)=>{const t=TARO[n];return `<article class="${r?'rev':''}">${face(n)}<p class="pos">${pos[i]}</p><h3>${t[0]}${r?', reversed':''}</h3><p class="key">${t[r?2:1]}</p><p>${t[r?4:3]}</p></article>`}).join('')}</div>${left?'':`<div class="voice">${person(g.id)}<div><h3>${g.n} on your spread</h3><p>${g.o[sum%2]}</p><p>${g.q}: “${TARO[last[0]][5]}”</p><div class="row"><button class="go" id="saveT" ${R.saved?'disabled':''}>${R.saved?'Saved to journal':'Save to journal'}</button><button class="ghost" data-talk="taro">Discuss with a guide</button><a class="ghost" href="#guides">Change guide</a></div></div></div>`}`:'';
if(R.c.length)TALK.taro=`Spread "${name}"${R.q?`, question: ${R.q}`:''}. `+R.c.map(([n,r],i)=>`${pos[i]}: ${TARO[n][0]}${r?' (reversed)':''}, ${TARO[n][r?2:1]}`).join('. ');
if($('saveT'))$('saveT').onclick=()=>{R.saved=true;saveR();keep({k:'taro',h:name,q:R.q,b:R.c.map(([n,r],i)=>`${pos[i]}: ${TARO[n][0]}${r?' (reversed)':''}, ${TARO[n][r?2:1]}`).join('. ')+'.'});drawT()}};
const setS=s=>{const d=get('day',null);R=s=='day'?{s,q:'',d:today,c:d?.d==today?d.c:[],saved:d?.d==today&&d.saved}:{s,q:$('q').value,c:[]};$('q').value=R.q;shuffle();saveR();drawT()};
const pull=i=>{if(R.c.length>=sp()[2].length)return;R.c.push([order[i],rnd(4)==0?1:0]);saveR();drawT()};
const pullAll=()=>{while(R.c.length<sp()[2].length)pull(order.findIndex(n=>!R.c.some(x=>x[0]==n)))};
$('spreads').onclick=e=>{const s=e.target.dataset.s;if(s)setS(s)};$('deck').onclick=e=>{const x=e.target.closest('button');if(x)pull(+x.dataset.i)};
$('auto').onclick=pullAll;$('reshuffle').onclick=()=>setS(R.s);$('q').value=R.q;$('q').oninput=()=>{R.q=$('q').value;saveR()};
$('dayBtn').onclick=()=>{setS('day');pullAll();$('reading').scrollIntoView({block:'center'})};

const drawG=()=>$('people').innerHTML=GUIDES.map(g=>`<button data-g="${g.id}" aria-pressed="${g.id==guide}">${person(g.id)}<b>${g.n}</b><span class="st">${g.s}</span><span>${g.d}</span><span class="st">${g.id==guide?'Reads your cards':'Choose'}</span></button>`).join('');
$('people').onclick=e=>{const x=e.target.closest('button');if(x){guide=x.dataset.g;put('guide',guide);window.dispatchEvent(new CustomEvent('guide',{detail:guide}));drawG();drawT();document.querySelector(`[data-g=${guide}]`).focus({preventScroll:true})}};

// Calendar
let sel=new Date(now),mon=new Date(now.getFullYear(),now.getMonth(),1);
const drawM=()=>{const m=moonOf(sel),p=PHASE[m.i];$('moonDay').innerHTML=`${moonSvg(m.e)}<h2>${p[0]}</h2><p class="lead">${fmt(sel,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p><dl><dt>Lit</dt><dd>${m.lit}%</dd><dt>Moon in</dt><dd>${m.sign}</dd><dt>Good for</dt><dd>${p[1]}</dd><dt>Avoid</dt><dd>${p[2]}</dd></dl><button class="ghost" data-talk="moon">Discuss with a guide</button>`;TALK.moon=`Moon on ${fmt(sel)}: ${p[0]}, ${m.lit}% lit, in ${m.sign}`;
$('mTitle').textContent=mon.toLocaleDateString('en-US',{month:'long'}).replace(/^./,c=>c.toUpperCase())+' '+mon.getFullYear();
const y=mon.getFullYear(),q=mon.getMonth(),n=new Date(y,q+1,0).getDate(),off=mon.getDay();
$('cal').innerHTML='Sun Mon Tue Wed Thu Fri Sat'.split(' ').map(x=>`<span>${x}</span>`).join('')+'<i></i>'.repeat(off)+Array.from({length:n},(_,i)=>{const d=new Date(y,q,i+1),o=moonOf(d);return `<button data-d="${key(d)}" class="${key(d)==today?'now ':''}${o.hit?'ph':''}" aria-pressed="${key(d)==key(sel)}" aria-label="${fmt(d)}, ${PHASE[o.i][0]}">${moonSvg(o.e)}<b>${i+1}</b></button>`}).join('')};
$('cal').onclick=e=>{const x=e.target.closest('button');if(x){sel=parse(x.dataset.d);drawM();document.querySelector(`[data-d="${x.dataset.d}"]`).focus({preventScroll:true})}};
const shift=n=>{mon=new Date(mon.getFullYear(),mon.getMonth()+n,1);drawM()};$('prevM').onclick=()=>shift(-1);$('nextM').onclick=()=>shift(1);$('todayM').onclick=()=>{sel=new Date(now);mon=new Date(now.getFullYear(),now.getMonth(),1);drawM()};

// Birth date
const digs=s=>[...String(s)].reduce((a,x)=>a+ +x,0),CUT=[20,19,21,20,21,21,23,23,23,23,22,22];
const birth=d=>{const m=d.getMonth(),day=d.getDate(),si=day>=CUT[m]?(m+1)%12:m,all=digs(key(d).replace(/-/g,''));let n=all;while(n>9&&n!=11&&n!=22)n=digs(n);let ar=all;while(ar>22)ar=digs(ar);
let y=digs(`${day}${m+1}${now.getFullYear()}`);while(y>9)y=digs(y);return{s:SIGNS[si],n,ar:ar%22,y,m:moonOf(d)}};
const drawP=()=>{const d=parse($('bd').value);if(!d||d>now){$('pOut').innerHTML=`<p class="empty">${d?'That date is still in the future. Check the year.':'Enter a date and your portrait will appear here.'}</p>`;return}const x=birth(d);
$('pOut').innerHTML=`<div class="facts">${face(x.ar)}<div><strong>${x.s[0]}, ${ELEM[x.s[1]].toLowerCase()}</strong><span>${x.s[2]}</span></div><div><strong>Life path ${x.n}</strong><span>${NUM[x.n]}</span></div><div><strong>${TARO[x.ar][0]}</strong><span>Birth card: ${TARO[x.ar][1]}. ${TARO[x.ar][3]}</span></div><div><strong>${PHASE[x.m.i][0]}</strong><span>The moon on the day you were born, in ${x.m.sign}. Your natural time to ${PHASE[x.m.i][1]}.</span></div><div><strong>Personal year ${x.y}</strong><span>In ${now.getFullYear()}: ${YEAR[x.y]}</span></div></div><button class="ghost" data-talk="bd">Discuss with a guide</button>`;TALK.bd=`Birth portrait: ${x.s[0]}, life path ${x.n}, birth card ${TARO[x.ar][0]}, birth moon ${PHASE[x.m.i][0]}, personal year ${x.y}`};
const EL=[[85,55,45,95],[55,88,92,50],[45,92,86,58],[95,50,58,84]];
const drawC=()=>{const A=parse($('d1').value),B=parse($('d2').value);if(!A||!B||A>now||B>now){$('cOut').innerHTML='<p class="empty">Enter both dates of birth to see the comparison.</p>';return}
const p=birth(A),q=birth(B),e=EL[p.s[1]][q.s[1]],r=v=>v>9?digs(v):v,df=Math.abs(r(p.n)-r(q.n)),n=[90,84,80,76,70,64,60,56,52][df],g=Math.abs(p.m.e-q.m.e),l=Math.round(95-Math.min(g,360-g)/180*45),T=Math.round((e+n+l)/3),hi=v=>v>=75;
const rows=[['Elements',e,`${p.s[0]} and ${q.s[0]}: ${ELEM[p.s[1]].toLowerCase()} and ${ELEM[q.s[1]].toLowerCase()}. ${hi(e)?"You catch each other's mood easily.":'You recharge in different ways, and it helps to talk about it.'}`],['Life rhythm',n,`Life paths ${p.n} and ${q.n}. ${hi(n)?'Your goals and pace are alike.':'Your pace differs, so agree on plans early.'}`],['Feelings',l,`${PHASE[p.m.i][0]} and ${PHASE[q.m.i][0].toLowerCase()}. ${hi(l)?'Emotions come in similar waves.':'When one needs closeness, the other may need quiet.'}`]];
$('cOut').innerHTML=`<p class="total">${T}%</p><p>${T>=80?'Harmony. Protect the ease and do not take it for granted.':T>=68?'A warm bond that honest talk makes stronger.':'A union of opposites. It lives on respect for your differences.'}</p><div class="bars">${rows.map(([h,v,t])=>`<div><b>${h}</b><i><u style="width:${v}%"></u></i><span>${v}%</span><p>${t}</p></div>`).join('')}</div><button class="ghost" data-talk="pair">Discuss with a guide</button>`;TALK.pair=`Compatibility of two people ${T}%. ${rows.map(r=>`${r[0]} ${r[1]}%: ${r[2]}`).join(' ')}`};
for(const i of ['bd','d1','d2']){$(i).max=today;$(i).value=get(i,'');$(i).oninput=()=>{put(i,$(i).value);if(i=='bd'&&parse($(i).value)&&!$('d1').value){$('d1').value=$(i).value;put('d1',$(i).value)}drawP();drawC()}}

// Runes
let rune=-1;const drawR=(own)=>{$('stones').innerHTML=RUNES.map((r,i)=>`<button data-r="${i}" aria-label="${r[1]}" aria-pressed="${i==rune}">${r[0]}</button>`).join('');if(rune<0)return;const r=RUNES[rune];
$('runeOut').innerHTML=`<h3>${r[1]}</h3><p class="key">${r[2]}</p><p>${r[3]}</p>${own?'<button class="ghost" id="saveRune">Save to journal</button>':''}<button class="ghost" data-talk="rune">Discuss with a guide</button>`;TALK.rune=`Rune ${r[1]}: ${r[2]}. ${r[3]}`;if(own)$('saveRune').onclick=e=>{keep({k:'rune',h:`Rune ${r[1]}`,q:'',b:`${r[2]}. ${r[3]}`});e.target.disabled=true;e.target.textContent='Saved to journal'}};
$('runeBtn').onclick=()=>{rune=rnd(24);drawR(true)};$('stones').onclick=e=>{const i=e.target.dataset.r;if(i){rune=+i;drawR(false);document.querySelector(`[data-r="${i}"]`).focus()}};
window.pickGuide=g=>{guide=g;put('guide',g);drawG();drawT()};
drawJ();drawT();drawG();drawM();drawP();drawC();drawR()}
