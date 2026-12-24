import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {FastifyInstance} from 'fastify'
import type {Emergency,Me,State,Referral,Sim,Media} from '../../shared/types.ts'
import {build} from '../src/server.ts'
import {database,center} from '../src/db.ts'
import {blank,iso} from '../src/view.ts'
import {phone} from '../src/outbox.ts'

type Login={token:string;me:Me}
function harness(app:FastifyInstance){
 const req=(path:string,token='',body?:object,method:'POST'|'GET'|'PUT'=body?'POST':'GET')=>
   app.inject({url:'/api/'+path,method,headers:token?{authorization:'Bearer '+token}:{},payload:body})
 async function call<T=Emergency>(path:string,token='',body?:object,method?:'POST'|'GET'|'PUT'){
  const res=await req(path,token,body,method)
  assert.equal(res.statusCode,200,path+' '+(res.json().error??''))
  return res.json<T>()
 }
 const device=async(deviceId=randomUUID())=>(await call<Login>('device','',{deviceId})).token
 const login=(account:string)=>call<Login>('login','',{account,pin:'demo'})
 const state=(token:string)=>call<State>('state',token)
 const create=(token:string,extra:object={})=>call('emergencies',token,{clientId:randomUUID(),kind:'hurt',...center,locationAt:iso(),...extra})
 return {req,call,device,login,state,create}
}
const options={timer:false,pin:'demo',gateway:{key:'test-key'},keys:['test-partner'],onError:(e:unknown)=>console.error((e as Error).message,(e as {position:string}).position)}
test('Live API',async t=>{
 const {app,db,tick}=await build(options)
 t.after(()=>app.close())
 const {req,call,device,login,state,create}=harness(app)
 const [c,a,b,h,j,k]=await Promise.all(['control','amb1','amb2','hosp1','hosp2','hosp3'].map(login))
 const user=await device(),stranger=await device()
 const transfer={gate:'no_treatment_here',condition:'Head injury',tests:'CT',familyAgrees:true,escort:'nurse',needs:['icu'],urgency:1,age:'adult',note:'Transfer',reason:'Specialist',treatment:'First aid',targets:[h.me.hospitalId,j.me.hospitalId]}
 const yes={yes:true,confirmedBy:'Demo doctor'}
 const beds=async(actor:Login)=>(await state(actor.token)).own!.beds.find(x=>x.bed==='icu')!
 await t.test('security, device identity and staff configuration',async()=>{
  assert.equal((await req('state')).statusCode,401)
  assert.equal((await req('login','',{account:'control',pin:'wrong'})).statusCode,401)
  assert.equal((await req('sim',user,{})).statusCode,403)
  assert.equal((await req('hospital/info',user,{},'PUT')).statusCode,403)
  assert.equal((await req('accounts')).json().length,15)
  assert.equal((await req('config')).json().networkOn,true)
  assert.equal((await app.inject({url:'/api/health',headers:{origin:'https://localhost.example.com'}})).statusCode,403)
  assert.equal((await app.inject({url:'/api/health',headers:{origin:'http://192.168.1.1:8081'}})).statusCode,200)
  const key=randomUUID()
  assert.equal((await state(await device(key))).me.id,(await state(await device(key))).me.id)
  assert.equal((await state(c.token)).hospitals.length,20)
  assert.equal((await state(c.token)).units.length,18)
  assert.ok((await state(c.token)).hospitals.every(x=>x.name.endsWith(' (demo)')))
 })
 await t.test('full rescue, two unit and hospital races, private media and complete JSON checks',async()=>{
  const secret='secret-profile-text'
  await call('me/profile',user,{...blank,name:secret,share:true,contacts:[{name:'Test',phone:'03001234567'}]},'PUT')
  await call('hospital/beds',k.token,{bed:'icu',total:89241,reserve:77731,occupied:8920},'PUT')
  await call('hospital/blood',k.token,{group:'B+',bags:79991},'PUT')
  const e=await create(user,{lat:31.54971,clientId:'once'})
  assert.equal(e.id,(await create(user,{clientId:'once'})).id)
  assert.equal(e.status,'open')
  const path='emergencies/'+e.id
  assert.equal((await req(path,stranger)).statusCode,404)
  assert.equal((await req(path+'/safe',stranger,{})).statusCode,404)
  for(const actor of [a,b,h,j,k]){
   const s=await state(actor.token)
   assert.ok(!JSON.stringify(s).includes(secret))
   assert.equal(s.emergencies[0].exact,false)
   assert.equal(s.emergencies[0].lat,31.55)
  }
  const upload=(bytes:Buffer)=>app.inject({method:'POST',url:'/api/'+path+'/media',headers:{
    authorization:'Bearer '+user,'content-type':'multipart/form-data; boundary=photo'
  },payload:Buffer.concat([Buffer.from('--photo\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'),bytes,
    Buffer.from('\r\n--photo\r\nContent-Disposition: form-data; name="kind"\r\n\r\nphoto\r\n--photo--\r\n')])})
  assert.equal((await upload(Buffer.from('wrong'))).statusCode,415)
  const jpg=Buffer.from('ffd8ffe00000ffd9','hex')
  const resp=await upload(jpg)
  assert.equal(resp.statusCode,200,resp.body)
  const m=resp.json<Media>()
  const file=(token:string)=>app.inject({url:m.url+'?token='+token})
  assert.equal((await file(a.token)).statusCode,404)
  assert.deepEqual((await file(user)).rawPayload,jpg)
  const race=await Promise.all([a,b].map(u=>call<{result:string}>(path+'/respond',u.token,{yes:true})))
  assert.deepEqual(race.map(x=>x.result).sort(),['accepted','closed'])
  const [crew,other]=race[0].result==='accepted'?[a,b]:[b,a]
  await call(path+'/arrived',crew.token,{})
  const r=await call(path+'/ask-hospitals',crew.token,{...transfer,targets:[...transfer.targets,k.me.hospitalId]})
  const answer='referrals/'+r.requestId+'/answer'
  await call(answer,k.token,{yes:false,reason:'other-private-refusal'})
  const results=await Promise.all([h,j].map(x=>call<{result:string}>(answer,x.token,yes)))
  assert.deepEqual(results.map(x=>x.result).sort(),['accepted','closed'])
  const [hospital,loser]=results[0].result==='accepted'?[h,j]:[j,h]
  assert.equal((await beds(hospital)).held,1)
  assert.equal((await beds(loser)).held,0)
  for(const token of [user,stranger,c.token,crew.token,other.token,h.token,j.token,k.token]){
   const json=JSON.stringify(await state(token))
   if(token!==k.token)assert.doesNotMatch(json,/:(89241|77731|8920|79991)[,}]/)
   if(![h,j,k].some(o=>o.token===token))assert.doesNotMatch(json,/"(reserve|occupied|held|total|usable|bags|beds)":/)
   assert.equal(json.includes('other-private-refusal'),token===crew.token)
   const allowed=[user,c.token,crew.token,hospital.token].includes(token)
   assert.equal(json.includes(secret),allowed)
   assert.equal(json.includes(m.id),allowed)
   assert.equal((await file(token)).statusCode,allowed?200:404)
  }
  assert.equal((await state(c.token)).sms!.filter(x=>x.emergencyId===e.id&&x.status==='not_configured').length,1)
  assert.equal((await call(path+'/leave',crew.token,{})).status,'to_hospital')
  const previous=await beds(hospital)
  await call('referrals/'+r.requestId+'/arrived',hospital.token,{})
  assert.equal((await beds(hospital)).held,0)
  assert.equal((await beds(hospital)).occupied,previous.occupied+1)
  assert.equal((await call(path,user)).status,'closed')
 })
 await t.test('joined reports, countdown, safe flag and manual dispatch',async()=>{
   const p=await device(),other=await device()
   const e=await create(p,{kind:'fall',demo:true,sensor:{peakG:4,freeFallMs:100,spin:20}})
   assert.equal(e.status,'checking')
   assert.ok(Math.abs(Date.parse(e.checkUntil!)-Date.parse(e.at)-10000)<10)
   const joined=await create(other,{kind:'crash',lat:center.lat+.0001})
   assert.equal(joined.id,e.id)
   assert.equal(joined.reports,2)
   const path='emergencies/'+e.id
   assert.equal((await call(path+'/ok',p,{})).status,'checking')
   assert.equal((await call(path+'/ok',other,{})).status,'false_alarm')
   const second=await create(p,{kind:'crash'})
   const url='emergencies/'+second.id
   await db.query("update incidents set check_until=now()-interval '1 second' where id=$1",[second.id])
   assert.equal((await req(url+'/ok',p,{})).statusCode,409)
   await Promise.all([tick(),tick()])
   assert.equal((await call(url,p)).status,'open')
   await call(url+'/assign',c.token,{unitId:a.me.unitId})
   const safe=await call(url+'/safe',p,{})
   assert.equal(safe.status,'assigned');assert.ok(safe.saysSafe&&safe.needsHuman)
   const child=await call(url+'/add-patient',c.token,{})
   assert.equal(child.linkedTo,second.id)
   await call('emergencies/'+child.id+'/close',c.token,{reason:'Resolved'})
   await call(url+'/close',c.token,{reason:'Confirmed safe by phone'})
 })
 await t.test('hospital referral, no overbooking, cancellation and rerouting',async()=>{
   const send=()=>call<Referral>('referrals',k.token,transfer)
   const route=(r:Referral)=>'referrals/'+r.id
   const put=(total:number,occupied:number)=>call('hospital/beds',h.token,{bed:'icu',total,occupied,reserve:1},'PUT')
   await put(2,2)
   const r=await send()
   const failed=await req(route(r)+'/answer',h.token,yes)
   assert.equal(failed.statusCode,409)
   assert.match(failed.json().error,/No bed/)
   await put(2,1)
   await call(route(r)+'/answer',h.token,yes)
   assert.equal((await beds(h)).held,1)
   await call(route(r)+'/cancel',k.token,{})
   assert.equal((await beds(h)).held,0)
   const next=await send()
   await call(route(next)+'/answer',h.token,yes)
   await call(route(next)+'/depart',k.token,{hospitalId:j.me.hospitalId})
   assert.equal((await beds(h)).held,0)
   await call(route(next)+'/arrived',j.token,{})
   assert.equal((await beds(h)).occupied,1)
 })
 await t.test('raw signed SMS, replay, unknown sender location, SAFE, blocked numbers and partner retries',async()=>{
   const raw=JSON.stringify({event:'sms:received',payload:{sender:'+92 300 999 1234',message:'مدد'}},null,2)
   const time=String(Math.floor(Date.now()/1000))
   const signature=createHmac('sha256','test-key').update(raw+time).digest('hex')
   const send=(payload:string)=>app.inject({method:'POST',url:'/api/sms/inbound',payload,
     headers:{'content-type':'application/json','x-timestamp':time,'x-signature':signature}})
   assert.equal((await send(raw+' ')).statusCode,401)
   const inbound=await send(raw)
   assert.equal(inbound.statusCode,200,inbound.body)
   const id=inbound.json().emergencyId
   assert.equal((await send(raw)).json().emergencyId,id)
   const s=await state(c.token)
   assert.equal(s.sms!.filter(m=>m.emergencyId===id).length,2)
   const e=s.emergencies.find(e=>e.id===id)!
   assert.equal(e.note,'Location unknown. Phone the sender.')
   assert.ok(e.needsHuman)
   const simulate=(text:string)=>call<{emergencyId:string}>('sms/simulate',c.token,{number:'03009991234',text})
   assert.equal((await simulate('zimma help hurt 31.5,74.3 3 Ali')).emergencyId,id)
   await simulate('I am SAFE')
   assert.ok((await state(c.token)).emergencies.find(e=>e.id===id)?.saysSafe)
   for(const n of ['1122','15','16','115','911','112','1020','۱۱۲۲'])assert.equal(phone('+92 42-'+n),null)
   const external=()=>app.inject({method:'POST',url:'/v1/emergencies',headers:{'x-zimma-key':'test-partner'},
    payload:{external_id:'one',kind:'accident',lat:31.6,lng:74.4,happened_at:iso(),consent:true}})
   const both=await Promise.all([external(),external()])
   assert.equal(both[0].json().status,'open')
   assert.ok(both[0].json().zimma_id)
   assert.equal(both[0].json().zimma_id,both[1].json().zimma_id)
   assert.deepEqual(both.map(r=>r.statusCode).sort(),[200,201])
 })
 await t.test('60 accelerated ticks and isolated reset',async()=>{
   await call('sim',c.token,{speed:20,auto:true,running:true,perMinute:0})
   await tick()
   await call('sim/burst',c.token,{count:12})
   for(let n=0;n<60;n++){
     await tick()
     const broken=await db.query(`select 1 from beds b where held<0 or usable<0 or held<>(select count(*) from bed_holds h where h.facility_id=b.facility_id and h.bed=b.bed)
       union all select 1 from incidents where unit_id is not null and status in ('assigned','on_scene') group by unit_id having count(*)>1
       union all select 1 from incidents i join units u on u.id=i.unit_id where i.sim and not u.sim
       union all select 1 from incidents i join requests r on r.id=i.request_id join facilities f on f.id=r.going_to where i.sim and not f.simulated`)
     assert.deepEqual(broken,[])
   }
   const before=await state(c.token)
   assert.ok(before.sim!.closed>0,JSON.stringify(before.sim))
   assert.ok(before.sim!.active<=40)
   const reset=await call<Sim>('sim/reset',c.token,{})
   assert.equal(reset.created,0)
   assert.deepEqual((await state(c.token)).emergencies.map(e=>e.id),before.emergencies.filter(e=>!e.sim).map(e=>e.id))
 })
})

test('disk restart opens a silent phone without a client',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'zimma-test-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const first=await build({...options,db:await database(undefined,dir)})
 const api=harness(first.app)
 const token=await api.device()
 const e=await api.create(token,{kind:'fall'})
 await first.db.query("update incidents set check_until=now()-interval '1 minute'")
 await first.app.close()
 const next=await build({...options,db:await database(undefined,dir),timer:true})
 t.after(()=>next.app.close())
 assert.equal((await harness(next.app).call('emergencies/'+e.id,token)).status,'open')
})
