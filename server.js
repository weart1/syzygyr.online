// Syzygy: serves the site, hides the Runware key, counts limits and access. Node 22+, no dependencies.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const E=process.env,ROOT=path.join(__dirname,'site'),PORT=+E.PORT||3000;
const MODELS=(E.MODELS||'deepseek-v4-1-flash-1214,deepseek-v4-flash').split(',');
const FREE=+E.FREE_PER_DAY||5,PAID=+E.PAID_PER_DAY||100,IP_MAX=+E.IP_PER_DAY||20,ALL=+E.TOTAL_PER_DAY||3000,DEVICES=3;
const db=new DatabaseSync(E.DB_FILE||path.join(__dirname,'data.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS usage(day TEXT,k TEXT,n INT,PRIMARY KEY(day,k));CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,days INT,until INT);CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,code TEXT);CREATE TABLE IF NOT EXISTS payments(session TEXT PRIMARY KEY,pi TEXT,code TEXT,undone INT DEFAULT 0);CREATE TABLE IF NOT EXISTS conf(k TEXT PRIMARY KEY,v TEXT)`);
// node server.js code 30: issue a 30-day access code
if(process.argv[2]=='code'){const days=+process.argv[3]||30,c='SYZ-'+crypto.randomBytes(6).toString('hex').toUpperCase();db.prepare('INSERT INTO codes VALUES(?,?,NULL)').run(c,days);console.log(`${c} (${days} days, up to ${DEVICES} devices, starts at first activation)`);process.exit()}
db.prepare("INSERT OR IGNORE INTO conf VALUES('secret',?)").run(crypto.randomBytes(32).toString('hex'));
const SECRET=db.prepare("SELECT v FROM conf WHERE k='secret'").get().v,sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('hex').slice(0,32);
const {GUIDES,promptFor}=new Function(fs.readFileSync(path.join(ROOT,'data.js'),'utf8')+';return{GUIDES,promptFor}')();
// Stripe
const BASE=(E.PUBLIC_URL||'').replace(/\/$/,''),STRIPE=E.STRIPE_API||'https://api.stripe.com',CENTS=699,TERM=30;
const PAY=!!(E.STRIPE_SECRET_KEY&&E.STRIPE_WEBHOOK_SECRET&&BASE&&E.BUSINESS_NAME&&E.SUPPORT_EMAIL);
const stripe=async(p,form)=>{const r=await fetch(STRIPE+'/v1/'+p,{method:form?'POST':'GET',headers:{Authorization:'Bearer '+E.STRIPE_SECRET_KEY,...form&&{'Content-Type':'application/x-www-form-urlencoded'}},body:form&&new URLSearchParams(form),signal:AbortSignal.timeout(20000)}),d=await r.json();if(!r.ok)throw new Error(`Stripe ${r.status} ${d.error?.code||d.error?.type||''}`);return d};
const newCode=()=>'SYZ-'+crypto.randomBytes(6).toString('hex').toUpperCase();
// Opens access for a paid session. Safe to call many times for the same one.
const grant=o=>{const id=o.client_reference_id;if(o.payment_status!='paid'||o.metadata?.app!='syzygy'||o.amount_subtotal!=CENTS||o.currency!='usd'||!/^[0-9a-f]{32}$/.test(id||''))return false;
db.exec('BEGIN IMMEDIATE');try{if(!db.prepare('SELECT 1 FROM payments WHERE session=?').get(o.id)){
const cur=db.prepare('SELECT c.* FROM devices d JOIN codes c USING(code) WHERE d.id=?').get(id);let c=cur?.code;
if(cur&&cur.until>Date.now())db.prepare('UPDATE codes SET until=until+? WHERE code=?').run(TERM*864e5,c);
else{c=newCode();db.prepare('INSERT INTO codes VALUES(?,?,?)').run(c,TERM,Date.now()+TERM*864e5);db.prepare('INSERT INTO devices VALUES(?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code').run(id,c)}
db.prepare('INSERT INTO payments(session,pi,code) VALUES(?,?,?)').run(o.id,o.payment_intent||'',c)}db.exec('COMMIT');return true}catch(e){db.exec('ROLLBACK');throw e}};
const undo=pi=>{const p=pi&&db.prepare('SELECT * FROM payments WHERE pi=? AND undone=0').get(pi);if(!p)return;db.prepare('UPDATE payments SET undone=1 WHERE session=?').run(p.session);db.prepare('UPDATE codes SET until=until-? WHERE code=?').run(TERM*864e5,p.code)};
const day=()=>new Date().toISOString().slice(0,10),used=k=>db.prepare('SELECT n FROM usage WHERE day=? AND k=?').get(day(),k)?.n||0;
const add=(d,k,n)=>db.prepare('INSERT INTO usage VALUES(?,?,?) ON CONFLICT(day,k) DO UPDATE SET n=max(0,n+excluded.n)').run(d,k,n);
const who=(q,s)=>{const m=/(?:^|; )sid=([0-9a-f]{32})\.([0-9a-f]{32})(?:;|$)/.exec(q.headers.cookie||'');if(m&&sign(m[1])==m[2])return m[1];
const id=crypto.randomBytes(16).toString('hex');s.setHeader('Set-Cookie',`sid=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${E.PUBLIC_URL?.startsWith('https')?'; Secure':''}`);return id};
const ipKey=q=>'ip:'+sign((E.IP_HEADER&&String(q.headers[E.IP_HEADER.toLowerCase()]||''))||(E.TRUST_PROXY=='1'&&q.headers['x-forwarded-for']?.split(',').at(-1).trim())||q.socket.remoteAddress||'');
const plan=id=>{const c=db.prepare('SELECT c.code,c.until FROM devices d JOIN codes c USING(code) WHERE d.id=?').get(id),paid=!!c&&c.until>Date.now(),k=paid?'c:'+c.code:'u:'+id,max=paid?PAID:FREE;return{paid,k,max,code:paid?c.code:null,until:paid?c.until:null,left:Math.max(0,max-used(k))}};
const view=id=>{const p=plan(id);return{ok:true,paid:p.paid,until:p.until,left:p.left,max:p.max,free:FREE,full:PAID,code:p.code,pay:PAY,business:E.BUSINESS_NAME||null,email:E.SUPPORT_EMAIL||null}};
const json=(s,c,o)=>{s.writeHead(c,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});s.end(JSON.stringify(o))};
const raw=(q,max=40000)=>new Promise((ok,no)=>{let b='';q.setEncoding('utf8');q.on('data',c=>{b+=c;if(b.length>max){no(new Error('big'));q.destroy()}});q.on('end',()=>ok(b));q.on('error',no)}),body=async q=>JSON.parse(await raw(q));
async function ask(messages){let err;for(const model of MODELS)try{
const r=await fetch('https://api.runware.ai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+E.RUNWARE_API_KEY},body:JSON.stringify({model,messages,max_tokens:1200}),signal:AbortSignal.timeout(30000)});
const d=await r.json(),t=d.choices?.[0]?.message?.content?.trim();if(r.ok&&t)return t;throw new Error(`${r.status} ${d.error?.code||d.errors?.[0]?.code||'empty reply'}`)}catch(e){err=e;console.error('Runware',model,e.message)}throw err}
async function chat(q,s){const id=who(q,s),b=await body(q);
if(!GUIDES.some(g=>g.id==b.guide)||!Array.isArray(b.messages))return json(s,400,{error:'Invalid request.'});
const p=plan(id),ip=ipKey(q),ms=b.messages.slice(p.paid?-24:-8).map(m=>({role:m?.role=='assistant'?'assistant':'user',content:String(m?.content??'').slice(0,1500)})).filter(m=>m.content.trim());
while(ms[0]?.role=='assistant')ms.shift();if(ms.at(-1)?.role!='user')return json(s,400,{error:'Write a message.'});
if(!p.left)return json(s,402,{error:p.paid?'You have used all messages for today. The count resets at midnight UTC.':'You have used your free messages for today.',limit:!p.paid,...view(id)});
if(!p.paid&&used(ip)>=IP_MAX)return json(s,429,{error:'Your network has sent many free messages today. Try again tomorrow.'});
if(used('all')>=ALL)return json(s,503,{error:'The guides are resting. Come back tomorrow.'});
const d=day(),keys=[p.k,ip,'all'];keys.forEach(k=>add(d,k,1));
try{const text=await ask([{role:'system',content:promptFor(b.guide,String(b.ctx??'').slice(0,1200))},...ms]);json(s,200,{text,...view(id)})}
catch{keys.forEach(k=>add(d,k,-1));json(s,502,{error:'The guide did not answer. Try again, this message was not counted.'})}}
async function code(q,s){const id=who(q,s),ip=ipKey(q)+':code';if(used(ip)>=15)return json(s,429,{error:'Too many attempts. Try again tomorrow.'});
const c=String((await body(q)).code??'').trim().toUpperCase(),r=db.prepare('SELECT * FROM codes WHERE code=?').get(c);
if(!r||(r.until&&r.until<Date.now())){add(day(),ip,1);return json(s,400,{error:'Code not found or expired.'})}
if(db.prepare('SELECT count(*) n FROM devices WHERE code=? AND id<>?').get(c,id).n>=DEVICES)return json(s,400,{error:`This code is already used on ${DEVICES} devices.`});
if(!r.until)db.prepare('UPDATE codes SET until=? WHERE code=?').run(Date.now()+r.days*864e5,c);
db.prepare('INSERT INTO devices VALUES(?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code').run(id,c);json(s,200,view(id))}
async function checkout(q,s){const id=who(q,s),k=ipKey(q)+':pay';if(!PAY)return json(s,503,{error:'Payment is not open yet. Please check back later.'});if(used(k)>=20)return json(s,429,{error:'Too many attempts. Try again tomorrow.'});add(day(),k,1);
try{const o=await stripe('checkout/sessions',{mode:'payment',client_reference_id:id,'metadata[app]':'syzygy','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(CENTS),'line_items[0][price_data][product_data][name]':'Syzygy full access, 30 days','line_items[0][price_data][product_data][description]':'Up to 100 messages a day to AI guides. For reflection and entertainment. One-time payment, no renewal.',success_url:BASE+'/?paid={CHECKOUT_SESSION_ID}#plan',cancel_url:BASE+'/#plan'});json(s,200,{url:o.url})}
catch(e){console.error(e.message);json(s,502,{error:'Could not open the payment page. You were not charged. Please try again.'})}}
async function claim(q,s){const id=who(q,s),x=String((await body(q)).session??'');if(!PAY||!/^cs_\w{10,200}$/.test(x))return json(s,400,{error:'Invalid request.'});
let o;try{o=await stripe('checkout/sessions/'+x)}catch(e){console.error(e.message);return json(s,502,{error:'We could not confirm the payment yet. Refresh this page in a minute.'})}
if(o.client_reference_id!=id)return json(s,400,{error:'This payment was made in another browser. Open the site there, or write to '+E.SUPPORT_EMAIL+'.'});
if(!grant(o))return json(s,409,{error:'The payment is still processing. Access opens as soon as it clears.'});json(s,200,view(id))}
async function hook(q,s){const b=await raw(q,500000),h=String(q.headers['stripe-signature']||''),t=/(?:^|,)t=(\d+)/.exec(h)?.[1],want=crypto.createHmac('sha256',E.STRIPE_WEBHOOK_SECRET||'').update(t+'.'+b).digest();
if(!PAY||!t||Math.abs(Date.now()/1000-t)>300||![...h.matchAll(/(?:^|,)v1=([0-9a-f]{64})/g)].some(m=>crypto.timingSafeEqual(Buffer.from(m[1],'hex'),want)))return json(s,400,{error:'Bad signature.'});
const e=JSON.parse(b),o=e.data.object;try{if(e.type=='checkout.session.completed'||e.type=='checkout.session.async_payment_succeeded')grant(o);else if((e.type=='charge.refunded'&&o.refunded)||e.type=='charge.dispute.created')undo(o.payment_intent)}catch(x){console.error('Webhook',x.message);return json(s,500,{error:'Retry.'})}json(s,200,{received:true})}
setInterval(()=>db.prepare('DELETE FROM usage WHERE day<?').run(new Date(Date.now()-7*864e5).toISOString().slice(0,10)),36e5).unref();
const T={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg'};
const srv=http.createServer(async(q,s)=>{try{const u=new URL(q.url,'http://x').pathname;s.setHeader('X-Content-Type-Options','nosniff');
if(u.startsWith('/api/')){if(q.method=='POST'){if(u=='/api/stripe')return await hook(q,s);const o=q.headers.origin;if(o&&new URL(o).host!=q.headers.host)return json(s,403,{error:'Request from another site.'});
if(u=='/api/chat')return await chat(q,s);if(u=='/api/code')return await code(q,s);if(u=='/api/checkout')return await checkout(q,s);if(u=='/api/claim')return await claim(q,s)}else if(u=='/api/status')return json(s,200,view(who(q,s)));return json(s,404,{error:'No such address.'})}
const f=path.normalize(path.join(ROOT,decodeURIComponent(u=='/'?'/index.html':u)));if(!f.startsWith(ROOT+path.sep)||!T[path.extname(f)]||!fs.existsSync(f)){s.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return s.end('Page not found')}
s.writeHead(200,{'Content-Type':T[path.extname(f)],'Cache-Control':f.endsWith('.jpg')?'public, max-age=604800':'no-cache'});fs.createReadStream(f).pipe(s)}
catch(e){if(!s.headersSent&&!s.destroyed)json(s,400,{error:'Invalid request.'})}});
if(!E.RUNWARE_API_KEY)console.warn('RUNWARE_API_KEY is missing: the chat will not reply.');
if(!PAY)console.warn('Payments are off. Missing: '+['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','PUBLIC_URL','BUSINESS_NAME','SUPPORT_EMAIL'].filter(k=>!E[k]).join(', '));
srv.listen(PORT,E.HOST||'0.0.0.0',()=>console.log('Syzygy: http://localhost:'+PORT));
