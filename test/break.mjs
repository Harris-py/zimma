// K2. Run with node test/break.mjs. Only invented data, two loopback processes, no SMS gateway.
import {isolated} from './isolated.mjs'
import {createHash,createHmac,randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'

const start=performance.now()
let ok=0,bad=0
function T(name,pass,detail=''){
 console.log(pass?'  ok':'FAIL',name,detail)
 if(pass)ok++
 else bad++
}
const timeout=setTimeout(()=>{T('under 60 seconds',false);process.exit(1)},58500)
const many=(n,fn)=>Promise.all(Array.from({length:n},(_,i)=>fn(i)))
const iso=(offset=0)=>new Date(Date.now()+offset).toISOString()
const hash=t=>createHash('sha256').update(t).digest('hex')
const part=x=>x.url.split('=')[1]
const point={lat:31.5497,lng:74.3436}
const report=(extra={})=>({clientId:randomUUID(),locationAt:iso(),kind:'hurt',...point,...extra})
const env=await isolated(4310,4311).catch(e=>{T('free test ports',false,e.message);process.exit(1)})
const {Z,D,run,kill}=env
async function call(method,path,token,body,headers={}){
 const form=body instanceof FormData
 const r=await fetch(Z+path,{method,redirect:'error',signal:AbortSignal.timeout(15000),headers:{
  ...(token?{authorization:'Bearer '+token}:{}),...(body&&!form?{'content-type':'application/json'}:{}),...headers},
  body:form?body:JSON.stringify(body)})
 if(r.headers.get('content-type')?.includes('event-stream')){await r.body.cancel();return {s:r.status}}
 return {...await r.json().catch(()=>null),s:r.status}
}
async function api(path,user,body,method=body?'POST':'GET'){
 const r=await call(method,'/api/'+path,user?.token,body)
 if(r.s!==200)throw Error(method+' '+path.split('/')[0]+' returned '+r.s)
 return r
}
const state=u=>api('state',u)
const login=account=>api('login',null,{account,pin:'demo'})
const device=()=>api('device',null,{deviceId:randomUUID()})
const put=(path,u,b)=>api(path,u,b,'PUT')
const denied=r=>[401,403,404,409,410].includes(r.s)&&!!r.error
const repeat=fn=>many(3,fn)
const link=(path,u,body={})=>api(path,u,body).then(part)
const percentile=(times,p)=>Math.round(times.toSorted((a,b)=>a-b)[Math.ceil(p*times.length)-1])
const times=x=>'p50 '+percentile(x,.5)+' ms, p95 '+percentile(x,.95)+' ms, max '+percentile(x,1)+' ms'

async function crash(srv,c,phones){
 // Put the two crews closest to the 100 posts, so we can race them on the recovered cases.
 const crews=await Promise.all(['amb1','amb2'].map(login))
 for(const u of crews)await api('unit',u,{onDuty:true,lat:31.3,lng:74.1})
 const calls=phones.map((_,i)=>report({lat:31.2+i*.002,lng:74.1,note:'crash-'+i}))
 let replies=0,stop
 const results=await many(100,async i=>{
  try{
   const r=await call('POST','/api/emergencies',phones[i].token,calls[i])
   if(++replies===50)stop=kill(srv,'SIGKILL')
   return r
  }catch(e){if(!stop)throw e}
 })
 if(!stop)throw Error('Did not reach 50 replies')
 await stop
 T('SIGKILL during 100 POSTs',replies>=50&&replies<100&&results.every(r=>!r||r.s===200&&r.id),replies+' replies')
 await run('server')
 const back=await state(c)
 const records=new Map(back.emergencies.map(e=>[e.id,e]))
 const saved=results.filter((r,i)=>r&&records.get(r.id)?.note===calls[i].note).length
 T('all acknowledged records present before retry',saved===replies,saved+'/'+replies)
 const retried=await many(100,i=>api('emergencies',phones[i],calls[i]))
 T('replay converges on 100 distinct IDs',new Set(retried.map(e=>e.id)).size===100&&
  results.every((r,i)=>!r||r.id===retried[i].id)&&(await state(c)).emergencies.filter(e=>e.note?.startsWith('crash-')).length===100)
 let won=0
 for(const e of retried.slice(0,50)){
  const path='emergencies/'+e.id
  const answers=await Promise.all(crews.flatMap(u=>[1,2].map(()=>api(path+'/respond',u,{yes:true}))))
  const closed=await api(path+'/close',c,{reason:'test complete'})
  if(crews.some((u,i)=>closed.unit?.id===u.me.unitId&&answers.every((r,n)=>r.result===(Math.floor(n/2)===i?'accepted':'closed')))&&
    closed.log.filter(l=>l.text==='Ambulance assigned.').length===1)won++
 }
 T('50 separate races, both units double tap, one winner per case',won===50,won+'/50')
}

async function load(phones){
 const ac=new AbortController()
 try{
  const readers=await many(100,async i=>{
   const r=await fetch(Z+'/api/stream?token='+phones[i].token,{signal:ac.signal})
   if(!r.ok)throw Error('stream '+r.status)
   const reader=r.body.getReader()
   if(!Buffer.from((await reader.read()).value).toString().includes(': connected'))throw Error('no SSE greeting')
   return reader
  })
  // Ignore queued change events from setup.
  await wait(600)
  const v=(await state(phones[0])).v,begin=performance.now()
  const events=Promise.allSettled(readers.map(async reader=>{
   let buf=''
   for(;;){
    const {done,value}=await reader.read()
    if(done)throw Error('stream ended')
    buf+=Buffer.from(value).toString()
    while(buf.includes('\n\n')){
     const end=buf.indexOf('\n\n'),event=buf.slice(0,end)
     buf=buf.slice(end+2)
     if(event.startsWith('event: change')&&JSON.parse(event.split('data: ')[1]).v>v)return performance.now()-begin
    }
   }
  }))
  const posts=await Promise.allSettled(phones.map(async(u,i)=>{
   const t=performance.now()
   const r=await api('emergencies',u,report({lat:31.45+i%20*.005,lng:74.24+Math.floor(i/20)*.005}))
   if(!r.id||r.status!=='open')throw Error('no alert')
   return {id:r.id,ms:performance.now()-t}
  }))
  const good=posts.filter(p=>p.status==='fulfilled').map(p=>p.value)
  T('300 simultaneous phones',good.length===300&&new Set(good.map(p=>p.id)).size===300,
    times(good.map(p=>p.ms))+', '+(300-good.length)+' errors')
  const abort=setTimeout(()=>ac.abort(),3000)
  const changes=(await events).filter(e=>e.status==='fulfilled').map(e=>e.value)
  clearTimeout(abort)
  T('100 live screens receive new changes',changes.length===100,times(changes)+', '+(100-changes.length)+' errors')
 }finally{ac.abort()}
}

async function main(){
 const srv=await run('server')
 await run('partner-demo')
 T('Demo Dispatch on own port',(await fetch(D+'/api/state')).ok)
 const c=await login('control'),expired=await login('control')
 const phones=await many(100,device)
 const dead=await api('emergencies',await device(),report({kind:'fall',demo:true,lat:31.65}))
 T('phone dies during countdown',dead.status==='checking')
 const old=await api('emergencies',phones[81],report({lat:31.67}))
 const stale={family:await link('emergencies/'+old.id+'/family-link',phones[81]),
  locate:await link('emergencies/'+old.id+'/locate-link',c),share:await link('share',c,{hours:1})}
 await api('emergencies/'+old.id+'/close',c,{reason:'fixture'})
 // Age only these fixtures in the temporary database before the second boot.
 env.replace('server/src/main.ts','const {app}=await build',`await db.exec(\`
  update sessions set expires=now()-interval '1 day' where digest='${hash(expired.token)}';
  update incidents set closed_at=now()-interval '2 days' where id='${old.id}';
  update locate_links set expires=now()-interval '1 hour';
  update share_links set expires=now()-interval '1 hour';\`)
 const {app}=await build`)
 await crash(srv,c,phones)
 const [a,b,h,j,k,gov,desk]=await Promise.all(['amb1','amb2','hosp1','hosp2','hosp3','gov','signals'].map(login))
 const deviceId=randomUUID(),logins=await repeat(()=>api('device',null,{deviceId}))
 T('device retries retain identity',logins.every(u=>u.me.id===logins[0].me.id))
 const [p]=logins,stranger=phones[1]
 const H=h.me.hospitalId,J=j.me.hospitalId,K=k.me.hospitalId
 const card=(name,secret)=>({name,phone:'',allergies:[secret],conditions:[],medicines:[],notes:'',contacts:[],share:true,blood:'O+'})
 const owner=card('Owner','ALLERGY_MARK'),one=card('One','ONE_SECRET'),two=card('Two','TWO_SECRET')
 const save=family=>put('me/profile',p,{...owner,family})
 await repeat(()=>save([one,two]))
 const profiles=await repeat(()=>api('me/profile',p))
 T('profile reads agree',profiles.every(x=>x.family[0].name==='One'))
 await save([two,one])
 const familyBody=report({lat:31.64,kind:'other_person',forFamily:0,forFamilyName:'One'})
 const mismatch=await api('emergencies',p,familyBody)
 await save([one,two])
 const again=await api('emergencies',p,familyBody)
 T('reordered family cards fail closed even on retry',!mismatch.profile&&!again.profile&&again.id===mismatch.id&&again.log.some(l=>l.text.includes('Card not matched')))
 const matched=await api('emergencies',p,{...familyBody,clientId:randomUUID(),lat:31.63})
 await save([two,one])
 T('matching family card is a snapshot',(await api('emergencies/'+matched.id,p)).profile?.allergies[0]==='ONE_SECRET')
 for(const u of [a,b])await api('unit',u,{onDuty:true,...point})
 const body=report({kind:'crash',demo:true,locationAt:iso(-60000)})
 const alerts=await repeat(()=>api('emergencies',p,body))
 const e=alerts[0],path='emergencies/'+e.id
 const post=(op,u=p,b={})=>api(path+'/'+op,u,b)
 const read=()=>api(path,p)
 T('three submissions make one alert',alerts.every(x=>x.id===e.id&&x.reports===1))
 await repeat(()=>post('send-now'))
 await repeat(()=>post('going'))
 const recent=iso(-5000),older=iso(-10000)
 for(const at of [recent,older]){
  const latest=at===recent
  await repeat(()=>post('answers',p,{at,awake:latest?'yes':'no'}))
  await repeat(()=>post('location',p,{at,lat:latest?31.55:31.56,lng:74.34,battery:latest?12:25}))
 }
 const moved=await read()
 T('reordered answers and GPS, one volunteer',moved.answers?.awake==='yes'&&moved.lat===31.55&&moved.battery===12&&moved.volunteers===1)
 for(const at of [recent,older])await repeat(()=>post('location',p,{at,landmark:at===recent?'New gate':'Old gate'}))
 T('late landmark cannot replace newer clue',(await read()).landmark==='New gate')
 await repeat(()=>post('dangers',p,{tags:['fire']}))
 const prompt=(await post('prompts',c,{card:'safe_to_talk'})).prompts[0].id
 await repeat(()=>post('prompts/'+prompt+'/reply',p,{answer:'no'}))
 await repeat(()=>post('ring/heard',p,{refused:true}))
 const safe=await repeat(()=>post('safe'))
 T('safe retries keep first flag and one history line',new Set(safe.map(r=>r.saysSafe.at)).size===1&&
  (await read()).log.filter(l=>l.text.startsWith('Reported safe')).length===1)
 T('retries do not duplicate change history',(await read()).log.filter(l=>l.text.startsWith('Awake:')).length===2)
 const media=await repeat(()=>{
  const f=new FormData()
  f.append('kind','photo');f.append('clientId','photo-once')
  f.append('file',new Blob([Buffer.from('ffd8ffe00000ffd9','hex')],{type:'image/jpeg'}),'test.jpg')
  return post('media',p,f)
 })
 T('one photo',media.every(x=>x.id===media[0].id)&&(await read()).media.length===1)
 const files=await repeat(async()=>{const r=await fetch(Z+media[0].url+'?token='+p.token);return r.ok&&Buffer.from(await r.arrayBuffer()).toString('hex')==='ffd8ffe00000ffd9'})
 T('photo reads agree',files.every(Boolean))
 const snapshots=await repeat(()=>state(p))
 T('state and alert reads agree',snapshots.every(s=>s.emergencies.filter(x=>x.id===e.id).length===1)&&(await repeat(read)).every(x=>x.id===e.id))
 const links=await repeat(()=>link(path+'/family-link',p))
 T('family retries work', (await Promise.all(links.map(t=>api('family/'+t)))).every(x=>x.code===e.code))
 const cancel=await api('emergencies',p,report({kind:'fall',demo:true,lat:31.7}))
 const okReplies=await repeat(()=>call('POST','/api/emergencies/'+cancel.id+'/ok',p.token,{}))
 T('OK retries leave a single false alarm',okReplies.some(x=>x.status==='false_alarm')&&
  okReplies.every(x=>x.status==='false_alarm'||x.s===409)&&(await api('emergencies/'+cancel.id,p)).status==='false_alarm')
 const late=await repeat(()=>call('POST','/api/emergencies/'+cancel.id+'/send-now',p.token,{}))
 T('late send-now cannot reopen cancelled countdown',late.every(x=>x.s===409)&&(await api('emergencies/'+cancel.id,p)).status==='false_alarm')
 const taps=await many(50,i=>Promise.all([a,b].map(u=>post('respond',u,{yes:true}))))
 const winner=taps[0].findIndex(x=>x.result==='accepted')
 const crew=[a,b][winner],other=[b,a][winner]
 T('50 double taps, one unit assigned once',!!crew&&(await read()).unit?.id===crew.me.unitId&&
  (await read()).log.filter(l=>l.text==='Ambulance assigned.').length===1)
 T('winner always hears accepted, loser closed',taps.every(pair=>pair[winner]?.result==='accepted'&&pair[1-winner]?.result==='closed'))
 const transfer={gate:'stable',needs:['general'],age:'adult',urgency:2,reason:'demo',treatment:'test',targets:[H,J]}
 const yes={yes:true,confirmedBy:'Demo clinician'}
 const er=async u=>(await state(u)).own.beds.find(x=>x.bed==='er')
 const beds=async()=>Promise.all([h,j].map(er))
 const before=await beds()
 for(let i=0;i<5;i++){
  const r=await api('referrals',k,transfer),base='referrals/'+r.id
  const ops=[()=>api(base+'/answer',h,yes),()=>api(base+'/answer',j,yes)]
  ops.splice(i%3,0,()=>api(base+'/cancel',k,{}))
  const race=await Promise.all(ops.map(fn=>fn()))
  const end=(await state(k)).referrals.find(x=>x.id===r.id)
  T('two yeses versus sender cancellation '+(i+1),race.filter(x=>x.result==='accepted').length<=1&&
   end.status==='cancelled'&&end.targets.filter(t=>t.reply==='accepted').length<=1&&
   (await beds()).every((b,i)=>b.held===before[i].held&&b.occupied===before[i].occupied))
 }
 const disaster='/api/hospital/disaster',on={on:true,confirmedBy:'Demo DMS',reason:'Practice',hospitalId:H}
 const off={...on,on:false}
 const reject=async(u,b)=>denied(await call('POST',disaster,u.token,b))
 T('wrong hospital cannot start disaster mode',await reject(j,on)&&!(await state(j)).own.disaster)
 T('only hospital can start',await reject(c,on)&&await reject(p,on)&&await reject(gov,on))
 await api('hospital/disaster',h,on)
 T('another name cannot take over or end disaster',await reject(h,{...on,confirmedBy:'Other'})&&await reject(h,{...off,confirmedBy:'Other'}))
 T('wrong hospital cannot end it',await reject(j,off)&&!!(await state(h)).own.disaster)
 await api('hospital/disaster',c,off)
 T('control can end it',!(await state(h)).own.disaster)
 await put('hospital/beds',h,{bed:'er',total:100,occupied:90,reserve:20})
 await put('hospital/rules',h,{need:'general',keep:20,take:'yes',reason:'RULE_MARK'})
 const pending=await api('referrals',k,transfer)
 await api('referrals/'+pending.id+'/answer',h,yes)
 const publicH=async()=>(await state(c)).hospitals.find(x=>x.id===H)
 T('protected places give Call first',(await publicH()).status==='call_first')
 await put('oversight/reserve-limit',gov,{percent:5})
 const limited=await er(h)
 T('lower cap applies immediately and keeps existing hold',limited.reserve===5&&limited.held===1&&
  limited.occupied===90&&limited.usable===9&&(await publicH()).status==='can_be_asked')
 await api('referrals/'+pending.id+'/cancel',k,{})
 await put('oversight/reserve-limit',gov,{percent:100})
 await put('hospital/beds',h,{bed:'er',total:90001,occupied:12002,reserve:65432})
 await put('hospital/blood',h,{group:'O+',bags:76543})
 await put('hospital/on-call',h,{shift:'night',dms:'DMS_MARK',cmo:['CMO_MARK']})
 const conn=await api('connections',c,{name:'K2',scopes:['emergencies','units','hospitals','signals','referrals']})
 await post('arrived',crew)
 const req=(await post('ask-hospitals',crew,{...transfer,targets:[H,J,K]})).requestId
 const ref='referrals/'+req
 await api(ref+'/answer',j,{yes:false,reason:'REFUSAL_MARK'})
 await api(ref+'/answer',h,yes)
 await api(ref+'/police',h,{yes:true})
 await api(ref+'/prep',h,{done:['blood']})
 const share=await link('share',c,{hours:1})
 const views={person:p,stranger,control:c,crew,other,h,j,k,gov,desk}
 const feed=await call('GET','/v1/changes?limit=500',null,undefined,{'x-zimma-key':conn.key})
 const pages={family:await api('family/'+links[0]),share:await api('share/'+share),feed}
 T('privacy fixtures visible in public projections',pages.family.code===e.code&&pages.share.emergencies.some(x=>x.code===e.code)&&
  feed.items?.some(x=>x.data.zimma_id===e.id)&&!feed.more&&(await state(gov)).oversight.day.requests>=5)
 const checks=[
  [/ALLERGY_MARK/,['person','control','crew','h']], [/REFUSAL_MARK/,['crew']],
  ...[/RULE_MARK/,/DMS_MARK/,/CMO_MARK/,/"policeCase":true/,/"reserve":65432/,/"bags":76543/,/"occupied":12002/].map(re=>[re,['h']])
 ]
 for(const name of [...Object.keys(views),...Object.keys(pages)]){
  const data=pages[name]??await state(views[name])
  const raw=JSON.stringify(data)
  const misses=checks.flatMap(([re,allowed],i)=>re.test(raw)===allowed.includes(name)?[]:[i])
  const {own,...outside}=data
  T('full privacy check '+name,!misses.length&&!/"(reserve|held|occupied|usable|beds|onCall|rules)":/.test(JSON.stringify(outside))&&
   (['h','j','k'].includes(name)===!!own),misses.length?'marker indices '+misses:'')
 }
 await auth({p,stranger,c,h,j,k,other,expired,stale,path,ref,req,prompt,media:media[0].id,conn,share,H,J,K,transfer})
 await post('leave',crew,{hospitalId:J})
 const redirected=(await state(j)).referrals.find(x=>x.id===req)
 T('rerouting cannot transfer private police or prep data',redirected.goingTo===J&&redirected.policeCase===undefined&&!redirected.prep?.length)
 const invalid=[
  ['POST','emergencies',p,report({lat:'31'})],['POST','emergencies',p,report({note:'x'.repeat(40000)})],
  ['POST','emergencies',p,report({note:'x'.repeat(140000)})],['POST','emergencies',p,report({note:'a\0b'})],
  ['POST',path+'/location',p,{landmark:'x'.repeat(121),at:iso()}],['POST',path+'/answers',p,{awake:true,at:iso()}],
  ['PUT','me/profile',p,{...owner,allergies:[{}]}],['PUT','me/profile',p,{...owner,notes:'a\0b'}],
  ['PUT','hospital/beds',h,{bed:'er',total:[],occupied:1,reserve:0}],['PUT','hospital/rules',h,{need:'icu',keep:'3'}],
  ['POST','hospital/disaster',h,{...on,on:'false'}],['POST','referrals',h,{...transfer,targets:'not an array'}],
  ['POST',ref+'/answer',j,{yes:'true'}],['POST','sim/burst',c,{count:null}],['POST',path+'/note',c,{text:'a'.repeat(8000)}]
 ]
 for(const [m,url,u,bod] of invalid){
  const r=await call(m,'/api/'+url,u.token,bod)
  T('bad input '+url.split('/').at(-1),[400,413].includes(r.s)&&typeof r.error==='string'&&r.error.length<160,r.s)
 }
 const deadline=Date.parse(dead.checkUntil)
 while(Date.now()<deadline+3000){
  if((await state(c)).emergencies.find(x=>x.id===dead.id)?.status==='open')break
  await wait(300)
 }
 T('dead phone opens on server after restart',(await state(c)).emergencies.find(x=>x.id===dead.id)?.status==='open')
 await load([...phones,...await many(200,device)])
}
try{await main()}catch(e){T('run',false,e.stack)}
finally{clearTimeout(timeout);await env.close();console.log(ok+' ok, '+bad+' failed in '+((performance.now()-start)/1000).toFixed(1)+' s');process.exitCode=bad?1:0}

async function auth({p,stranger,c,h,j,k,other,expired,stale,path,ref,req,prompt,media,conn,share,H,J,K,transfer}){
 // Each entry is a protected method and path. Use another phone on owner-only calls,
 // another hospital on recipient calls, and a different role on account-local actions.
 const blood=await api('blood-requests',h,{group:'A+',component:'plasma',bags:1,neededBy:iso(60000),urgency:2,targets:[J]})
 const connection='connections/'+conn.connection.id
 const rows=[]
 function add(user,method,prefix,paths){
  for(const op of paths.split(' '))rows.push([method,prefix+op,user])
 }
 add(c,'GET','','me/profile')
 add(c,'PUT','','me/profile')
 add(c,'POST','','emergencies')
 add(stranger,'GET','',path+' media/'+media)
 add(stranger,'POST',path+'/','ok send-now safe going location answers dangers media ring/heard prompts/'+prompt+'/reply family-link')
 add(other,'GET',path+'/','route')
 add(other,'POST',path+'/','ring prompts arrived nobody-there ask-hospitals leave add-patient')
 add(p,'POST',path+'/','seen respond ready assign note close locate-link')
 add(p,'POST','','unit control/emergency referrals blood-requests hospital/casualties hospital/disaster signals/test sms/simulate sim sim/burst sim/reset connections share')
 add(p,'PUT','hospital/','beds rules kit flow on-call casualties/'+randomUUID()+' blood info')
 add(p,'PUT','','oversight/reserve-limit')
 add(j,'GET',ref+'/','slip')
 add(j,'POST',ref+'/','bring-to police prep outcome depart cancel arrived')
 add(p,'POST',ref+'/','answer')
 add(k,'POST','blood-requests/'+blood.id+'/','answer sent received cancel')
 add(p,'GET','','connections '+connection+'/messages')
 add(p,'PATCH','',connection)
 add(p,'POST',connection+'/','new-key test messages/'+randomUUID()+'/retry import')
 add(p,'POST','','imports/'+randomUUID()+'/undo')
 add(p,'DELETE','','share/'+share)
 const bodies={location:{...point,at:iso()},answers:{awake:'yes',at:iso()},dangers:{tags:['fire']},
  reply:{answer:'yes'},ring:{on:true},prompts:{card:'see_ambulance'},'ask-hospitals':transfer,leave:{hospitalId:H},
  police:{yes:false},prep:{done:[]},outcome:{text:'test'},'bring-to':{spot:'resus'},answer:{yes:true},import:{what:'units',csv:'label',dryRun:true}}
 const forged=randomUUID()
 for(const [name,token] of [['forged',forged],['expired',expired.token],['other account',null]]){
  const errors=[]
  for(const [method,url,u] of rows){
   const r=await call(method,'/api/'+url,token??u.token,method==='GET'||method==='DELETE'?undefined:bodies[url.split('/').at(-1)]??{})
   if(!denied(r)||token&&r.s!==401)errors.push(method+' '+url.split('/').at(-1)+' '+r.s)
  }
  for(const url of ['state','stream']){
   const r=await call('GET','/api/'+url,token??stranger.token)
   if(token?r.s!==401:r.s!==200||url==='state'&&r.me?.id!==stranger.me.id)errors.push(url)
  }
  T(name+' on '+(rows.length+2)+' session routes',errors.length===0,errors.join(', '))
 }
 const peer=await api('me/profile',stranger)
 T('peer profile and state scoped to peer',peer.allergies.length===0&&!(await state(stranger)).emergencies.some(x=>path.endsWith(x.id)))
 for(const [name,tokens] of Object.entries({forged:{},expired:stale,unrelated:{share:p.token,locate:share,family:share}})){
  const results=[]
  for(const kind of ['share','locate','family']){
   const base='/api/'+kind+'/'+(tokens[kind]??forged)
   results.push(await call('GET',base))
   if(kind!=='share')results.push(await call('POST',base+(kind==='family'?'/safe':''),null,{...point,at:iso()}))
  }
  T(name+' on 5 link routes',results.every(denied))
 }
 const revoked=await api('connections',c,{name:'old',scopes:['signals']})
 const peerKey=(await api('connections/'+revoked.connection.id+'/new-key',c,{})).key
 const methods=[['GET','health'],['GET','changes'],['POST','emergencies'],['PATCH',path],
  ['POST',path+'/respond'],['POST',path+'/status'],['PUT','units/test'],
  ...['nearby','requests','requests/'+req+'/answer','beds','services/general','status','ready/'+path.split('/')[1]].map((x,i)=>[i<2?'GET':i===2||i===6?'POST':'PUT','hospitals/'+H+'/'+x])]
 for(const [name,key] of [['forged',forged],['revoked',revoked.key],['other partner',peerKey]]){
  const errors=[]
  for(const [m,url] of methods){
   const r=await call(m,'/v1/'+url,null,m==='GET'?undefined:{},{'x-zimma-key':key})
   const allowed=key===peerKey&&(url==='health'||url==='changes')
   if(allowed?r.s!==200||(url==='health'?r.partner!=='old':r.items.length!==0):r.s!==(key===peerKey?403:401))errors.push(url.split('/').at(-1)+' '+r.s)
  }
  T(name+' on '+methods.length+' partner routes',!errors.length,errors.join(', '))
 }
 const sms={event:'sms:received',payload:{sender:'fixture',message:'fixture'}}
 for(const mode of ['forged','expired','unrelated']){
  const time=String(Math.floor(Date.now()/1000)-(mode==='expired'?600:0))
  const sig=mode==='expired'?createHmac('sha256','test-only').update(JSON.stringify(sms)+time).digest('hex'):mode==='forged'?forged:p.token
  T(mode+' SMS credentials',(await call('POST','/api/sms/inbound',p.token,sms,{'x-timestamp':time,'x-signature':sig})).s===401)
 }
 // Public endpoints do not confer staff authority from a supplied bearer.
 for(const token of [forged,expired.token,p.token]){
  const info=await Promise.all(['config','health','accounts','places'].map(x=>call('GET','/api/'+x,token)))
  const login=await call('POST','/api/login',token,{account:'control',pin:'invalid'})
  const phone=await call('POST','/api/device',token,{deviceId:randomUUID()})
  T('public routes and login boundaries',info.every(r=>r.s===200)&&login.s===401&&phone.me?.role==='person'&&phone.me.id!==p.me.id)
 }
}
