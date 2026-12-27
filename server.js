// Syzygy: serves the site, hides the Runware key, counts limits and access. Node 22+, no dependencies.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite');
const E=process.env,ROOT=path.join(__dirname,'site'),PORT=+E.PORT||3000;
const MODELS=(E.MODELS||'deepseek-v4-1-flash-1214,deepseek-v4-flash').split(',');
const FREE=+E.FREE_PER_DAY||5,PAID=+E.PAID_PER_DAY||100,IP_MAX=+E.IP_PER_DAY||20,ALL=+E.TOTAL_PER_DAY||3000,DEVICES=3;
const db=new DatabaseSync(E.DB_FILE||path.join(__dirname,'data.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=3000;CREATE TABLE IF NOT EXISTS usage(day TEXT,k TEXT,n INT,PRIMARY KEY(day,k));CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY,days INT,until INT);CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,code TEXT);CREATE TABLE IF NOT EXISTS mails(sub TEXT PRIMARY KEY);CREATE TABLE IF NOT EXISTS pending(sub TEXT PRIMARY KEY,owner TEXT,at INT);CREATE TABLE IF NOT EXISTS subs(sub TEXT PRIMARY KEY,customer TEXT,owner TEXT,code TEXT,status TEXT,ends INT,cancel INT);CREATE TABLE IF NOT EXISTS payments(session TEXT PRIMARY KEY,pi TEXT,code TEXT,undone INT DEFAULT 0);CREATE TABLE IF NOT EXISTS conf(k TEXT PRIMARY KEY,v TEXT)`);
// node server.js code 30: issue a 30-day access code
if(process.argv[2]=='code'){const days=+process.argv[3]||30,c='SYZ-'+crypto.randomBytes(6).toString('hex').toUpperCase();db.prepare('INSERT INTO codes VALUES(?,?,NULL)').run(c,days);console.log(`${c} (${days} days, up to ${DEVICES} devices, starts at first activation)`);process.exit()}
db.prepare("INSERT OR IGNORE INTO conf VALUES('secret',?)").run(crypto.randomBytes(32).toString('hex'));
const SECRET=db.prepare("SELECT v FROM conf WHERE k='secret'").get().v,sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('hex').slice(0,32);
const {GUIDES,promptFor}=new Function(fs.readFileSync(path.join(ROOT,'data.js'),'utf8')+';return{GUIDES,promptFor}')();
// Stripe: $3.99 for a 3-day trial, then $12.99 a month
const BASE=(E.PUBLIC_URL||'').replace(/\/$/,''),STRIPE=E.STRIPE_API||'https://api.stripe.com',TRIAL_CENTS=399,TRIAL_DAYS=3,MONTH_CENTS=1299,TERM=30,DAY=864e5;
const PAY=!!(E.STRIPE_SECRET_KEY&&E.STRIPE_WEBHOOK_SECRET&&BASE&&E.BUSINESS_NAME&&E.SUPPORT_EMAIL);
const EVENTS=['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed','charge.refunded','charge.dispute.created'];
const stripe=async(p,form,method)=>{const r=await fetch(STRIPE+'/v1/'+p,{method:method||(form?'POST':'GET'),headers:{Authorization:'Bearer '+E.STRIPE_SECRET_KEY,'Stripe-Version':'2025-08-27.basil',...form&&{'Content-Type':'application/x-www-form-urlencoded'}},body:form&&new URLSearchParams(form),signal:AbortSignal.timeout(20000)}),d=await r.json();if(!r.ok)throw new Error(`Stripe ${r.status} ${d.error?.code||d.error?.type||''} ${d.error?.param||''}`);return d};
const kind=k=>/_(test|live)_/.exec(k||'')?.[1],PK=PAY&&/^pk_(test|live)_\w+$/.test(E.STRIPE_PUBLISHABLE_KEY||'')&&kind(E.STRIPE_PUBLISHABLE_KEY)==kind(E.STRIPE_SECRET_KEY)?E.STRIPE_PUBLISHABLE_KEY:null;
if(PAY&&!PK)console.warn('No matching STRIPE_PUBLISHABLE_KEY: Apple Pay and Google Pay are off, the Stripe page is used.');
// The owner's prices in Stripe. A price is used only if its amount matches the one shown on the site.
const PRICE_IDS=(E.STRIPE_PRICES||'price_1UrKUUAX6SoZQnghhPQUEsAo,price_1UrKV2AX6SoZQngh66WsYzc4').split(',').map(x=>x.trim()).filter(Boolean);
let pricesP=null;
const prices=()=>pricesP??=(async()=>{const L=[];for(const id of PRICE_IDS)try{L.push(await stripe('prices/'+id))}catch(e){if(!/resource_missing/.test(e.message))throw e}
const ok=L.filter(p=>p.active&&p.currency=='usd'),full=ok.find(p=>p.unit_amount==MONTH_CENTS&&p.recurring?.interval=='month'&&p.recurring.interval_count==1),trial=ok.find(p=>p.unit_amount==TRIAL_CENTS&&p.type=='one_time');
let product=(full||trial||ok[0])?.product;if(!product){const K='product:'+sign(E.STRIPE_SECRET_KEY);product=db.prepare('SELECT v FROM conf WHERE k=?').get(K)?.v;if(!product){product=(await stripe('products',{name:'Syzygy full access'})).id;db.prepare('INSERT OR REPLACE INTO conf VALUES(?,?)').run(K,product)}}
console.log('Stripe prices: monthly',full?.id||'created on the fly','| trial',trial?.id||'created on the fly');for(const p of L)if(p!=full&&p!=trial)console.warn(`Price ${p.id} is not used: ${p.unit_amount} ${p.currency} ${p.recurring?'every '+p.recurring.interval_count+' '+p.recurring.interval:'one time'}${p.active?'':' (inactive)'}`);
return{full:full?.id,trial:trial?.id,product}})().catch(e=>{pricesP=null;throw e});
const priced=(at,P,full)=>{const id=full?P.full:P.trial;return id?{[at+'[price]']:id}:{[at+'[price_data][currency]']:'usd',[at+'[price_data][product]']:P.product,[at+'[price_data][unit_amount]']:String(full?MONTH_CENTS:TRIAL_CENTS),...full&&{[at+'[price_data][recurring][interval]']:'month'}}};
const domainState=()=>wallets;
const newCode=()=>'SYZ-'+crypto.randomBytes(6).toString('hex').toUpperCase();
const period=(s,k)=>1000*(s['current_period_'+k]??s.items?.data?.[0]?.['current_period_'+k]??0);
// Copies the state of a Stripe subscription into our access table
const sync=s=>{const r=db.prepare('SELECT * FROM subs WHERE sub=?').get(s.id);if(!r)return;const cancel=!!(s.cancel_at_period_end||s.cancel_at),live=s.status=='trialing'||s.status=='active';
// One spare day while a renewal is being charged. A failed renewal does not extend access.
const until=live?period(s,'end')+(cancel?0:DAY):s.status=='past_due'?period(s,'start')+DAY:Math.min(Date.now(),db.prepare('SELECT until FROM codes WHERE code=?').get(r.code)?.until||0);
db.prepare('UPDATE subs SET status=?,ends=?,cancel=? WHERE sub=?').run(s.status,period(s,'end'),+cancel,s.id);db.prepare('UPDATE codes SET until=? WHERE code=?').run(until,r.code)};
// Opens access for a paid checkout. Safe to call many times for the same one.
const grant=async o=>{const id=o.client_reference_id;if(o.mode!='subscription'||o.payment_status!='paid'||o.metadata?.app!='syzygy'||!o.subscription||!/^[0-9a-f]{32}$/.test(id||''))return false;
return open(id,await stripe('subscriptions/'+o.subscription))};
const open=(id,sub)=>{db.exec('BEGIN IMMEDIATE');try{if(!db.prepare('SELECT 1 FROM subs WHERE sub=?').get(sub.id)){const c=newCode();
db.prepare('INSERT INTO codes VALUES(?,?,?)').run(c,TERM,1);db.prepare('INSERT INTO devices VALUES(?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code').run(id,c);db.prepare('INSERT INTO subs VALUES(?,?,?,?,?,?,0)').run(sub.id,String(sub.customer),id,c,sub.status,0)}sync(sub);db.prepare('DELETE FROM pending WHERE sub=?').run(sub.id);db.exec('COMMIT');return true}catch(e){db.exec('ROLLBACK');throw e}};
// A subscription started on our page opens access only once its first invoice is paid
const settle=async p=>{const sub=await stripe('subscriptions/'+p.sub+'?expand[]=latest_invoice');return sub.latest_invoice?.status=='paid'?open(p.owner,sub):false};
const pendingOf=id=>db.prepare('SELECT * FROM pending WHERE owner=? ORDER BY at DESC').get(id);
// Drops an unpaid attempt, so an old form can no longer be charged
const drop=async p=>{const get=()=>stripe('subscriptions/'+p.sub+'?expand[]=latest_invoice');let sub=await get();if(sub.latest_invoice?.status=='open'){try{await stripe(`invoices/${sub.latest_invoice.id}/void`,{})}catch(e){console.error(e.message)}sub=await get()}
if(sub.latest_invoice?.status=='paid')return open(p.owner,sub);if(sub.latest_invoice?.status=='open')throw new Error('An earlier payment is still in progress');
if(!/^(canceled|incomplete_expired)$/.test(sub.status))await stripe('subscriptions/'+p.sub,null,'DELETE');db.prepare('DELETE FROM pending WHERE sub=?').run(p.sub);return false};
const subOf=id=>db.prepare("SELECT s.* FROM devices d JOIN subs s USING(code) WHERE d.id=? AND s.status IN('trialing','active','past_due')").get(id);
const undo=pi=>{const p=pi&&db.prepare('SELECT * FROM payments WHERE pi=? AND undone=0').get(pi);if(!p)return;db.prepare('UPDATE payments SET undone=1 WHERE session=?').run(p.session);db.prepare('UPDATE codes SET until=until-? WHERE code=?').run(TERM*864e5,p.code)};
const day=()=>new Date().toISOString().slice(0,10),used=k=>db.prepare('SELECT n FROM usage WHERE day=? AND k=?').get(day(),k)?.n||0;
const add=(d,k,n)=>db.prepare('INSERT INTO usage VALUES(?,?,?) ON CONFLICT(day,k) DO UPDATE SET n=max(0,n+excluded.n)').run(d,k,n);
const who=(q,s)=>{const m=/(?:^|; )sid=([0-9a-f]{32})\.([0-9a-f]{32})(?:;|$)/.exec(q.headers.cookie||'');if(m&&sign(m[1])==m[2])return m[1];
const id=crypto.randomBytes(16).toString('hex');s.setHeader('Set-Cookie',`sid=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${E.PUBLIC_URL?.startsWith('https')?'; Secure':''}`);return id};
const ipKey=q=>'ip:'+sign((E.IP_HEADER&&String(q.headers[E.IP_HEADER.toLowerCase()]||''))||(E.TRUST_PROXY=='1'&&q.headers['x-forwarded-for']?.split(',').at(-1).trim())||q.socket.remoteAddress||'');
const plan=id=>{const c=db.prepare('SELECT c.code,c.until FROM devices d JOIN codes c USING(code) WHERE d.id=?').get(id),paid=!!c&&c.until>Date.now(),k=paid?'c:'+c.code:'u:'+id,max=paid?PAID:FREE;return{paid,k,max,code:paid?c.code:null,until:paid?c.until:null,left:Math.max(0,max-used(k))}};
const view=id=>{const p=plan(id);return{ok:true,paid:p.paid,until:p.until,left:p.left,max:p.max,free:FREE,full:PAID,code:p.code,pay:PAY,pk:PK,wallets:domainState(),trial:!db.prepare('SELECT 1 FROM subs WHERE owner=?').get(id),sub:(x=>x?{status:x.status,ends:x.ends,cancel:!!x.cancel,owner:x.owner==id,mail:!!db.prepare('SELECT 1 FROM mails WHERE sub=?').get(x.sub)}:null)(subOf(id)),business:E.BUSINESS_NAME||null,email:E.SUPPORT_EMAIL||null}};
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
async function checkout(q,s){const id=who(q,s),k=ipKey(q)+':pay';if(!PAY)return json(s,503,{error:'Payment is not open yet. Please check back later.'});if(subOf(id))return json(s,409,{error:'You already have full access on this device.',...view(id)});if(used(k)>=20)return json(s,429,{error:'Too many attempts. Try again tomorrow.'});add(day(),k,1);
const trial=view(id).trial;
try{const P=await prices(),o=await stripe('checkout/sessions',{mode:'subscription',client_reference_id:id,'metadata[app]':'syzygy','subscription_data[metadata][app]':'syzygy','line_items[0][quantity]':'1',...priced('line_items[0]',P,true),...trial&&{'line_items[1][quantity]':'1',...priced('line_items[1]',P,false),'subscription_data[trial_period_days]':String(TRIAL_DAYS)},
'custom_text[submit][message]':trial?'You pay $3.99 today for 3 days of full access. After that, $12.99 is charged every month until you cancel. Cancel any time on the Pricing section of the site.':'$12.99 is charged today and every month until you cancel. Cancel any time on the Pricing section of the site.',success_url:BASE+'/?paid={CHECKOUT_SESSION_ID}#plan',cancel_url:BASE+'/#plan'});json(s,200,{url:o.url})}
catch(e){console.error(e.message);json(s,502,{error:'Could not open the payment page. You were not charged. Please try again.'})}}
// Payment on our own page: creates the subscription and gives the browser a key to confirm its first invoice
const lock=new Set();
async function subscribe(q,s){const id=who(q,s),k=ipKey(q)+':pay';if(!PK)return json(s,503,{error:'Payment is not open yet. Please check back later.'});const b=await body(q);if(subOf(id))return json(s,409,{error:'You already have full access on this device.',...view(id)});
if(lock.has(id))return json(s,429,{error:'The payment is already in progress. Please wait a moment.'});if(used(k)>=20)return json(s,429,{error:'Too many attempts. Try again tomorrow.'});add(day(),k,1);lock.add(id);
try{const trial=view(id).trial;if(!!b.trial!=trial)return json(s,409,{error:'The price has changed. Refresh the page and try again.'});
const old=pendingOf(id);if(old&&await drop(old))return json(s,409,{error:'You already have full access on this device.',...view(id)});
const P=await prices(),c=await stripe('customers',{'metadata[app]':'syzygy'}),sub=await stripe('subscriptions',{customer:c.id,...priced('items[0]',P,true),...trial&&{...priced('add_invoice_items[0]',P,false),trial_period_days:String(TRIAL_DAYS),'trial_settings[end_behavior][missing_payment_method]':'cancel'},
payment_behavior:'default_incomplete','payment_settings[payment_method_types][0]':'card','payment_settings[save_default_payment_method]':'on_subscription','metadata[app]':'syzygy','expand[0]':'latest_invoice.confirmation_secret'});
db.prepare('INSERT INTO pending VALUES(?,?,?)').run(sub.id,id,Date.now());const inv=sub.latest_invoice,secret=inv?.confirmation_secret?.client_secret;if(!secret||inv.amount_due!=(trial?TRIAL_CENTS:MONTH_CENTS))throw new Error('Unexpected first invoice '+inv?.amount_due);json(s,200,{secret})}
catch(e){console.error(e.message);json(s,502,{error:'Could not start the payment. You were not charged. Please try again.'})}finally{lock.delete(id)}}
// Email is optional and added after the payment. It is kept in Stripe only.
async function email(q,s){const id=who(q,s),x=subOf(id),m=String((await body(q)).email??'').trim(),k=ipKey(q)+':mail';if(!PAY||!x||x.owner!=id)return json(s,400,{error:'Open this on the device where you paid.'});
if(m.length>200||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m))return json(s,400,{error:'Check the email address.'});if(used(k)>=20)return json(s,429,{error:'Too many attempts. Try again tomorrow.'});add(day(),k,1);
try{await stripe('customers/'+x.customer,{email:m});db.prepare('INSERT OR IGNORE INTO mails VALUES(?)').run(x.sub);json(s,200,view(id))}catch(e){console.error(e.message);json(s,502,{error:'The email was not saved. Please try again.'})}}
async function renewal(q,s,stop){const id=who(q,s),x=subOf(id);if(!PAY||!x)return json(s,400,{error:'No active subscription on this device.'});
try{sync(await stripe('subscriptions/'+x.sub,{cancel_at_period_end:String(stop)}));json(s,200,view(id))}catch(e){console.error(e.message);json(s,502,{error:`We could not change your subscription. Try again, or write to ${E.SUPPORT_EMAIL}.`})}}
async function portal(q,s){const id=who(q,s),x=subOf(id);if(!PAY||!x||x.owner!=id)return json(s,400,{error:'Open this on the device where you paid.'});
try{const K='portal:'+sign(E.STRIPE_SECRET_KEY);let c=db.prepare('SELECT v FROM conf WHERE k=?').get(K)?.v;if(!c){c=(await stripe('billing_portal/configurations',{'features[payment_method_update][enabled]':'true','features[invoice_history][enabled]':'true','features[subscription_cancel][enabled]':'true','features[subscription_cancel][mode]':'at_period_end'})).id;db.prepare('INSERT OR REPLACE INTO conf VALUES(?,?)').run(K,c)}
json(s,200,{url:(await stripe('billing_portal/sessions',{customer:x.customer,configuration:c,return_url:BASE+'/#plan'})).url})}catch(e){console.error(e.message);json(s,502,{error:'Could not open the billing page. Please try again.'})}}
async function claim(q,s){const id=who(q,s),x=String((await body(q)).session??'');if(PK&&!x){const p=pendingOf(id);try{if(subOf(id)||(p&&await settle(p)))return json(s,200,view(id))}catch(e){console.error(e.message)}return json(s,409,{error:'The payment is still processing. Access opens as soon as it clears.'})}if(!PAY||!/^cs_\w{10,200}$/.test(x))return json(s,400,{error:'Invalid request.'});
let o;try{o=await stripe('checkout/sessions/'+x)}catch(e){console.error(e.message);return json(s,502,{error:'We could not confirm the payment yet. Refresh this page in a minute.'})}
if(o.client_reference_id!=id)return json(s,400,{error:'This payment was made in another browser. Open the site there, or write to '+E.SUPPORT_EMAIL+'.'});
try{if(!await grant(o))return json(s,409,{error:'The payment is still processing. Access opens as soon as it clears.'})}catch(e){console.error(e.message);return json(s,502,{error:'We could not confirm the payment yet. Refresh this page in a minute.'})}json(s,200,view(id))}
async function hook(q,s){const b=await raw(q,500000),h=String(q.headers['stripe-signature']||''),t=/(?:^|,)t=(\d+)/.exec(h)?.[1],want=crypto.createHmac('sha256',E.STRIPE_WEBHOOK_SECRET||'').update(t+'.'+b).digest();
if(!PAY||!t||Math.abs(Date.now()/1000-t)>300||![...h.matchAll(/(?:^|,)v1=([0-9a-f]{64})/g)].some(m=>crypto.timingSafeEqual(Buffer.from(m[1],'hex'),want)))return json(s,400,{error:'Bad signature.'});
const e=JSON.parse(b),o=e.data.object;try{if(e.type.startsWith('checkout.session.'))await grant(o);
else if(e.type.startsWith('customer.subscription.')||e.type.startsWith('invoice.')){const x=e.type[0]=='c'?o.id:o.subscription??o.parent?.subscription_details?.subscription;const p=x&&db.prepare('SELECT * FROM pending WHERE sub=?').get(x);if(p)await settle(p);else if(x&&db.prepare('SELECT 1 FROM subs WHERE sub=?').get(x))sync(await stripe('subscriptions/'+x))}
else if((e.type=='charge.refunded'&&o.refunded)||e.type=='charge.dispute.created'){undo(o.payment_intent);let cus=o.customer;if(!cus&&o.charge)cus=(await stripe('charges/'+o.charge)).customer;
for(const x of cus?db.prepare("SELECT sub FROM subs WHERE customer=? AND status<>'canceled'").all(cus):[]){let c=await stripe('subscriptions/'+x.sub);if(c.status!='canceled')c=await stripe('subscriptions/'+x.sub,null,'DELETE');sync(c)}}}catch(x){console.error('Webhook',x.message);return json(s,500,{error:'Retry.'})}json(s,200,{received:true})}
// Safety net: re-check subscriptions whose period has passed, in case a webhook was lost
const recheck=async()=>{for(const x of db.prepare("SELECT sub FROM subs WHERE status IN('trialing','active','past_due') AND ends<?").all(Date.now()))try{sync(await stripe('subscriptions/'+x.sub))}catch(e){console.error('Recheck',e.message)}
for(const p of db.prepare('SELECT * FROM pending WHERE at<?').all(Date.now()-DAY))try{await drop(p)}catch(e){console.error('Pending',e.message)}};
// Apple Pay works only on a domain registered in Stripe
let wallets=null;
const regDomain=async()=>{const d=new URL(BASE).hostname;try{let x=(await stripe('payment_method_domains?domain_name='+d)).data[0];if(!x)x=await stripe('payment_method_domains',{domain_name:d});else if(!x.enabled)x=await stripe('payment_method_domains/'+x.id,{enabled:'true'});else if(x.apple_pay?.status!='active')x=await stripe(`payment_method_domains/${x.id}/validate`,{});wallets={apple:x.apple_pay?.status,google:x.google_pay?.status,why:x.apple_pay?.status_details?.error_message};console.log('Domain',d,'| Apple Pay:',x.apple_pay?.status,'| Google Pay:',x.google_pay?.status,wallets.why||'')}catch(e){wallets={error:e.message};console.error('Domain registration',e.message)}};
// Makes sure our webhook in Stripe listens to every event we need
const tuneHook=async()=>{try{const h=(await stripe('webhook_endpoints?limit=100')).data.find(x=>x.url==BASE+'/api/stripe');if(!h)return console.warn('No Stripe webhook for this site. Run stripe.sh');if(!h.enabled_events.includes('*')&&EVENTS.some(e=>!h.enabled_events.includes(e))){await stripe('webhook_endpoints/'+h.id,EVENTS.map(e=>['enabled_events[]',e]));console.log('Stripe webhook events updated.')}}catch(e){console.error('Webhook check',e.message)}};
if(PAY){tuneHook();prices().catch(e=>console.error('Prices',e.message));if(PK)regDomain();recheck();setInterval(recheck,36e5).unref()}
setInterval(()=>db.prepare('DELETE FROM usage WHERE day<?').run(new Date(Date.now()-7*864e5).toISOString().slice(0,10)),36e5).unref();
const T={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.jpg':'image/jpeg'};
const srv=http.createServer(async(q,s)=>{try{const u=new URL(q.url,'http://x').pathname;s.setHeader('X-Content-Type-Options','nosniff');
if(u.startsWith('/api/')){if(q.method=='POST'){if(u=='/api/stripe')return await hook(q,s);const o=q.headers.origin;if(o&&new URL(o).host!=q.headers.host)return json(s,403,{error:'Request from another site.'});
if(u=='/api/chat')return await chat(q,s);if(u=='/api/code')return await code(q,s);if(u=='/api/checkout')return await checkout(q,s);if(u=='/api/claim')return await claim(q,s);if(u=='/api/email')return await email(q,s);if(u=='/api/subscribe')return await subscribe(q,s);if(u=='/api/cancel')return await renewal(q,s,true);if(u=='/api/resume')return await renewal(q,s,false);if(u=='/api/portal')return await portal(q,s)}else if(u=='/api/status')return json(s,200,view(who(q,s)));return json(s,404,{error:'No such address.'})}
const f=path.normalize(path.join(ROOT,decodeURIComponent(u=='/'?'/index.html':u)));if(!f.startsWith(ROOT+path.sep)||!T[path.extname(f)]||!fs.existsSync(f)){s.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return s.end('Page not found')}
s.writeHead(200,{'Content-Type':T[path.extname(f)],'Cache-Control':f.endsWith('.jpg')?'public, max-age=604800':'no-cache'});fs.createReadStream(f).pipe(s)}
catch(e){if(!s.headersSent&&!s.destroyed)json(s,400,{error:'Invalid request.'})}});
if(!E.RUNWARE_API_KEY)console.warn('RUNWARE_API_KEY is missing: the chat will not reply.');
if(!PAY)console.warn('Payments are off. Missing: '+['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','PUBLIC_URL','BUSINESS_NAME','SUPPORT_EMAIL'].filter(k=>!E[k]).join(', '));
srv.listen(PORT,E.HOST||'0.0.0.0',()=>console.log('Syzygy: http://localhost:'+PORT));
