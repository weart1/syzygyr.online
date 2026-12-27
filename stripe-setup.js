const fs=require('node:fs'),{execFileSync}=require('node:child_process'),rl=require('node:readline').createInterface({input:process.stdin,output:process.stdout});
const F=process.env.ENVF||'/etc/syzygy.env',API=process.env.STRIPE_API||'https://api.stripe.com',lines=[],wait=[];
rl.on('line',l=>wait.length?wait.shift()(l):lines.push(l));
const ask=async q=>{process.stdout.write(q);return (lines.length?lines.shift():await new Promise(r=>wait.push(r))).trim()};
const stop=m=>{console.log('\nОШИБКА: '+m+'\nНа сервере ничего не изменено.');process.exit(1)};
const EV=['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed','charge.refunded','charge.dispute.created'];
let text=fs.readFileSync(F,'utf8');const val=k=>new RegExp(`^${k}="(.*)"$`,'m').exec(text)?.[1]||'';
const set=(k,v)=>{if(/["\\\n]/.test(v))stop('кавычки и обратная косая черта не подходят.');const l=`${k}="${v}"`,r=new RegExp(`^${k}=.*$`,'m');text=r.test(text)?text.replace(r,()=>l):text+l+'\n'};
(async()=>{
console.log('Подключение Stripe. Нужен только секретный ключ: dashboard.stripe.com, Developers, API keys, Secret key.\n');
for(const [k,q] of [['BUSINESS_NAME','Имя продавца'],['SUPPORT_EMAIL','Почта поддержки']])if(!val(k)){const v=await ask(q+': ');if(!v)stop('без этого поля оплата не включится.');set(k,v)}
const key=(await ask('Вставьте секретный ключ (sk_test_... или sk_live_...): ')).replace(/\s/g,'');if(process.stdout.isTTY)console.clear();
if(key.startsWith('pk_'))stop('это Publishable key. Нужен Secret key, он начинается с sk_.');if(key.startsWith('whsec_'))stop('это секрет вебхука. Нужен Secret key, он начинается с sk_.');
if(!/^(sk|rk)_(test|live)_\w{10,}$/.test(key))stop(key?'ключ должен начинаться с sk_test_ или sk_live_ и быть скопирован целиком.':'ключ не вставился.');
const call=async(m,p,form)=>{let r,d;try{r=await fetch(API+'/v1/'+p,{method:m,headers:{Authorization:'Bearer '+key,...form&&{'Content-Type':'application/x-www-form-urlencoded'}},body:form&&new URLSearchParams(form),signal:AbortSignal.timeout(20000)});d=await r.json()}catch{stop('сервер не смог связаться со Stripe. Попробуйте ещё раз.')}
if(r.status==401)stop('Stripe не принял ключ. Скопируйте его заново целиком.');if(!r.ok)stop('Stripe ответил: '+(d.error?.message||r.status).replaceAll(key,'***'));return d};
console.log('Режим: '+(key.includes('_test_')?'ТЕСТОВЫЙ, деньги не списываются':'РАБОЧИЙ, настоящие деньги'));
const url=val('PUBLIC_URL')+'/api/stripe',old=(await call('GET','webhook_endpoints?limit=100')).data.filter(x=>x.url==url);console.log('Ключ принят.');
if(old.length&&!/^(y|д|yes|да)/i.test(await ask(`В Stripe уже есть вебхук для этого сайта (${old.length}). Заменить его новым? [да/нет]: `)))stop('вебхук не заменён, поэтому настройка остановлена.');
const form=[['url',url],['description','Syzygy'],...EV.map(e=>['enabled_events[]',e])],h=await call('POST','webhook_endpoints',form);if(!/^whsec_/.test(h.secret||''))stop('Stripe не прислал секрет вебхука.');
set('STRIPE_SECRET_KEY',key);set('STRIPE_WEBHOOK_SECRET',h.secret);fs.writeFileSync(F+'.new',text,{mode:0o600});fs.renameSync(F+'.new',F);console.log('Вебхук создан, данные сохранены.');
for(const x of old)await call('DELETE','webhook_endpoints/'+x.id);
execFileSync('systemctl',['restart','syzygy']);const base=`http://127.0.0.1:${val('PORT')}`;let st;for(let i=0;i<15&&!st;i++){await new Promise(r=>setTimeout(r,1000));st=await fetch(base+'/api/status').then(r=>r.json()).catch(()=>null)}
const p=st?.pay&&await fetch(base+'/api/checkout',{method:'POST'}).then(r=>r.json()).catch(()=>null);
if(p?.url)console.log('\nГОТОВО. Оплата работает: '+val('PUBLIC_URL')+'/#plan'+(key.includes('_test_')?'\nТестовая карта: 4242 4242 4242 4242, любая будущая дата, любой CVC.':''));
else console.log('\nДанные сохранены, но страница оплаты не открылась. Пришлите вывод команды: journalctl -u syzygy -n 20 --no-pager');process.exit(p?.url?0:1)})();
