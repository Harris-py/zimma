import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Connection,Message} from '../../shared/types.ts'
import {center,database} from '../src/db.ts'
import {sign} from '../src/deliver.ts'
import {iso,blank} from '../src/view.ts'
import {due,hook,start} from './help.ts'

const ago=(sec:number)=>new Date(Date.now()-sec*1000).toISOString()
test('partner connections',async t=>{
 const api=await start()
 t.after(()=>api.app.close())
 const {call,req,v1,unit,feed,state,create,partner,db,links}=api
 const c=(await api.login('control')).token
 const crew=await api.login('amb1')
 const person=await api.device()
 await call('me/profile',person,{...blank,name:'NAMESECRET',phone:'PHONESECRET',notes:'NOTESECRET',blood:'O-',allergies:['Peanuts'],conditions:['CONDITIONSECRET'],share:true},'PUT')
 const [a,b]=[await partner(c,'Alpha'),await partner(c,'Beta')]
 const report=(external_id:string,o:object={})=>({external_id,kind:'crash',lat:31.61234,lng:74.41234,happened_at:iso(),consent:true,...o})
 const respond=(p:typeof a,id:string,unit_external_id:string,yes=true,at=iso())=>v1(p,'POST','emergencies/'+id+'/respond',{unit_external_id,yes,at})
 const status=(p:typeof a,id:string,unit_external_id:string,s:string)=>v1(p,'POST','emergencies/'+id+'/status',{unit_external_id,status:s,at:iso()})
 const messages=(p:typeof a)=>call<Message[]>('connections/'+p.id+'/messages',c)

 await t.test('1 keys: shown once, stored hashed, wrong ones refused, new key replaces old',async()=>{
  assert.equal((await v1({key:'zk_wrong'},'GET','health')).http,401)
  assert.equal((await v1(a,'GET','health')).partner,'Alpha')
  const stored=JSON.stringify(await db.query('select * from connections'))+JSON.stringify(await call('connections',c))
  assert.ok(!stored.includes(a.key))
  assert.ok(!JSON.stringify(await call('connections',c)).includes(a.secret))
  const temp=await partner(c,'Temp'),fresh=await call<{key:string;secret:string}>('connections/'+temp.id+'/new-key',c,{})
  assert.equal((await v1(temp,'GET','health')).http,401)
  assert.equal((await v1(fresh,'GET','health')).http,200)
  assert.notEqual(fresh.secret,temp.secret)
  assert.equal((await req('connections',crew.token)).statusCode,403)
 })
 await t.test('2 sending the same emergency again makes one record',async()=>{
  const all=await Promise.all([1,2,3].map(()=>v1(a,'POST','emergencies',report('DD-0042-x1'))))
  assert.deepEqual(all.map(r=>r.http).sort(),[200,200,201])
  assert.equal(new Set(all.map(r=>r.zimma_id)).size,1)
  assert.equal((await db.query('select 1 from incidents where connection_id=$1',[a.id])).length,1)
  assert.deepEqual((await state(c)).emergencies.find(e=>e.id===all[0].zimma_id)?.partner,{name:'Alpha',theirId:'DD-0042-x1'})
  // The same id from another partner is another emergency.
  const other=await v1(b,'POST','emergencies',report('DD-0042-x1',{lat:31.65}))
  assert.notEqual(other.zimma_id,all[0].zimma_id)
 })
 await t.test('3 no loops: a partner never gets its own change back',async()=>{
  const mine=await feed(a),theirs=await feed(b)
  const ids=(l:typeof mine)=>l.filter(x=>x.type==='emergency.opened').map(x=>x.data.external_id)
  assert.deepEqual(ids(mine),[undefined])
  assert.deepEqual(ids(theirs),[undefined])
  assert.notEqual(mine[0].data.zimma_id,theirs[0].data.zimma_id)
  assert.equal(theirs[0].data.exact,false)
  assert.equal(theirs[0].data.lat,31.61)
 })
 // Only the units in this test are on duty, so our crew is always among the nearest three.
 await db.query('update units set on_duty=false')
 await t.test('4 two partners and our own unit accept at once: exactly one yes',async()=>{
  await Promise.all([unit(a,'A1'),unit(b,'B1')])
  await call('unit',crew.token,{onDuty:true,lat:center.lat,lng:center.lng})
  for(let n=0;n<3;n++){
   const e=await create(person)
   const r=await Promise.all([respond(a,e.id,'A1'),respond(b,e.id,'B1'),call<{result:string}>('emergencies/'+e.id+'/respond',crew.token,{yes:true})])
   assert.deepEqual(r.map(x=>x.result).sort(),['accepted','closed','closed'])
   await call('emergencies/'+e.id+'/close',c,{reason:'Test over'})
  }
 })
 let held=''
 await t.test('5 after a yes: exact place, blood and allergies follow, and a repeated yes is still yes',async()=>{
  const from=(await feed(a)).at(-1)!.seq,e=await create(person)
  held=e.id
  const at=iso()
  assert.equal((await respond(a,e.id,'A1',true,at)).result,'accepted')
  assert.equal((await respond(a,e.id,'A1',true,at)).result,'accepted')
  assert.equal((await respond(a,e.id,'A1')).result,'accepted')
  assert.equal((await respond(b,e.id,'B1')).result,'closed')
  const news=await feed(a,from)
  assert.deepEqual(news.map(x=>x.type).filter(x=>x!=='unit.moved'),['emergency.opened','emergency.updated'])
  const last=news.findLast(x=>x.type==='emergency.updated')!.data
  assert.deepEqual([last.lat,last.lng,last.exact],[e.lat,e.lng,true])
  assert.deepEqual(last.patient,{blood:'O-',allergies:['Peanuts']})
  assert.equal(last.unit.external_id,'A1')
  assert.equal((await db.query("select 1 from timeline where incident_id=$1 and body='Ambulance assigned.'",[e.id])).length,1)
 })
 await t.test('6 done closes it, only after arrived, only by the unit that holds it, and repeats are ok',async()=>{
  assert.equal((await status(a,held,'A1','done')).http,409)
  assert.equal((await status(b,held,'B1','arrived')).http,409)
  assert.equal((await status(a,held,'A1','arrived')).result,'ok')
  assert.equal((await status(a,held,'A1','arrived')).result,'ok')
  assert.equal((await status(b,held,'B1','done')).http,409)
  assert.equal((await status(a,held,'A1','done')).result,'ok')
  assert.equal((await status(a,held,'A1','done')).result,'ok')
  const e=await call('emergencies/'+held,person)
  assert.equal(e.status,'closed')
  assert.equal(e.log.filter(l=>l.text==='Closed by Alpha crew').length,1)
  assert.equal((await state(c)).units.find(u=>u.partner==='Alpha')?.busy,false)
  assert.deepEqual((await feed(b)).filter(x=>x.data.zimma_id===held&&x.type!=='unit.moved').map(x=>x.type),['emergency.opened','unit.accepted','unit.arrived','emergency.closed'])
 })
 await t.test('7 old news is ignored, news from the future is refused',async()=>{
  const where=async()=>(await db.query<{lat:number}>("select lat from units where external_id='B1'"))[0].lat
  await unit(b,'B1',{lat:31.5,at:iso()})
  assert.deepEqual((await unit(b,'B1',{lat:31.9,at:ago(30)})).result,'stale')
  assert.equal(await where(),31.5)
  assert.equal((await unit(b,'B1',{at:ago(-180)})).http,400)
  const e=await v1(b,'POST','emergencies',report('b-2',{lat:31.7,happened_at:ago(60)}))
  const patch=(p:typeof a,o:object)=>v1(p,'PATCH','emergencies/'+e.zimma_id,o)
  assert.equal((await patch(b,{at:ago(20),lat:31.71,lng:74.4})).result,'ok')
  assert.equal((await patch(b,{at:ago(40),lat:31.99,lng:74.4})).result,'stale')
  assert.equal((await db.query<{lat:number}>('select lat from incidents where id=$1',[e.zimma_id]))[0].lat,31.71)
  assert.equal((await patch(a,{at:iso(),note:'x'})).http,403)
  assert.equal((await v1(b,'POST','emergencies',report('b-3',{happened_at:ago(-180)}))).http,400)
 })
 await t.test('8 transport units are never sent, by anyone',async()=>{
  await unit(b,'T1',{kind:'transport'})
  const e=await create(person)
  assert.equal((await respond(b,e.id,'T1')).http,409)
  const s=await state(c),van=s.units.find(u=>u.kind==='transport'&&u.partner)!
  assert.equal((await req('emergencies/'+e.id+'/assign',c,{unitId:van.id})).statusCode,409)
  await call('emergencies/'+e.id+'/close',c,{reason:'Test over'})
 })
 await t.test('9 checks that are still running are invisible to partners',async()=>{
  const e=await create(person,{kind:'fall'})
  assert.equal((await respond(a,e.id,'A1')).http,404)
  assert.ok(!JSON.stringify([await feed(a),await feed(b)]).includes(e.id))
  await call('emergencies/'+e.id+'/ok',person,{})
  assert.ok(!JSON.stringify(await feed(b)).includes(e.id))
 })
 await t.test('10 hospital status: only a tied hospital, and others see only the word',async()=>{
  const h=(await state(c)).hospitals[0],put=(p:typeof a,s:string,at=iso())=>v1(p,'PUT','hospitals/'+h.id+'/status',{status:s,at})
  assert.equal((await put(a,'call_first')).http,403)
  await call('connections/'+a.id,c,{hospitalIds:[h.id]},'PATCH')
  const flip=h.status==='call_first'?'can_be_asked':'call_first'
  assert.equal((await put(a,flip)).result,'ok')
  assert.equal((await put(a,h.status,ago(60))).result,'stale')
  await api.tick()
  const now=(await state(c)).hospitals.find(x=>x.id===h.id)!
  assert.deepEqual([now.status,now.partner],[flip,'Alpha'])
  const seen=(await feed(b)).filter(x=>x.type==='hospital.status')
  assert.deepEqual(seen.map(x=>x.data),[{hospital:{id:h.id,name:h.name},status:flip}])
  assert.equal((await feed(a)).filter(x=>x.type==='hospital.status').length,0)
 })
 await t.test('11 off blocks calls at once, on again loses nothing',async()=>{
  const last=(await feed(a)).at(-1)!.seq
  await call('connections/'+a.id,c,{on:false},'PATCH')
  assert.equal((await unit(a,'A1')).http,403)
  assert.equal((await v1(a,'GET','changes')).http,403)
  assert.equal((await v1(a,'GET','health')).on,false)
  const e=await create(person)
  await call('connections/'+a.id,c,{on:true},'PATCH')
  assert.deepEqual((await feed(a,last)).filter(x=>x.type==='emergency.opened').map(x=>x.data.zimma_id),[e.id])
  assert.ok((await messages(a)).some(m=>m.status==='refused'&&m.error==='This connection is off.'))
  await call('emergencies/'+e.id+'/close',c,{reason:'Test over'})
 })
 await t.test('12 scopes limit what a partner may do and see',async()=>{
  const p=await partner(c,'Units only',{scopes:['units']})
  assert.equal((await v1(p,'POST','emergencies',report('no'))).http,403)
  const e=await create(person)
  assert.ok(!(await feed(p)).some(x=>x.type.startsWith('emergency')))
  await call('emergencies/'+e.id+'/close',c,{reason:'Test over'})
 })
 await t.test('13 we poll them: same code, each item once, bad items skipped, only listed paths',async()=>{
  const far=await hook()
  t.after(far.close)
  const p=await partner(c,'Pulled',{pullUrl:far.url+'/out?team=1'})
  far.o.pull={next:4,items:[
   {seq:1,method:'POST',path:'/v1/emergencies',body:report('p-1',{lat:31.8})},
   {seq:2,method:'POST',path:'/api/sim/reset',body:{}},
   {seq:3,method:'POST',path:'/v1/emergencies',body:{external_id:'broken'}},
   {seq:4,method:'PUT',path:'/v1/units/P1',body:{label:'P1',kind:'ambulance',lat:31.5,lng:74.3,state:'free',at:iso()}}]}
  await links.run(true);await links.run(true)
  assert.equal(far.o.asked[0],'/out?team=1&after=0')
  assert.equal(far.o.asked.at(-1),'/out?team=1&after=4')
  assert.equal((await db.query('select 1 from incidents where connection_id=$1',[p.id])).length,1)
  assert.equal((await db.query('select 1 from units where connection_id=$1',[p.id])).length,1)
  assert.deepEqual((await messages(p)).filter(m=>m.direction==='in').map(m=>m.status).sort(),['ok','ok','refused','refused'])
  assert.deepEqual(await call('connections/'+p.id+'/test',c,{}),{ok:true})
 })
 await t.test('14 nothing private in any feed or log',async()=>{
  const h=await api.login('hosp1')
  await call('hospital/beds',h.token,{bed:'er',total:89241,reserve:77731,occupied:8920},'PUT')
  await call('hospital/blood',h.token,{group:'B+',bags:79991},'PUT')
  const e=await create(person,{note:'NOTESECRET'})
  await call('emergencies/'+e.id+'/respond',crew.token,{yes:true})
  await call('emergencies/'+e.id+'/arrived',crew.token,{})
  const asked=await call('emergencies/'+e.id+'/ask-hospitals',crew.token,{needs:['general'],urgency:1,age:'adult',note:'NOTESECRET',treatment:'TREATSECRET',targets:[h.me.hospitalId]})
  await call('referrals/'+asked.requestId+'/answer',h.token,{yes:false,reason:'REFUSALSECRET'})
  await api.tick()
  const everything=await db.query<{data:object;connection_id:string}>('select connection_id,data from changes')
  const json=JSON.stringify(everything)+JSON.stringify(await Promise.all([a,b].map(messages)))
  // Random record ids and codes can hold "8920" by chance. They are not a leak.
  const read=json.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|\b[0-9A-F]{8}\b/g,'')
  assert.doesNotMatch(read,/SECRET|89241|77731|8920|79991|"(reserve|occupied|held|usable|bags|beds|note|profile|media|phone|reason)":/)
  // Exact places and patients only where that partner's unit had accepted.
  for(const x of everything){
   const d=x.data as {exact?:boolean;patient?:object;lat?:number}
   if(d.exact===false)assert.ok(!d.patient&&d.lat===+d.lat!.toFixed(2))
   if(d.patient)assert.equal(x.connection_id,a.id)
  }
  await call('emergencies/'+e.id+'/close',c,{reason:'Test over'})
 })
 await t.test('15 limits: 120 calls and separately 600 unit updates a minute, with Retry-After',async()=>{
  const p=await partner(c,'Busy')
  let r:Record<string,any>={}
  for(let n=0;n<121;n++)r=await v1(p,'GET','health')
  assert.equal(r.http,429)
  assert.ok(+r.headers['retry-after']>=1&&+r.headers['retry-after']<=60)
  assert.equal((await unit(p,'U1')).http,200)
  const rest=await Promise.all(Array.from({length:600},()=>v1(p,'PUT','units/U1',{})))
  assert.equal(rest.filter(x=>x.http===429).length,1)
 })
 await t.test('16 simulated emergencies are labelled, and a reset closes them for partners',async()=>{
  await call('sim/burst',c,{count:2})
  const opened=(await feed(b)).filter(x=>x.type==='emergency.opened'&&x.data.sim)
  assert.equal(opened.length,2)
  await call('sim/reset',c,{})
  const ended=(await feed(b)).filter(x=>x.type==='emergency.closed'&&x.data.sim).map(x=>x.data.zimma_id)
  assert.deepEqual(ended.sort(),opened.map(x=>x.data.zimma_id).sort())
 })
})

