import {test} from 'node:test'
import assert from 'node:assert/strict'
import {center} from '../src/db.ts'
import {start,type Login} from './help.ts'

test('another ambulance, and a hospital that takes back its yes',async t=>{
 const api=await start()
 t.after(()=>api.app.close())
 const {db,req,call,login,device,state,create}=api
 const [c,a,b,h,j]=await Promise.all(['control','amb1','amb2','hosp1','hosp2'].map(login))
 await db.query('update units set on_duty=false')
 const duty=(u:Login)=>call('unit',u.token,{onDuty:true,lat:center.lat,lng:center.lng})
 const find=async(who:Login,id:string)=>(await state(who.token)).emergencies.find(e=>e.id===id)
 const code=async(path:string,token:string,body:object={})=>(await req(path,token,body)).statusCode
 const held=async(x:Login)=>(await db.query<{n:number}>('select coalesce(sum(held),0)::int n from beds where facility_id=$1',[x.me.hospitalId]))[0].n
 async function scene(targets:Login[]){
  await Promise.all([a,b].map(duty))
  const person=await device(),e=await create(person),path='emergencies/'+e.id
  await call(path+'/assign',c.token,{unitId:a.me.unitId})
  await call(path+'/arrived',a.token,{})
  const r=(await call(path+'/ask-hospitals',a.token,{needs:['general'],age:'adult',urgency:1,note:'n',treatment:'t',targets:targets.map(x=>x.me.hospitalId)})).requestId!
  return {person,e,path,r:'referrals/'+r,id:r}
 }
 const yes={yes:true,confirmedBy:'Dr Demo'},why={reason:'Vehicle broke down'}

 await t.test('the second ambulance goes on with the same record and the same hospital',async()=>{
  const x=await scene([h]),before=await held(h)
  assert.equal((await call(x.r+'/answer',h.token,yes) as any).result,'accepted')
  assert.equal(await held(h),before+1)
  assert.equal(await code(x.path+'/replace',b.token,why),404)
  assert.equal(await code(x.path+'/replace',h.token,why),403)
  assert.equal(await code(x.path+'/replace',a.token,{}),400)
  // Two taps at the same moment do it once.
  const taps=await Promise.all([code(x.path+'/replace',a.token,why),code(x.path+'/replace',c.token,why)])
  assert.equal(taps.filter(s=>s===200).length,1,taps.join())
  const open=(await find(c,x.e.id))!
  assert.equal(open.status,'open');assert.equal(open.unit,undefined)
  assert.ok(open.log.some(l=>l.text==='The ambulance cannot continue. Finding another.'))
  assert.equal((await db.query<{on_duty:boolean}>('select on_duty from units where id=$1',[a.me.unitId]))[0].on_duty,false)
  assert.equal(await code(x.path+'/arrived',a.token),409)
  assert.ok(!(await state(a.token)).referrals!.some(r=>r.id===x.id),'the old crew no longer reads the hospital request')
  assert.equal(await held(h),before+1)
  await duty(a)
  assert.equal((await db.query<{state:string}>('select state from offers where incident_id=$1 and unit_id=$2',[x.e.id,a.me.unitId]))[0].state,'declined')
  assert.equal((await call(x.path+'/respond',b.token,{yes:true}) as any).result,'accepted')
  await call(x.path+'/arrived',b.token,{})
  const mine=(await find(b,x.e.id))!
  assert.equal(mine.requestId,x.id)
  assert.equal(await code(x.path+'/leave',a.token),409)
  await call(x.path+'/leave',b.token,{})
  assert.equal(await code(x.path+'/replace',c.token,why),409)
  await call(x.r+'/arrived',h.token,{})
  assert.equal((await call(x.path,x.person)).status,'closed')
  assert.equal(await held(h),before)
 })
 await t.test('control can choose the next ambulance',async()=>{
  const x=await scene([h])
  await call(x.path+'/replace',c.token,{...why,unitId:b.me.unitId})
  const now=(await find(c,x.e.id))!
  assert.equal(now.status,'assigned');assert.equal(now.unit!.id,b.me.unitId)
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
 await t.test('no other ambulance is free: control is told',async()=>{
  const x=await scene([h])
  await call('unit',b.token,{onDuty:false})
  await call(x.path+'/replace',a.token,why)
  const now=(await find(c,x.e.id))!
  assert.equal(now.status,'open');assert.equal(now.needsHuman,true)
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
 await t.test('the place is not known: nobody is sent to the city centre',async()=>{
  const x=await scene([h])
  await db.query('update incidents set unknown_location=true where id=$1',[x.e.id])
  await call(x.path+'/replace',a.token,why)
  assert.equal((await find(c,x.e.id))!.needsHuman,true)
  assert.equal((await db.query("select 1 from offers where incident_id=$1 and state='offered'",[x.e.id])).length,0)
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
 await t.test('a hospital takes back its yes: the bed is free and another hospital can say yes',async()=>{
  const x=await scene([h,j]),before=await held(h),other=await held(j)
  await call(x.r+'/answer',h.token,yes)
  assert.equal(await code(x.r+'/withdraw',j.token,{reason:'No bed now'}),404)
  assert.equal(await code(x.r+'/withdraw',a.token,{reason:'No bed now'}),403)
  await call(x.r+'/withdraw',h.token,{reason:'No bed now'})
  assert.equal(await held(h),before)
  assert.equal(await code(x.r+'/withdraw',h.token,{reason:'No bed now'}),404)
  const now=(await find(c,x.e.id))!
  assert.equal(now.needsHuman,true)
  assert.ok(now.log.some(l=>l.text==='The hospital cannot take the patient now. Choose another hospital.'))
  // The reason is the hospital's own business. The person and the other hospital never see it.
  assert.ok(!JSON.stringify([await call(x.path,x.person),await state(j.token)]).includes('No bed now'))
  assert.equal((await call(x.r+'/answer',h.token,yes) as any).result,'declined')
  assert.equal((await call(x.r+'/answer',j.token,yes) as any).result,'accepted')
  assert.equal(await held(j),other+1)
  await call(x.path+'/leave',a.token,{})
  assert.equal(await code(x.r+'/withdraw',j.token,{reason:'No bed now'}),409)
  await call(x.r+'/arrived',j.token,{})
  assert.equal(await held(j),other)
 })
 await t.test('leaving and taking back at the same moment: one truth',async()=>{
  const x=await scene([h])
  await call(x.r+'/answer',h.token,yes)
  const [left,back]=await Promise.all([code(x.path+'/leave',a.token),code(x.r+'/withdraw',h.token,{reason:'No bed now'})])
  assert.equal([left,back].filter(s=>s===200).length,1,left+' '+back)
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
 await t.test('a person who said "I am safe" still needs a call after the ambulance changes',async()=>{
  const x=await scene([h])
  await db.query('update incidents set safe_at=now() where id=$1',[x.e.id])
  await call(x.path+'/replace',a.token,why)
  assert.equal((await find(c,x.e.id))!.needsHuman,true)
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
 await t.test('connected services hear that a hospital took back its yes',async()=>{
  const p=await api.partner(c.token,'Alpha',{scopes:['emergencies','referrals']}),x=await scene([h,j])
  // The second hospital works in its own app.
  await db.query('update facilities set connection_id=$2 where id=$1',[j.me.hospitalId,p.id])
  const sent=async()=>(await db.query<{type:string;data:{status?:string;hospital?:object;request_id?:string}}>('select type,data from changes where connection_id=$1 order by seq',[p.id]))
  await call(x.r+'/answer',h.token,yes)
  const before=await sent()
  assert.ok(before.some(m=>m.type==='hospital.accepted'));assert.equal(before.at(-1)!.data.status==='waiting',false)
  await call(x.r+'/withdraw',h.token,{reason:'No bed now'})
  const news=(await sent()).slice(before.length)
  assert.ok(news.some(m=>m.type==='emergency.updated'&&!m.data.hospital),JSON.stringify(news))
  assert.ok(news.some(m=>m.type==='request.updated'&&m.data.status==='waiting'),JSON.stringify(news))
  assert.ok(!JSON.stringify(news).includes('No bed now'),'the reason stays private')
  await db.query('update facilities set connection_id=null where id=$1',[j.me.hospitalId])
  await call(x.path+'/close',c.token,{reason:'Test over'})
 })
})
