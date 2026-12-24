import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import type {ServerResponse} from 'node:http'
import type {Referral,State} from '../../shared/types.ts'
import {bloodShare,groups} from '../src/db.ts'
import {address,isPrivate,reach} from '../src/reach.ts'
import {localBus,streams} from '../src/stream.ts'
import {blank,iso} from '../src/view.ts'
import {csv} from '../src/links.ts'
import {phone} from '../src/outbox.ts'
import {placeName} from '../src/place.ts'
import {readFileSync} from 'node:fs'
import {start} from './help.ts'

test('referrals, links, imports and fixes',async t=>{
 const api=await start({demoPartner:{key:'zk_FAKE_dev_only_demo_dispatch',secret:'FAKE_dev_only_signing_secret'}})
 t.after(()=>api.app.close())
 const {call,req,state,create,db}=api
 const [c,crew,h,j,k]=await Promise.all(['control','amb1','hosp1','hosp2','hosp3'].map(api.login))
 const person=await api.device(),stranger=await api.device()
 const transfer={needs:['general'],urgency:1,age:'adult',note:'Note',reason:'Reason',treatment:'Oxygen',blood:'B+',targets:[j.me.hospitalId,k.me.hospitalId],
  gate:'stable',condition:'Awake',tests:'CT done',familyAgrees:true,escort:'nurse'}
 const mine=async(who:typeof h,id:string)=>(await state(who.token)).referrals!.find(r=>r.id===id)!

 await t.test('22 a hospital cannot send a patient away without a reason and a treatment',async()=>{
  for(const bad of [{gate:undefined},{treatment:''},{treatment:'  '},{gate:'busy'}])
   assert.equal((await req('referrals',h.token,{...transfer,...bad})).statusCode,400,JSON.stringify(bad))
 })
 await t.test('23 prep only for the receiving hospital, outcome only after arrival and only for the sender',async()=>{
  const r=await call<Referral>('referrals',h.token,transfer),path='referrals/'+r.id
  assert.deepEqual([r.gate,r.condition,r.tests,r.familyAgrees,r.escort],['stable','Awake','CT done',true,'nurse'])
  assert.equal((await req(path+'/prep',j.token,{done:['blood']})).statusCode,409)
  await call(path+'/answer',j.token,{yes:true,confirmedBy:'Dr'})
  assert.deepEqual((await call<Referral>(path+'/prep',j.token,{done:['blood','theatre']})).prep,['blood','theatre'])
  assert.equal((await mine(h,r.id)).prep,undefined)
  assert.equal((await mine(k,r.id)).prep,undefined)
  assert.equal((await req(path+'/outcome',j.token,{text:'Early'})).statusCode,409)
  await call(path+'/depart',h.token,{})
  await call(path+'/arrived',j.token,{})
  assert.equal((await req(path+'/outcome',k.token,{text:'Not mine'})).statusCode,409)
  await call(path+'/outcome',j.token,{text:'OUTCOMETEXT'})
  assert.equal((await mine(h,r.id)).outcome,'OUTCOMETEXT')
  assert.equal((await mine(k,r.id)).outcome,undefined)
  assert.ok((await mine(h,r.id)).arrivedAt)
 })
 await t.test('24 a hospital cannot tell that the others refused',async()=>{
  const r=await call<Referral>('referrals',h.token,transfer)
  await call('referrals/'+r.id+'/answer',j.token,{yes:false,reason:'REFUSALSECRET'})
  await call('referrals/'+r.id+'/answer',k.token,{yes:false,reason:'Full'})
  assert.equal((await mine(h,r.id)).status,'escalated')
  assert.equal((await mine(k,r.id)).status,'open')
  for(const x of [k,c,crew])assert.ok(!JSON.stringify(await state(x.token)).includes('REFUSALSECRET'))
 })
 await t.test('25 rosters: others see team names, never people',async()=>{
  const own=await call<NonNullable<State['own']>>('hospital/info',h.token,{roster:[{team:'heart',name:'ROSTERNAME',onDuty:true},{team:'brain',name:'ROSTERNAME',onDuty:false}]},'PUT')
  assert.equal(own.roster.length,2)
  for(const x of [c.token,crew.token,j.token,person]){
   const s=await state(x)
   assert.deepEqual(s.hospitals.find(f=>f.id===h.me.hospitalId)!.teams,['heart'])
   assert.ok(!JSON.stringify(s).includes('ROSTERNAME'))
  }
 })
 await t.test('26 family page: no medical facts, "safe" is only a flag, ends after 24 hours',async()=>{
  await call('me/profile',person,{...blank,name:'NAMESECRET',blood:'B+',allergies:['ALLERGYSECRET'],share:true},'PUT')
  const e=await create(person,{note:'NOTESECRET'})
  assert.equal((await req('emergencies/'+e.id+'/family-link',stranger,{})).statusCode,404)
  const {url}=await call<{url:string}>('emergencies/'+e.id+'/family-link',person,{}),path='family/'+url.split('family=')[1]
  await call('emergencies/'+e.id+'/respond',crew.token,{yes:true})
  const page=await call<Record<string,any>>(path)
  assert.deepEqual(Object.keys(page).sort(),['code','status','unit','updatedAt'])
  assert.deepEqual(Object.keys(page.unit).sort(),['etaMin','label'])
  assert.doesNotMatch(JSON.stringify(page),/SECRET|B\+/)
  await call(path+'/safe','',{})
  const now=(await state(c.token)).emergencies.find(x=>x.id===e.id)!
  assert.equal(now.status,'assigned')
  assert.equal(now.saysSafe?.by,'family')
  assert.ok(now.needsHuman)
  await call('emergencies/'+e.id+'/close',c.token,{reason:'Phoned them'})
  assert.equal((await call(path)).status,'closed')
  assert.equal((await req(path+'/safe','',{})).statusCode,409)
  // 27 the crew and an outsider lose the private parts when it is over
  assert.ok(!JSON.stringify(await state(crew.token)).includes('SECRET'))
  await db.query("update incidents set closed_at=now()-interval '25 hours' where id=$1",[e.id])
  assert.equal((await req(path)).statusCode,404)
  assert.equal((await req('family/guess')).statusCode,404)
 })
 await t.test('28 shared screen: rounded, no private fields, ends on time or when removed',async()=>{
  const e=await create(person,{note:'NOTESECRET'})
  const link=await call<{url:string;expiresAt:string}>('share',c.token,{hours:2}),token=link.url.split('share=')[1]
  assert.ok(Math.abs(Date.parse(link.expiresAt)-Date.now()-7200000)<60000)
  const page=await call<Record<string,any>>('share/'+token)
  const row=page.emergencies.find((x:any)=>x.code===e.code)
  assert.deepEqual(Object.keys(row).sort(),['code','kind','lat','lng','status'])
  assert.equal(row.lat,+e.lat.toFixed(2))
  assert.ok(page.units.every((u:any)=>u.lat===+u.lat.toFixed(2)&&u.kind))
  assert.doesNotMatch(JSON.stringify(page),/SECRET|ROSTERNAME|REFUSAL|"(reserve|occupied|held|usable|bags|beds|note|profile|media|phone|id|reason)":(?!"[0-9a-f-]{36}")/)
  assert.equal((await req('share',crew.token,{hours:1})).statusCode,403)
  assert.equal((await req('share',c.token,{hours:25})).statusCode,400)
  assert.equal((await req('share/'+token,crew.token,undefined,'DELETE')).statusCode,403)
  await call('share/'+token,c.token,undefined,'DELETE')
  assert.equal((await req('share/'+token)).statusCode,404)
  const old=(await call<{url:string}>('share',c.token,{hours:1})).url.split('share=')[1]
  await db.query("update share_links set expires=now()-interval '1 second'")
  assert.equal((await req('share/'+old)).statusCode,404)
  await call('emergencies/'+e.id+'/close',c.token,{reason:'Test over'})
 })
 await t.test('29 import: a dry run writes nothing, undo removes only its own rows',async()=>{
  const p=await api.partner(c.token,'Files'),path='connections/'+p.id+'/import'
  const counts=async()=>(await db.query(`select (select count(*) from units) u,(select count(*) from incidents) i,(select count(*) from imports) m,
   (select count(*) from accounts) a,(select count(*) from partner_ids) p,(select count(*) from offers) o,(select count(*) from changes) c,(select count(*) from auth.users) s`))[0]
  const before=await counts()
  const file='external_id,label,kind,lat,lng\nU1,"Van, one",ambulance,31.5,74.3\nU2,Van two,rocket,31.5,74.3\nU3,Van three,transport,31.6,74.4\nU1,Again,ambulance,31.5,74.3\n'
  const send=(what:string,text:string,dryRun:boolean)=>call<{rows:number;ok:number;errors:{row:number;error:string}[];importId?:string}>(path,c.token,{what,csv:text,dryRun})
  const dry=await send('units',file,true)
  assert.deepEqual([dry.rows,dry.ok,dry.errors.map(e=>e.row),dry.importId],[4,2,[3,5],undefined])
  assert.deepEqual(await counts(),before)
  await api.unit(p,'OWN')
  const middle=await counts()
  const real=await send('units',file,false)
  assert.equal(real.ok,2)
  assert.ok((await state(c.token)).units.some(u=>u.label==='Van, one'))
  const past=await send('past_emergencies',`external_id,kind,lat,lng,happened_at\nE1,crash,31.5,74.3,${new Date(Date.now()-3600000).toISOString()}\nE2,ill,31.5,74.3,2099-01-01T00:00:00Z`,false)
  assert.deepEqual([past.ok,past.errors.map(e=>e.row)],[1,[3]])
  assert.equal((await db.query('select 1 from offers o join incidents i on i.id=o.incident_id where i.import_id is not null')).length,0)
  assert.equal((await db.query('select 1 from changes where data->>\'zimma_id\' in (select id::text from incidents where import_id is not null)')).length,0)
  assert.deepEqual(await call('imports/'+real.importId+'/undo',c.token,{}),{removed:2})
  assert.deepEqual(await call('imports/'+past.importId+'/undo',c.token,{}),{removed:1})
  assert.equal((await req('imports/'+real.importId+'/undo',c.token,{})).statusCode,404)
  const {m:_m,a:_a,s:_s,...after}=await counts(),{m:_n,a:_b,s:_t,...was}=middle   // the import owner account stays
  assert.deepEqual(after,was)
  assert.ok((await state(c.token)).units.some(u=>u.partner==='Files'))
  assert.deepEqual(csv('\uFEFFa,b\r\n"x ""y""\nz",2'),[['a','b'],['x "y"\nz','2']])
 })
 await t.test('30 web addresses: no private networks in production, checked again when connecting',async()=>{
  for(const url of ['http://127.0.0.1/','http://localhost:80','http://[::1]/','http://10.1.2.3','http://192.168.1.4','http://172.20.0.1','http://169.254.169.254/latest',
   'http://0x7f.1/','http://2130706433/','http://0.0.0.0','http://[::ffff:127.0.0.1]/','http://[fd00::1]/','http://router.local','http://db','http://localhost./'])
   assert.throws(()=>address(url,true),/private network/,url)
  for(const url of ['ftp://example.com','file:///etc/passwd','javascript:alert(1)','nothing','http://user:pass@example.com'])
   assert.throws(()=>address(url,false),Error,url)
  assert.equal(address('https://example.com/hook',true).hostname,'example.com')
  assert.equal(address('http://127.0.0.1:4100/x',false).port,'4100')
  assert.ok(isPrivate('100.64.0.1')&&isPrivate('fe80::1')&&!isPrivate('8.8.8.8')&&!isPrivate('2606:4700::1111'))
  await assert.rejects(reach('http://127.0.0.1:1/',{method:'GET',production:true}),/private network/)
  assert.equal((await req('connections',c.token,{name:'Bad',scopes:['units'],webhookUrl:'ftp://x.com'})).statusCode,400)
 })
 await t.test('31 Demo Dispatch exists only outside production',async()=>{
  const r=await api.v1({key:'zk_FAKE_dev_only_demo_dispatch'},'GET','health')
  assert.deepEqual([r.partner,r.on],['Demo Dispatch',true])
 })
 await t.test('32 blood shares, unit kinds',async()=>{
  assert.ok(Math.abs(groups.filter(g=>g.endsWith('+')).reduce((n,g)=>n+bloodShare[g],0)/.99-.91)<.001)
  const s=await state(c.token)
  for(const kind of ['ambulance','motorbike','transport'])assert.ok(s.units.some(u=>u.kind===kind&&!u.partner))
 })
 await t.test('33 a phone clock in the future cannot block later positions',async()=>{
  const e=await create(person,{locationAt:new Date(Date.now()+86400000).toISOString()})
  const moved=await call('emergencies/'+e.id+'/location',person,{lat:31.7,lng:74.3,at:new Date(Date.now()+1).toISOString()})
  assert.equal(moved.lat,31.7)
 })
 await t.test('34 HELP that also says "not safe" is a call for help',async()=>{
  const r=await call<{emergencyId?:string}>('sms/simulate',c.token,{number:'03007654321',text:'HELP I am not safe 31.41,74.21'})
  assert.ok(r.emergencyId)
  assert.equal((await state(c.token)).emergencies.find(e=>e.id===r.emergencyId)!.saysSafe,undefined)
 })
 await t.test('35 emergency numbers are never texted, ordinary ones always can be',()=>{
  const blocked=['1122','15','16','115','911','112','1020','۱۱۲۲','١١٢٢','+92 1122','0092 1122','92 15','01122','042-1122','(042) 1122','+92-42-1122','0092 42 1122',
   '92 42 1020','042 115','0992 112','0992-1122','۰۴۲-۱۱۲۲','+92 (0)42 1122','0092 42 15','1.1.2.2',' 1 1 2 2 ','','hello','0300 1231122 ext 5']
  for(const n of blocked)assert.equal(phone(n),null,n)
  const allowed={'0300 1231122':'03001231122','+92 300 1234115':'+923001234115','0092 321 4567911':'00923214567911','03001234515':'03001234515','0333-1111020':'03331111020',
   '۰۳۰۰ ۱۲۳۱۱۲۲':'03001231122','042 35761122':'04235761122','+44 20 7946 0016':'+442079460016'}
  for(const [n,to] of Object.entries(allowed))assert.equal(phone(n),to,n)
 })
 await t.test('35b a photo sent twice is stored once, and clientId goes only to its creator',async()=>{
  const e=await create(person,{clientId:'CLIENTIDMARK'}),jpg=Buffer.from('ffd8ffe00000ffd9','hex')
  assert.equal(e.clientId,'CLIENTIDMARK')
  const field=(n:string,v:string)=>`--b\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`
  const send=async(token:string,id?:string)=>{
   const r=await api.app.inject({method:'POST',url:'/api/emergencies/'+e.id+'/media',headers:{authorization:'Bearer '+token,'content-type':'multipart/form-data; boundary=b'},
    payload:Buffer.concat([Buffer.from(field('kind','photo')+(id?field('clientId',id):'')+'--b\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'),jpg,Buffer.from('\r\n--b--\r\n')])})
   assert.equal(r.statusCode,200,r.body)
   return r.json()
  }
  const [one,two]=await Promise.all([send(person,'m1'),send(person,'m1')])
  assert.deepEqual(one,two)
  assert.notEqual((await send(person,'m2')).id,one.id)
  assert.notEqual((await send(person)).id,(await send(person)).id)
  const second=await create(stranger,{lat:e.lat,lng:e.lng,clientId:'OTHERMARK'})
  assert.equal(second.id,e.id)
  assert.notEqual((await send(stranger,'m1')).id,one.id)
  assert.equal((await db.query('select 1 from media where incident_id=$1',[e.id])).length,5)
  assert.equal((await call('emergencies/'+e.id,person)).clientId,'CLIENTIDMARK')
  await call('emergencies/'+e.id+'/assign',c.token,{unitId:crew.me.unitId})
  for(const x of [c,crew,h,j])assert.doesNotMatch(JSON.stringify(await state(x.token)),/CLIENTIDMARK|OTHERMARK/)
  assert.ok(!JSON.stringify(await state(stranger)).includes('CLIENTIDMARK'))
 })
 await t.test('35c place names: road and area for exact viewers, never the road for anyone else',async()=>{
  const names=JSON.parse(readFileSync(new URL('../../data/places-names.json',import.meta.url),'utf8')) as {roads:{n:string;u?:string;p:[number,number][]}[]}
  const mall=names.roads.find(r=>r.n==='Multan Road')!,[lat,lng]=mall.p[Math.floor(mall.p.length/2)]
  const e=await create(person,{lat,lng}),area=e.place!.en.split(', near ')[1]
  assert.match(e.place!.en,/^Multan Road, near ./)
  const link=(await call<{url:string}>('share',c.token,{hours:1})).url.split('share=')[1]
  const family=(await call<{url:string}>('emergencies/'+e.id+'/family-link',person,{})).url.split('family=')[1]
  for(const x of [crew,h,j]){
   const seen=(await state(x.token)).emergencies.find(x=>x.id===e.id)!
   assert.equal(seen.exact,false)
   assert.deepEqual(seen.place,placeName(seen,false))
   assert.ok(!JSON.stringify(seen).includes('Multan Road'))
  }
  for(const path of ['share/'+link,'family/'+family]){
   const json=JSON.stringify(await call(path))
   assert.ok(!json.includes('Multan Road')&&!json.includes('"place"'),path)
  }
  assert.ok(!JSON.stringify(await db.query('select data from changes')).includes('Multan Road'))
  await call('emergencies/'+e.id+'/assign',c.token,{unitId:(await state(c.token)).units.find(u=>u.id!==crew.me.unitId&&u.onDuty&&!u.busy&&u.kind!=='transport'&&!u.partner)!.id})
  assert.equal((await state(c.token)).emergencies.find(x=>x.id===e.id)!.place!.en,e.place!.en)
  assert.ok(area)
  const moved=await call('emergencies/'+e.id+'/location',person,{lat:10,lng:10,at:new Date().toISOString()})
  assert.equal(moved.place,undefined)
  const lost=await call<{emergencyId:string}>('sms/simulate',c.token,{number:'03001110000',text:'HELP'})
  assert.equal((await state(c.token)).emergencies.find(x=>x.id===lost.emergencyId)!.place,undefined)
  const start=performance.now()
  for(let n=0;n<10000;n++)placeName({lat:31.4+n%200*.001,lng:74.2+n%150*.001},true)
  assert.ok(performance.now()-start<2000)
  assert.ok(names.roads.some(r=>r.u&&r.p.some(([lat,lng])=>placeName({lat,lng},true)?.ur?.includes('،'))))
 })
 await t.test('36 a stream client that stops reading is dropped',()=>{
  const bus=localBus(),live=streams(bus)
  const fake=(ok:boolean)=>Object.assign(new EventEmitter(),{ok,destroyed:false,write(){return this.ok},end(){},destroy(){this.destroyed=true}})
  const [good,slow,gone]=[fake(true),fake(false),Object.assign(fake(true),{destroyed:true})]
  for(const x of [good,slow,gone])live.add(x as unknown as ServerResponse)
  assert.equal(live.size,1)
  assert.ok(slow.destroyed)
  live.close();bus.close()
 })
 assert.ok(iso())
})
