import {test} from 'node:test'
import assert from 'node:assert/strict'
import {database,center,type DB} from '../src/db.ts'
import {blank} from '../src/view.ts'
import {start} from './help.ts'

const ago=(s:number)=>new Date(Date.now()-s*1000).toISOString()
test('retries, validation and hospital ownership',async t=>{
 const {app,device,create,call,req,login,state}=await start()
 t.after(()=>app.close())
 const p=await device(),a=await login('amb1'),h=await login('hosp1'),j=await login('hosp2')
 const path='emergencies/'+(await create(p,{...center,locationAt:ago(120)})).id
 const send=(op:string,body:object)=>call(path+'/'+op,p,body)
 await t.test('a landmark alone has its own clock, independent of GPS and battery',async()=>{
  await send('location',{at:ago(15),landmark:'New',battery:10})
  await send('location',{at:ago(30),landmark:'Old',battery:40})
  const fix=await send('location',{at:ago(25),lat:31.57,lng:center.lng,landmark:'Older',battery:20})
  assert.deepEqual([fix.lat,fix.landmark,fix.battery],[31.57,'New',10])
 })
 await t.test('only one entry per answer, including late delivery and retries',async()=>{
  const old={awake:'no',at:ago(20)},now={awake:'yes',at:ago(10)}
  for(const b of [now,old,old,now])await send('answers',b)
  const e=await call(path,p)
  assert.equal(e.answers?.awake,'yes')
  assert.equal(e.log.filter(l=>l.text.startsWith('Awake:')).length,2)
 })
 await t.test('safety flag keeps its original time, repeated updates do not flood history',async()=>{
  const first=await send('safe',{})
  await send('dangers',{tags:['fire']})
  await send('dangers',{tags:['fire']})
  const last=await send('safe',{})
  assert.deepEqual(last.saysSafe,first.saysSafe)
  assert.equal(last.log.filter(l=>l.text.startsWith('Reported safe')).length,1)
  assert.equal((await call('emergencies/'+last.id+'/seen',(await login('control')).token,{})).log.filter(l=>l.text.startsWith('Danger:')).length,1)
 })
 await t.test('zero bytes in text or JSON are bad input',async()=>{
  assert.equal((await req('me/profile',p,{...blank,notes:'a\0b'},'PUT')).statusCode,400)
  assert.equal((await req('emergencies',p,{...center,clientId:'bad',kind:'hurt',locationAt:ago(1),note:'a\0b'})).statusCode,400)
 })
 await t.test('only the winning crew can repeat its acceptance',async()=>{
  const accept=(token:string)=>call<{result:string}>(path+'/respond',token,{yes:true}).then(x=>x.result)
  const b=await login('amb2')
  assert.equal(await accept(a.token),'accepted')
  assert.equal(await accept(a.token),'accepted')
  assert.equal(await accept(b.token),'closed')
 })
 await t.test('switching destinations does not move hospital-only fields',async()=>{
  await call(path+'/arrived',a.token,{})
  const x=await call(path+'/ask-hospitals',a.token,{needs:['general'],age:'adult',urgency:1,targets:[h.me.hospitalId,j.me.hospitalId]})
  const ref='referrals/'+x.requestId
  await call(ref+'/answer',h.token,{yes:true,confirmedBy:'Dr Demo'})
  await call(ref+'/prep',h.token,{done:['blood']})
  await call(ref+'/police',h.token,{yes:true})
  await call(ref+'/bring-to',h.token,{spot:'resus'})
  const left=await call(path+'/leave',a.token,{hospitalId:j.me.hospitalId})
  const r=(await state(j.token)).referrals!.find(r=>r.id===x.requestId)!
  assert.equal(r.goingTo,j.me.hospitalId)
  assert.equal(r.policeCase,undefined)
  assert.equal(r.prep?.length,0)
  assert.equal(left.bringTo,undefined)
 })
 await t.test('disaster confirmation belongs to one hospital and one name',async()=>{
  const d='hospital/disaster',on={on:true,confirmedBy:'First',reason:'Test',hospitalId:h.me.hospitalId}
  assert.equal((await req(d,j.token,on)).statusCode,403)
  assert.equal((await state(j.token)).own!.disaster,undefined)
  await call(d,h.token,on)
  assert.equal((await req(d,h.token,{...on,confirmedBy:'Second'})).statusCode,409)
  assert.equal((await req(d,j.token,{...on,on:false})).statusCode,403)
  assert.equal((await state(h.token)).own!.disaster?.confirmedBy,'First')
 })
})

async function age(db:DB){
 for(const table of ['rules','beds','blood_stock'])await db.exec("update "+table+" set updated_at=now()-interval '1 day'")
}
for(const production of [false,true])test('hospital freshness at startup and during quiet periods, production='+production,async t=>{
 const db=await database()
 await age(db)
 const {app,login,state,tick}=await start({db,production})
 t.after(()=>app.close())
 const h=await login('hosp1')
 const check=async(user:typeof h,old:boolean)=>{
  const s=await state(user.token),own=s.own!
  assert.ok(own.rules!.length&&own.rules!.every(r=>r.old===old))
  assert.ok(own.beds.length&&own.beds.every(b=>b.old===old))
  assert.ok(own.blood.length&&own.blood.every(b=>(Date.parse(b.updatedAt)<Date.now()-7200000)===old))
  assert.equal(s.hospitals.find(x=>x.id===user.me.hospitalId)!.status,old?'call_first':'can_be_asked')
 }
 await check(h,production)
 await age(db)
 await tick()
 await check(h,true)
 const j=await login('hosp2')
 await check(j,production)
})
