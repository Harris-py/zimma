import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import type {Emergency,Media} from '../../shared/types.ts'
import {center} from '../src/db.ts'
import {seal} from '../src/relay.ts'
import {blank,iso} from '../src/view.ts'
import {start,type Login} from './help.ts'

const ago=(s:number)=>new Date(Date.now()-s*1000).toISOString()
test('edge cases of one emergency',async t=>{
 const api=await start()
 t.after(()=>api.app.close())
 const {app,db,tick,req,call,login,device,state,create}=api
 const [c,a,b,h,j,k]=await Promise.all(['control','amb1','amb2','hosp1','hosp2','hosp3'].map(login))
 const yes={yes:true,confirmedBy:'Dr Demo'},needs={needs:['icu'],age:'adult',urgency:1}
 const find=async(who:Login|string,id:string)=>(await state(typeof who==='string'?who:who.token)).emergencies.find(e=>e.id===id)
 const send=(e:Emergency,u:Login)=>call('emergencies/'+e.id+'/assign',c.token,{unitId:u.me.unitId})
 const close=(e:Emergency)=>call('emergencies/'+e.id+'/close',c.token,{reason:'Test over'})
 const icu=async(x:Login)=>(await state(x.token)).own!.beds.find(b=>b.bed==='icu')!
 const beds=(x:Login,total:number,occupied:number)=>req('hospital/beds',x.token,{bed:'icu',total,occupied,reserve:0},'PUT')
 const referral=async(x:Login,id:string)=>(await state(x.token)).referrals!.find(r=>r.id===id)!
 const texts=(e:Emergency)=>e.log.map(l=>l.text)
 const count=(e:Emergency,text:RegExp)=>texts(e).filter(x=>text.test(x)).length
 // A crew at the scene that has asked these hospitals.
 async function scene(unit=a,targets=[h,j]){
  const person=await device(),e=await create(person),path='emergencies/'+e.id
  await send(e,unit)
  await call(path+'/arrived',unit.token,{})
  const r=(await call(path+'/ask-hospitals',unit.token,{...needs,targets:targets.map(x=>x.me.hospitalId)})).requestId!
  return {person,e,path,r,answer:'referrals/'+r+'/answer'}
 }
 for(const x of [h,j,k])assert.equal((await beds(x,10,2)).statusCode,200)

 await t.test('OK pressed as the 30 seconds end: one truth, on every screen',async()=>{
  const p=await device(),e=await create(p,{kind:'crash'}),path='emergencies/'+e.id
  await db.query("update incidents set check_until=now()+interval '40 milliseconds' where id=$1",[e.id])
  await new Promise(r=>setTimeout(r,30))
  const [ok]=await Promise.all([req(path+'/ok',p,{}),tick(),req(path+'/ok',p,{})])
  await new Promise(r=>setTimeout(r,30))
  await tick()
  const now=await call(path,p)
  assert.equal(now.status,ok.statusCode===200?'false_alarm':'open')
  if(ok.statusCode!==200)assert.match(ok.json().error,/^Too late|^too late/)
  assert.equal((await find(c,e.id))!.status,now.status)
  if(now.status==='open'){
   assert.ok((await call(path+'/safe',p,{})).saysSafe)
   await close(e)
  }
 })
 await t.test('person says safe after a yes: the crew keeps the job and everyone sees the flag, repeats and late ones too',async()=>{
  const p=await device(),e=await create(p),path='emergencies/'+e.id
  await send(e,a)
  assert.equal((await req(path+'/ok',p,{})).statusCode,409)
  await Promise.all([call(path+'/safe',p,{}),call(path+'/safe',p,{})])
  for(const who of [p,c,a]){
   const x=(await find(who,e.id))!
   assert.equal(x.status,'assigned')
   assert.ok(x.saysSafe&&x.unit)
  }
  await close(e)
  for(const who of [p,c,a])assert.equal((await find(who,e.id))!.status,'closed')
  assert.equal((await req(path+'/safe',p,{})).statusCode,409)
 })
 await t.test('contact with the ambulance is lost on the way: control is asked, and the person can read it once',async()=>{
  const p=await device(),e=await create(p)
  await send(e,b)
  const lose=()=>db.query("update units set seen_at=now()-interval '3 minutes' where id=$1",[b.me.unitId])
  await lose()
  await tick();await tick()
  let x=await call('emergencies/'+e.id,p)
  assert.equal(x.status,'assigned')
  assert.ok(x.needsHuman)
  assert.equal(count(x,/^Contact with the ambulance was lost/),1)
  assert.ok((await find(c,e.id))!.needsHuman)
  // It comes back, still holds the job, and can go on.
  await call('unit',b.token,{onDuty:true})
  assert.equal((await call('emergencies/'+e.id+'/arrived',b.token,{})).status,'on_scene')
  await lose();await tick()
  x=await call('emergencies/'+e.id,p)
  assert.equal(count(x,/^Contact with the ambulance was lost/),1)
  await call('unit',b.token,{onDuty:true})
  await close(e)
 })
 await t.test('a double tap on Arrived or Leave is one step and no error',async()=>{
  const p=await device(),e=await create(p),path='emergencies/'+e.id
  await send(e,a)
  const arrived=await Promise.all([1,2].map(()=>req(path+'/arrived',a.token,{})))
  assert.deepEqual(arrived.map(r=>[r.statusCode,r.json().status]),[[200,'on_scene'],[200,'on_scene']])
  assert.equal((await req(path+'/arrived',b.token,{})).statusCode,409)
  const net=(await state(a.token)).hospitals.filter(x=>x.safetyNet).slice(0,2)
  const left=await Promise.all([1,2].map(()=>req(path+'/leave',a.token,{hospitalId:net[0].id})))
  assert.deepEqual(left.map(r=>[r.statusCode,r.json().status]),[[200,'to_hospital'],[200,'to_hospital']])
  const other=await req(path+'/leave',a.token,{hospitalId:net[1].id})
  assert.equal(other.statusCode,409)
  assert.match(other.json().error,/already left/)
  const x=(await find(c,e.id))!
  assert.equal(x.hospital!.id,net[0].id)
  assert.equal(count(x,/^Crew arrived/),1)
  assert.equal(count(x,/^Crew left/),1)
  await close(e)
 })
 await t.test('a hospital that repeats its yes hears yes, and its patient is counted in once',async()=>{
  const x=await scene()
  const before=await icu(h)
  const said=await Promise.all([1,2].map(()=>call<{result:string}>(x.answer,h.token,yes)))
  assert.deepEqual(said.map(r=>r.result),['accepted','accepted'])
  assert.equal((await call<{result:string}>(x.answer,j.token,yes)).result,'closed')
  assert.equal((await icu(h)).held,before.held+1)
  await call(x.path+'/leave',a.token,{})
  assert.equal((await call<{result:string}>(x.answer,h.token,yes)).result,'accepted')
  const came=await Promise.all([1,2].map(()=>req('referrals/'+x.r+'/arrived',h.token,{})))
  assert.deepEqual(came.map(r=>r.statusCode),[200,200])
  assert.equal((await req('referrals/'+x.r+'/arrived',j.token,{})).statusCode,409)
  const after=await icu(h)
  assert.deepEqual([after.occupied,after.held],[before.occupied+1,before.held])
  for(const who of [x.person,c,a,h])assert.equal((await find(who,x.e.id))!.status,'closed')
 })
 await t.test('after a yes the held bed cannot be typed away, and the hospital reads why',async()=>{
  const x=await scene()
  assert.equal((await beds(h,10,9)).statusCode,200)
  await call(x.answer,h.token,yes)
  const r=await beds(h,10,10)
  assert.equal(r.statusCode,409)
  assert.match(r.json().error,/held for a patient/)
  assert.ok(!/[\u2013\u2014]/.test(r.json().error))
  assert.deepEqual([(await icu(h)).occupied,(await icu(h)).held],[9,1])
  assert.equal((await find(a,x.e.id))!.hospital!.id,h.me.hospitalId)
  await close(x.e)
  assert.equal((await beds(h,10,10)).statusCode,200)
  assert.equal((await beds(h,10,2)).statusCode,200)
 })
 await t.test('a hospital answers after the crew left for another: no bed is held, and it learns nothing private',async()=>{
  const x=await scene(a,[j,k])
  const net=(await state(a.token)).hospitals.find(f=>f.safetyNet&&![j,k].some(y=>y.me.hospitalId===f.id))!
  await call(x.path+'/leave',a.token,{hospitalId:net.id})
  const before=await icu(j)
  assert.equal((await call<{result:string}>(x.answer,j.token,yes)).result,'closed')
  assert.equal((await call<{result:string}>(x.answer,k.token,{yes:false,reason:'REFUSALMARK'})).result,'closed')
  assert.equal((await icu(j)).held,before.held)
  assert.equal((await referral(j,x.r)).status,'departed')
  assert.equal((await find(a,x.e.id))!.hospital!.id,net.id)
  for(const who of [x.person,c,h,j])assert.ok(!JSON.stringify(await state(typeof who==='string'?who:who.token)).includes('REFUSALMARK'))
  await close(x.e)
 })
 await t.test('closed while hospitals are answering: no bed stays held and every asked hospital sees the end',async()=>{
  const x=await scene()
  const [first]=await Promise.all([call<{result:string}>(x.answer,h.token,yes),close(x.e),call<{result:string}>(x.answer,j.token,yes)])
  assert.ok(['accepted','closed'].includes(first.result))
  for(const y of [h,j]){
   assert.equal((await icu(y)).held,0)
   assert.equal((await referral(y,x.r)).status,'cancelled')
   assert.equal((await call<{result:string}>(x.answer,y.token,yes)).result,'closed')
  }
  assert.equal((await find(x.person,x.e.id))!.status,'closed')
  assert.equal((await state(a.token)).units[0].busy,false)
 })
 await t.test('ten phones report one crash: one record, nothing lost, and all ten learn that it ended',async()=>{
  const phones=await Promise.all(Array.from({length:10},()=>device())),lat=center.lat-.05
  const made=await Promise.all(phones.map((p,i)=>create(p,{kind:i%2?'crash':'hurt',lat:lat+i*.00005,note:'Caller '+i})))
  assert.equal(new Set(made.map(e=>e.id)).size,1)
  const seen=(await find(c,made[0].id))!
  assert.equal(seen.reports,10)
  const all=JSON.stringify([seen.note,texts(seen)])
  for(let i=0;i<10;i++)assert.ok(all.includes('Caller '+i))
  for(const p of phones)assert.equal((await state(p)).emergencies.length,1)
  await close(seen)
  for(const p of phones)assert.equal((await find(p,seen.id))?.status,'closed')
  // Joined callers still read no more than before.
  assert.equal((await Promise.all(phones.map(p=>find(p,seen.id)))).filter(e=>e!.note).length,1)
 })
 await t.test('0,0 is a phone without a fix: not a place, strangers are not joined, and a good pin stays',async()=>{
  const [p,q]=[await device(),await device()]
  const one=await create(p,{lat:0,lng:0,note:'Blue gate'}),two=await create(q,{lat:0.00001,lng:0})
  assert.notEqual(one.id,two.id)
  const x=(await find(c,one.id))!
  assert.deepEqual([x.lat,x.lng],[center.lat,center.lng])
  assert.equal(x.note,'Location unknown. Phone the sender. Blue gate')
  assert.equal(x.place,undefined)
  assert.ok(x.needsHuman)
  assert.equal((await db.query('select 1 from offers where incident_id=$1',[one.id])).length,0)
  const path='emergencies/'+one.id+'/location'
  assert.equal((await call(path,p,{lat:31.5,lng:74.3,at:iso()})).lat,31.5)
  assert.equal((await find(c,one.id))!.note,'Blue gate')   // the place is known now, so the record stops saying it is not
  assert.ok((await db.query('select 1 from offers where incident_id=$1',[one.id])).length)
  const kept=await call(path,p,{lat:0,lng:0,at:iso(),landmark:'Red door',battery:9})
  assert.deepEqual([kept.lat,kept.landmark,kept.battery],[31.5,'Red door',9])
  assert.equal((await call(path,p,{lat:0,lng:0,at:iso()})).landmark,'Red door')
  assert.equal((await req(path,c.token,{lat:0,lng:0,at:iso()})).statusCode,400)
  const sms=await call<{emergencyId:string}>('sms/simulate',c.token,{number:'03005550001',text:'HELP 0.0,0.0'})
  assert.equal((await find(c,sms.emergencyId))!.place,undefined)
  for(const e of [one,two])await close(e)
  await call('emergencies/'+sms.emergencyId+'/close',c.token,{reason:'Test over'})
 })
 await t.test('far away, missing and very old places',async()=>{
  const p=await device(),london=await create(p,{lat:51.5,lng:-.12})
  assert.deepEqual([london.lat,london.lng,london.place],[51.5,-.12,undefined])
  await db.query("update incidents set opened_at=now()-interval '61 seconds' where id=$1",[london.id])
  await tick()
  assert.ok((await find(c,london.id))!.needsHuman)
  await close(london)
  const base={clientId:randomUUID(),kind:'hurt',locationAt:iso()}
  for(const bad of [{},{lat:31.5},{lat:null,lng:null},{lat:'31.5',lng:'74.3'},{lat:91,lng:0}])
   assert.equal((await req('emergencies',p,{...base,...bad})).statusCode,400)
  const old=await create(p,{locationAt:'1970-01-01T00:00:00Z'})
  assert.equal(old.locationAt,'1970-01-01T00:00:00.000Z')
  assert.ok(Date.now()-Date.parse(old.at)<60000)
  assert.equal((await call('emergencies/'+old.id+'/location',p,{lat:31.6,lng:74.3,at:'1970-01-01T00:01:00Z'})).lat,31.6)
  await close(old)
 })
 await t.test('odd and huge text: a long note never stops an alert, and Urdu and emoji come back whole',async()=>{
  const p=await device(),odd='مدد چاہیے 🚑👨‍👩‍👧 <b>"x"</b> \'; drop table incidents; -- \u202e'
  const e=await create(p,{note:odd})
  assert.equal((await find(c,e.id))!.note,odd)
  await close(e)
  const big=await create(p,{note:'🚑'.repeat(5000)}),note=(await find(c,big.id))!.note!
  assert.ok(note.length>=1000&&note.length<=1600&&!/\p{Cs}/u.test(note))
  await close(big)
  assert.equal((await req('emergencies',p,{clientId:randomUUID(),kind:'hurt',...center,locationAt:iso(),note:'a'.repeat(200000)})).statusCode,413)
  // A phone that cuts text after a fixed length can cut an emoji in half.
  const half=await call<{notes:string}>('me/profile',p,{...blank,name:'علی 🚑',notes:'\ud83d'},'PUT')
  assert.ok(!/\p{Cs}/u.test(half.notes))
  assert.equal((await call<{name:string}>('me/profile',p)).name,'علی 🚑')
 })
 await t.test('a phone with a wrong clock can still report, move its pin and use the seconds of the server',async()=>{
  for(const off of [-3*86400,3*86400]){
   const p=await device(),e=await create(p,{kind:'crash',locationAt:ago(off)})
   const left=Date.parse(e.checkUntil!)-Date.now()
   assert.ok(left>25000&&left<=30000)
   assert.ok(Date.parse(e.locationAt)<=Date.now())
   assert.equal((await call('emergencies/'+e.id+'/location',p,{lat:31.61,lng:74.31,at:ago(off-5)})).lat,31.61)
   assert.equal((await call('emergencies/'+e.id+'/ok',p,{})).status,'false_alarm')
  }
 })
 await t.test('three photos, one fails: the other two stay, the failed one can be sent again',async()=>{
  const p=await device(),e=await create(p),good=Buffer.from('ffd8ffe00000ffd9','hex')
  const field=(n:string,v:string)=>`--b\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`
  const up=(id:string,file:Buffer)=>app.inject({method:'POST',url:'/api/emergencies/'+e.id+'/media',headers:{authorization:'Bearer '+p,'content-type':'multipart/form-data; boundary=b'},
   payload:Buffer.concat([Buffer.from(field('kind','photo')+field('clientId',id)+'--b\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'),file,Buffer.from('\r\n--b--\r\n')])})
  const sent=await Promise.all([up('1',good),up('2',Buffer.from('cut off')),up('3',good)])
  assert.deepEqual(sent.map(r=>r.statusCode),[200,415,200])
  assert.equal((await find(c,e.id))!.media.length,2)
  assert.equal((await up('2',good)).statusCode,200)
  assert.equal((await up('2',good)).statusCode,200)
  const ids=(await find(c,e.id))!.media.map((m:Media)=>m.id)
  assert.equal(new Set(ids).size,3)
  await close(e)
  assert.equal((await up('4',good)).statusCode,409)
 })
 // Known limits. These tests say what happens today, so nobody is surprised. See the names.
 await t.test('known limit: a lost ambulance cannot be replaced on the same record, control adds a patient instead',async()=>{
  const p=await device(),e=await create(p)
  await send(e,b)
  assert.equal((await req('emergencies/'+e.id+'/assign',c.token,{unitId:a.me.unitId})).statusCode,409)
  const second=await call('emergencies/'+e.id+'/add-patient',c.token,{})
  assert.equal((await call('emergencies/'+second.id+'/assign',c.token,{unitId:a.me.unitId})).unit!.id,a.me.unitId)
  await close(second);await close(e)
 })
 await t.test('a crash without a place waits for control, and goes to the nearest crews once control sets the place',async()=>{
  const p=await device(),e=await create(p,{kind:'crash',...center,note:'Location unknown. Phone the sender.'})
  await db.query("update incidents set check_until=now()-interval '1 second' where id=$1",[e.id])
  await tick()
  const x=(await find(c,e.id))!
  assert.equal(x.status,'open')
  assert.ok(x.needsHuman)
  assert.equal(x.place,undefined)
  const asked=async()=>(await db.query('select 1 from offers where incident_id=$1',[e.id])).length
  assert.equal(await asked(),0)
  await db.query('update incidents set unknown_location=false where id=$1',[e.id])
  await tick()
  assert.ok(await asked())
  await close(e)
 })
 await t.test('known limit: an alert carried by another phone is refused when the clock of the sender is a day slow',async()=>{
  const key=(await call<{relayKey:string}>('config')).relayKey
  const body={clientId:randomUUID(),kind:'hurt',lat:31.4,lng:74.2,locationAt:ago(2*86400)}
  assert.equal((await req('relay',await device(),{sealed:seal(key,JSON.stringify({deviceId:randomUUID(),body})).sealed})).statusCode,410)
 })
 await t.test('known limit: with a slow phone clock, a pin set by control wins over later moves of the phone',async()=>{
  const p=await device(),e=await create(p,{locationAt:ago(3600)}),path='emergencies/'+e.id+'/location'
  await call(path,c.token,{lat:31.5,lng:74.3,at:iso()})
  assert.equal((await call(path,p,{lat:31.6,lng:74.4,at:ago(3590)})).lat,31.5)
  await close(e)
 })
})
