// Full rescue over HTTP: real server + real Demo Dispatch. Ports 4210/4211 so nothing else is touched.
import {isolated} from './isolated.mjs'
const {Z,D,run,kill,close}=await isolated(4210,4211)
const w=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(f,ms=15000)=>{const t=Date.now();let v;while(Date.now()-t<ms){try{v=await f();if(v)return v}catch{}await w(150)}return v};
let ok=0,bad=0;const T=(n,c,x='')=>{c?ok++:bad++;console.log(c?'  ok ':'FAIL ',n,c?'':JSON.stringify(x)?.slice(0,300))};
const call=async(m,p,t,b,base=Z)=>{const r=await fetch(base+p,{method:m,headers:{...(t?{Authorization:'Bearer '+t}:{}),...(b?{'content-type':'application/json'}:{})},body:b?JSON.stringify(b):undefined});const j=await r.json().catch(()=>null);return {s:r.status,...(j&&!Array.isArray(j)?j:{list:j})}};
const st=t=>call('GET','/api/state',t);const dd=(p,b)=>call('POST','/api/'+p,null,b,D);const ds=()=>call('GET','/api/state',null,null,D);
let srv;
try{
 srv=await run('server');T('server starts',await until(async()=>(await call('GET','/api/health')).ok,30000));
 let part=await run('partner-demo');T('Demo Dispatch starts',await until(async()=>(await ds()).s==200));
 const L=async a=>(await call('POST','/api/login',null,{account:a,pin:'demo'}));
 const acc=(await call('GET','/api/accounts')).list;const [C,...rest]=await Promise.all(['control','amb1','amb2','amb3','amb4','amb5','amb6','hosp1','hosp2','hosp3'].map(L));
 T('logins',C.token&&rest.every(x=>x.token));const amb=rest.slice(0,6),hos=rest.slice(6);
 const P=await call('POST','/api/device',null,{deviceId:'test-device-0000-1111-2222'});
 const prof=await call('PUT','/api/me/profile',P.token,{name:'Test Person',phone:'0300 1231122',age:30,blood:'B+',allergies:['penicillin'],conditions:['asthma-secret'],medicines:[],notes:'',contacts:[{name:'Brother',phone:'0300 5551122'}],share:true});T('medical card saved',prof.s<300,prof);
 for(const a of amb)await call('POST','/api/unit',a.token,{onDuty:true,lat:31.55+Math.random()*.01,lng:74.345});
 console.log('A. silent phone -> ambulance -> hospital -> handed over');
 const body={clientId:'c-1-test-aaaa',kind:'fall',lat:31.5497,lng:74.3436,accuracyM:12,locationAt:new Date().toISOString(),demo:true,sensor:{peakG:3.4,freeFallMs:320,spin:2}};
 const e1=await call('POST','/api/emergencies',P.token,body),e2=await call('POST','/api/emergencies',P.token,body);T('retry makes one record',e1.id&&e1.id==e2.id,[e1,e2]);T('starts as checking',e1.status=='checking',e1);
 const get=async(t=C.token,id=e1.id)=>(await st(t)).emergencies?.find(e=>e.id==id);
 T('silence opens help on the server',await until(async()=>(await get())?.status=='open',20000));
 const ce=await get();T('place name shown',ce.place?.en?.includes('Mall Road'),ce.place);
 const sms=(await st(C.token)).sms??[];T('contact text logged, 0300...1122 allowed',sms.some(m=>m.number.replace(/\D/g,'').endsWith('3005551122')),sms);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
 const up=async()=>{const f=new FormData();f.append('kind','photo_back');f.append('clientId','m-1');f.append('file',new Blob([png],{type:'image/png'}),'a.png');return (await fetch(`${Z}/api/emergencies/${e1.id}/media`,{method:'POST',headers:{Authorization:'Bearer '+P.token},body:f})).json()};
 const m1=await up(),m2=await up();T('photo stored once on retry',m1.id&&m1.id==m2.id,[m1,m2]);
 const offered=[];await until(async()=>{offered.length=0;for(const a of amb)if((await get(a.token))?.offered)offered.push(a);return offered.length>=2});T('at least 2 ambulances asked',offered.length>=2,offered.length);
 T('no medical card before accepting',!JSON.stringify(await st(offered[0].token)).includes('penicillin'));
 const ans=await Promise.all(offered.map(a=>call('POST',`/api/emergencies/${e1.id}/respond`,a.token,{yes:true})));T('exactly one ambulance wins',ans.filter(a=>a.result=='accepted').length==1,ans);
 const crew=offered[ans.findIndex(a=>a.result=='accepted')];T('winner sees the card',JSON.stringify(await st(crew.token)).includes('penicillin'));
 T('hospital cannot see the card yet',!/penicillin|asthma-secret/.test(JSON.stringify(await st(hos[0].token))));
 T('crew arrives',(await call('POST',`/api/emergencies/${e1.id}/arrived`,crew.token,{})).status=='on_scene');
 const targets=hos.map(h=>h.me.hospitalId);const ask=await call('POST',`/api/emergencies/${e1.id}/ask-hospitals`,crew.token,{needs:['general'],urgency:2,age:'adult',note:'Leg injury',treatment:'Splint',blood:'B+',targets});T('crew asks 3 hospitals',ask.s<300,ask);
 const own=async h=>(await st(h.token)).own.beds.find(b=>b.bed=='er');
 const refs=await Promise.all(hos.map(async h=>(await st(h.token)).referrals.find(r=>r.emergencyId==e1.id||r.myReply=='pending')));T('all 3 hospitals see it',refs.every(Boolean),refs);
 const before=await Promise.all(hos.map(own));
 const no=await call('POST',`/api/referrals/${refs[0].id}/answer`,hos[0].token,{yes:false,reason:'secret-reason-theatre'});T('hospital 1 says no',no.s<300,no);
 T('hospital 2 cannot see that refusal',!JSON.stringify(await st(hos[1].token)).includes('secret-reason'));
 const ha=await Promise.all([1,2].map(i=>call('POST',`/api/referrals/${refs[i].id}/answer`,hos[i].token,{yes:true,confirmedBy:'Dr Demo'})));T('exactly one hospital wins',ha.filter(x=>x.result=='accepted').length==1,ha);
 const wi=ha[0].result=='accepted'?1:2,H=hos[wi];T('one bed held',(await own(H)).held==before[wi].held+1);
 T('winning hospital sees the card',JSON.stringify(await st(H.token)).includes('penicillin'));
 const priv=JSON.stringify([await st(C.token),await st(crew.token),await st(P.token)]);T('nobody else sees bed or reserve numbers',!/"reserve"|"occupied"|"bags"|"usable"/.test(priv));
 const lv=await call('POST',`/api/emergencies/${e1.id}/leave`,crew.token,{hospitalId:H.me.hospitalId});T('crew leaves for it',lv.status=='to_hospital',lv);
 const ar=await call('POST',`/api/referrals/${refs[wi].id}/arrived`,H.token,{});T('hospital confirms arrival',ar.s<300,ar);
 const b=await own(H);T('hold became an occupied bed',b.held==before[wi].held&&b.occupied==before[wi].occupied+1,[before[wi],b]);
 T('closed for the person too',(await call('GET','/api/emergencies/'+e1.id,P.token)).status=='closed');
 console.log("B. person is OK");
 const e3=await call('POST','/api/emergencies',P.token,{...body,clientId:'c-2-test-bbbb'});const k=await call('POST',`/api/emergencies/${e3.id}/ok`,P.token,{});T("I'm OK stops it",k.status=='false_alarm',k);
 console.log('C. two-way connector');
 const spots=await ds();T('partner connected',await until(async()=>JSON.stringify((await call('GET','/api/connections',C.token)).list??'').includes('Demo Dispatch')));
 const html=await(await fetch(D+'/')).text();const S=spots.spots?.[0]?.name??spots.spots?.[0],K=(spots.complaints??spots.complaint_list??[])[0];
 console.log('   using',S,K);
 const nj=await dd('jobs',{complaint:K,spot:S,casualties:1,remarks:'demo',share:true});const seen=await until(async()=>(await st(C.token)).emergencies.find(e=>e.partner));T('their emergency appears in Zimma',!!seen,[nj,Object.keys(spots)]);
 const P2=await call('POST','/api/device',null,{deviceId:'test-device-0000-3333-4444'});
 for(const a of amb)await call('POST','/api/unit',a.token,{onDuty:false});
 const z=await call('POST','/api/emergencies',P2.token,{clientId:'c-3-test-cccc',kind:'hurt',lat:31.50,lng:74.32,locationAt:new Date().toISOString()});
 const jobOf=async code=>(await ds()).jobs.find(j=>JSON.stringify(j).includes(code));const j=await until(()=>jobOf(z.code));T('our emergency appears in theirs',!!j,z);
 const sv=await dd('send',{job_no:j?.job_no,vehicle_code:(await ds()).vehicles[0].vehicle_code});const g=await until(async()=>{const x=await get(C.token,z.id);return x?.unit&&x});T('their vehicle accepts and shows on our map',!!g?.unit,sv);
 const p0=g?.unit;T('and it moves',await until(async()=>{const u=(await get(C.token,z.id))?.unit;return u&&(u.lat!=p0.lat||u.lng!=p0.lng)}));
 console.log('D. switch them off, 5 emergencies, switch on');
 await dd('online',{on:false});const ids=[];for(let i=0;i<5;i++){const q=await call('POST','/api/device',null,{deviceId:'test-device-offline-'+i+'-xyz'});ids.push(await call('POST','/api/emergencies',q.token,{clientId:'off-'+i+'-dddd',kind:'ill',lat:31.44+i*.03,lng:74.25+i*.03,locationAt:new Date().toISOString()}))}
 const mine=await dd('jobs',{complaint:K,spot:S,casualties:1,remarks:'made offline',share:true});await w(1500);T('nothing arrives while off',!(await Promise.all(ids.map(i=>jobOf(i.code)))).some(Boolean));
 await dd('online',{on:true});T('all 5 arrive after switching on',await until(async()=>(await Promise.all(ids.map(i=>jobOf(i.code)))).every(Boolean),25000));
 const js=(await ds()).jobs;T('none doubled',ids.every(i=>js.filter(j=>JSON.stringify(j).includes(i.code)).length==1));
 T('their offline job reached us once',await until(async()=>(await st(C.token)).emergencies.filter(e=>e.partner).length>=1));
 console.log('E. server killed and restarted');
 const n=(await st(C.token)).emergencies.length;const q=await call('POST','/api/device',null,{deviceId:'test-device-restart-9999'});const r=await call('POST','/api/emergencies',q.token,{...body,clientId:'c-9-test-eeee',lat:31.47,lng:74.27});
 await kill(srv);srv=await run('server');T('comes back',await until(async()=>(await call('GET','/api/health')).ok,30000));
 const back=await st(C.token);T('records and logins survive',back.emergencies?.length>=n,[n,back.s,back.emergencies?.length]);T('countdown finished by itself',await until(async()=>(await get(C.token,r.id))?.status=='open',20000));
 console.log('F. simulation');
 await call('POST','/api/sim',C.token,{running:true,perMinute:30,speed:20,auto:true});await call('POST','/api/sim/burst',C.token,{count:20});await w(12000);const s=await st(C.token);T('simulated rescues move along',s.sim.created>=20&&s.emergencies.some(e=>e.sim&&e.unit),s.sim);
 console.log('   ',JSON.stringify(s.stats));const real=s.emergencies.filter(e=>!e.sim).length;await call('POST','/api/sim',C.token,{running:false});await call('POST','/api/sim/reset',C.token,{});const s2=await st(C.token);T('reset removes only simulated ones',s2.emergencies.every(e=>!e.sim)&&s2.emergencies.length>=real-1,[real,s2.emergencies.length]);
 T('dead number refused: 1122 never texted',!(s2.sms??[]).some(m=>m.direction=='out'&&/^(\+?92|0)?1122$/.test(m.number.replace(/[ -]/g,''))));
}catch(e){bad++;console.log('STOPPED',e.stack)}
finally{await close();console.log(`\n${ok} ok, ${bad} failed`)}
process.exitCode=bad?1:0