test('webhooks',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'zimma-hook-'))
 const far=await hook()
 t.after(async()=>{far.close();await rm(dir,{recursive:true,force:true})})
 let api=await start({db:await database(undefined,dir)})
 const c=(await api.login('control')).token,person=await api.device()
 const p=await api.partner(c,'Hooked',{webhookUrl:far.url+'/in'})
 const settle=async()=>{await due(api);await api.links.run()}
 const seqs=()=>far.got.map(x=>x.body.seq)
 const info=async()=>(await api.call<Connection[]>('connections',c)).find(x=>x.id===p.id)!

 await t.test('17 signature: fixed vector, and every message is signed over the exact bytes',async()=>{
  // openssl: printf '1766500000.{"seq":1}' | openssl dgst -sha256 -hmac FAKE_dev_only_signing_secret
  assert.equal(sign('FAKE_dev_only_signing_secret','1766500000','{"seq":1}'),'v1=6ff95ee3548323ddb3dae06462f682a6e792e2379836daae5b4952b197b7dd70')
  assert.deepEqual(await api.call('connections/'+p.id+'/test',c,{}),{ok:true})
  const m=far.got[0]
  assert.equal(m.body.type,'test')
  const time=String(m.headers['x-zimma-time'])
  assert.equal(m.headers['x-zimma-signature'],sign(p.secret,time,m.raw))
  for(const bad of [sign(p.secret,time,m.raw+' '),sign(p.secret,time+'1',m.raw),sign(p.key,time,m.raw)])
   assert.notEqual(m.headers['x-zimma-signature'],bad)
 })
 await t.test('18 down and back: catches up in order, none lost, none doubled, also across a restart',async()=>{
  far.o.status=503
  await api.create(person);await api.create(person)
  await settle();await settle()
  const [head]=await api.db.query<{id:string;tries:number}>("select id,tries from changes where state<>'ok' order by seq limit 1")
  assert.equal(head.tries,2)
  assert.equal(far.got.length,1)
  await api.app.close()
  api=await start({db:await database(undefined,dir)})
  await api.create(person)
  far.o.status=200
  assert.equal((await info()).waiting,3)
  await settle();await settle()
  assert.deepEqual(seqs(),[1,2,3,4])
  assert.equal(far.got[1].headers['x-zimma-id'],head.id)
  assert.equal(new Set(far.got.map(x=>x.headers['x-zimma-id'])).size,4)
 })
 await t.test('19 after 5 retries a message is failed, the rest go on, and Retry or the feed brings it back',async()=>{
  far.o.status=500
  await api.create(person);await api.create(person)
  for(let n=0;n<8;n++)await settle()
  let now=await info()
  assert.deepEqual([now.failed,now.waiting],[1,1])
  far.o.status=200
  await settle()
  assert.deepEqual(seqs(),[1,2,3,4,6])   // the gap tells them that 5 is missing
  assert.ok((await api.feed(p,4)).some(x=>x.seq===5))
  assert.equal((await info()).failed,1)
  const failed=(await api.call<Message[]>('connections/'+p.id+'/messages',c)).find(m=>m.status==='failed')!
  assert.equal(failed.tries,6)
  assert.equal(failed.error,'They answered 500.')
  await api.call('connections/'+p.id+'/messages/'+failed.id+'/retry',c,{})
  await api.links.run()
  assert.deepEqual(seqs(),[1,2,3,4,6,5])
  now=await info()
  assert.deepEqual([now.failed,now.waiting,now.out],[0,0,6])
  // Without Retry: reading past it in the feed clears it too.
  far.o.status=500
  await api.create(person)
  for(let n=0;n<8;n++)await settle()
  assert.equal((await info()).failed,1)
  assert.equal((await api.feed(p,6))[0].seq,7)
  await api.feed(p,7)
  assert.equal((await info()).failed,0)
  far.o.status=200
 })
 await t.test('20 off stops webhooks at once, on resumes from the saved place',async()=>{
  await api.call('connections/'+p.id,c,{on:false},'PATCH')
  await api.create(person)
  await settle()
  assert.deepEqual(seqs(),[1,2,3,4,6,5])
  await api.call('connections/'+p.id,c,{on:true},'PATCH')
  await settle()
  assert.deepEqual(seqs(),[1,2,3,4,6,5,8])
 })
 await t.test('21 redirects are not followed',async()=>{
  far.o.status=302;far.o.location=far.url+'/elsewhere'
  const r=await api.call<{ok:boolean;error:string}>('connections/'+p.id+'/test',c,{})
  assert.deepEqual(r,{ok:false,error:'They answered 302.'})
  assert.equal(far.got.length,7)
 })
 await api.app.close()
})
