import {z} from 'zod'
import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Me,Profile,Role} from '../../shared/types.ts'
import type {DB,Tx} from './db.ts'
import {groups} from './db.ts'
import * as s from './schema.ts'
import * as rescue from './rescue.ts'
import {blank,check,emergency,nowhere,own,Problem,referrals,simulation,state,units} from './view.ts'
import {authenticate} from './auth.ts'
import {inbound} from './inbound.ts'
import {notifyContacts,type Gateway} from './outbox.ts'
import {burst,reset} from './simulator.ts'
import type {Bus} from './stream.ts'
import * as media from './media.ts'
import * as facts from './facts.ts'
import * as ward from './ward.ts'
import * as blood from './blood.ts'
import {going,legKey,roadMinutes,setSignal,signalRuns} from './junctions.ts'
import type {Roads} from './roads.ts'
import type {Ears} from './ai/hear.ts'
import {signs} from './ai/signs.ts'
import {places} from './ai/where.ts'

async function voiceReady(ears?:Ears){
 if(!ears)return false
 let timer:ReturnType<typeof setTimeout>|undefined
 try{
  return await Promise.race([
   ears.ready().catch(()=>false),
   new Promise<false>(r=>{timer=setTimeout(()=>r(false),1000)})
  ])
 }finally{clearTimeout(timer)}
}

export function bearer(req:FastifyRequest,query=false){
 const t=req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1]??(query?(req.query as {token?:string}).token:undefined)
 check(typeof t==='string'&&t.length<=128,'Sign in again.',401)
 return t
}
const param=(req:FastifyRequest)=>s.id.parse((req.params as {id:string}).id)
export type Action=(tx:Tx,me:Me,body:unknown,id:string,params:Record<string,string>)=>Promise<unknown>
export function routes(app:FastifyInstance,db:DB,bus:Bus,g:Gateway,limit:(key:string,n:number)=>void,roads:Roads,publicUrl?:string,ears?:Ears){
 // Sign in, check the role and act, all in one short transaction.
 const run=(req:FastifyRequest,roles:Role[],action:Action,path='')=>db.transaction(async tx=>{
   const me=await authenticate(tx,bearer(req))
   check(!roles.length||roles.includes(me.role))
   if(path==='emergencies')limit('call:'+me.id,20)
   const params=req.params as Record<string,string>
   return action(tx,me,req.body??{},params.id===undefined?'':param(req),params)
 })
 function route(method:'GET'|'PUT'|'POST'|'PATCH'|'DELETE',path:string,roles:Role[],action:Action,after?:(result:unknown,req:FastifyRequest)=>Promise<unknown>){
   app.route({method,url:'/api/'+path,handler:async req=>{
     const result=await run(req,roles,action,path)
     if(method!=='GET')bus.publish()
     return after?after(result,req):result
   }})
 }
 route('GET','state',[],async(tx,me)=>roadMinutes(tx,roads,await state(tx,me,bus.version,tx=>signalRuns(tx,roads))))
 route('GET','me/profile',['person'],async(tx,me)=>{
  return (await tx.query<{data:Profile}>('select data from profiles where owner_id=$1',[me.id]))[0]?.data??blank
 })
 route('PUT','me/profile',['person'],async(tx,me,body)=>{
  const p=s.profile.parse(body)
  await tx.query('insert into profiles values($1,$2) on conflict(owner_id) do update set data=excluded.data',[me.id,JSON.stringify(p)])
  return p
 })
 route('POST','emergencies',['person'],async(tx,me,body)=>{
   const b=s.phoneCall.parse(body)
   const id=await rescue.report(tx,g,me.id,b,['fall','crash'].includes(b.kind)?'sensor':'app',b.note?.startsWith('Location unknown. Phone the sender.'))
   return {...await emergency(tx,me,id),clientId:b.clientId}
 })
 route('GET','emergencies/:id',['person'],(tx,me,_,id)=>emergency(tx,me,id))
 // The person moves the pin. Control may put it back, for example after a forwarded location link.
 route('POST','emergencies/:id/location',['person','control'],async(tx,me,body,id)=>{
  const p=me.role==='person'?s.place.parse(body):s.location.parse(body)
  if(me.role==='person')check((await rescue.guardPerson(tx,id,me.id)).owner)
  else{
   const [i]=await tx.query("select 1 from incidents where id=$1 and status in ('open','assigned','on_scene') for update",[id])
   check(i,'This emergency has ended.',409)
   await rescue.log(tx,id,'Place changed by the control room.',me.label,true)
  }
  if(p.lat===undefined||me.role==='person'&&nowhere(p))await rescue.describe(tx,id,p)
  else await rescue.relocate(tx,id,p)
  return emergency(tx,me,id)
 })
 for(const verb of ['ok','send-now','safe','going']){
  route('POST','emergencies/:id/'+verb,['person'],async(tx,me,_body,id)=>{
    const r=await rescue.guardPerson(tx,id,me.id)
    if(verb==='ok'){
     check(!r.expired,'Too late. Phone the control room.',409)
     await tx.query('select im_ok($1)',[id])
    }else if(verb==='send-now'){
     await tx.query("select open_check($1)",[id])
     await notifyContacts(tx,g,id)
    }else if(verb==='safe')await rescue.safe(tx,id)
    else await tx.query("insert into volunteers values($1,$2) on conflict do nothing",[id,me.id])
    return emergency(tx,me,id)
  })
 }
 // The person adds their own photos and voice. Only the crew holding this emergency adds injury photos and its own voice notes.
 async function mayAdd(tx:Tx,me:Me,id:string){
  if(me.role==='person')return rescue.guardPerson(tx,id,me.id)
  check(me.role==='ambulance'&&(await tx.query("select 1 from incidents where id=$1 and unit_id=$2 and status in ('assigned','on_scene') for update",[id,me.unitId])).length)
 }
 app.post('/api/emergencies/:id/media',async req=>{
   const id=param(req)
   const me=await db.transaction(async tx=>{
    const me=await authenticate(tx,bearer(req))
    await mayAdd(tx,me,id)
    return me
   })
   limit('media:'+me.id,25)
   const file=await media.upload(req)
   const m=await db.transaction(async tx=>{
    await mayAdd(tx,me,id)
    check(me.role==='ambulance'?['injury','voice'].includes(file.kind):file.kind!=='injury','Choose the right kind of photo.',400)
    const m=await media.save(tx,id,me.id,file)
    if(file.kind==='injury')check((await tx.query("select 1 from media where incident_id=$1 and kind='injury'",[id])).length<=4,'Four photos are enough.',409)
    return m
   })
   bus.publish()
   return m
 })
 app.get('/api/media/:id',async(req,reply)=>{
   const m=await db.transaction(async tx=>media.read(tx,param(req),await authenticate(tx,bearer(req,true))))
   return reply.type(m.mime).send(Buffer.from(m.content))
 })

 route('POST','control/emergency',['control'],async(tx,me,body)=>{
  const id=await rescue.report(tx,g,me.id,s.call.parse(body),'control')
  return emergency(tx,me,id)
 })
 route('POST','unit',['ambulance'],async(tx,me,body)=>{
  const u=s.unit.parse(body)
  await tx.query("update units set on_duty=coalesce($2,on_duty),lat=coalesce($3,lat),lng=coalesce($4,lng),seen_at=now() where id=$1",[me.unitId,u.onDuty??null,u.lat??null,u.lng??null])
  return (await units(tx,me.unitId))[0]
 })
 route('POST','emergencies/:id/respond',['ambulance'],async(tx,me,body,id)=>{
   const b=s.answer.parse(body)
   check((await tx.query("select 1 from units where id=$1 and on_duty",[me.unitId])).length,'Go on duty first.',409)
   return rescue.respond(tx,id,{...b,reason:b.reason||'Unable to go'})
 })
 const staff:Role[]=['control','ambulance'],circle:Role[]=['person',...staff]
 const action=(op:string,roles:Role[],fn:Action)=>route('POST','emergencies/:id/'+op,roles,async(tx,me,b,id,p)=>{
   await fn(tx,me,b,id,p)
   return emergency(tx,me,id)
 })
 action('seen',['control','ambulance','hospital'],(tx,me,_b,id)=>facts.seen(tx,me,id))
 action('answers',circle,(tx,me,b,id)=>facts.answers(tx,me,id,s.answers.parse(b)))
 action('dangers',['person','control'],(tx,me,b,id)=>facts.dangers(tx,me,id,s.dangers.parse(b).tags))
 action('ring',staff,(tx,me,b,id)=>facts.ring(tx,me,id,z.object({on:z.boolean()}).parse(b).on))
 action('ring/heard',['person'],(tx,me,b,id)=>facts.heard(tx,me,id,z.object({refused:z.boolean().optional()}).parse(b).refused))
 action('prompts',staff,(tx,me,b,id)=>facts.prompt(tx,me,id,z.object({card:s.promptCard}).parse(b).card))
 action('prompts/:promptId/reply',['person'],(tx,me,b,id,p)=>facts.replyPrompt(tx,me,id,s.id.parse(p.promptId),z.object({answer:s.yesNo}).parse(b).answer))
 // The address in the text message is the one control itself uses, unless PUBLIC_URL is set.
 app.post('/api/emergencies/:id/locate-link',async req=>{
  const {number}=z.object({number:s.short.optional()}).parse(req.body??{})
  const r=await run(req,['control'],(tx,me,_b,id)=>facts.locateLink(tx,me,g,id,publicUrl??req.protocol+'://'+req.host,number)) as Awaited<ReturnType<typeof facts.locateLink>>
  bus.publish()
  // Control on localhost would otherwise make a QR code that a phone cannot open.
  return publicUrl?{...r,url:publicUrl+r.url}:r
 })
 app.get('/api/locate/:token',async req=>{
  limit('locate:'+req.ip,60)
  return db.transaction(async tx=>{
   const r=await facts.located(tx,(req.params as {token:string}).token)
   return {code:r.code,expiresAt:r.expires}
  })
 })
 app.post('/api/locate/:token',async req=>{
  limit('locate:'+req.ip,60)
  const p=s.location.parse(req.body)
  await db.transaction(tx=>facts.locate(tx,(req.params as {token:string}).token,p))
  bus.publish()
  return {ok:true}
 })
 // The points are read first. No transaction is open while the route service is asked.
 route('GET','emergencies/:id/route',['ambulance','control','signals'],async(tx,me,_b,id)=>{
  if(me.role==='ambulance')check((await tx.query("select 1 from incidents where id=$1 and unit_id=$2 and status in ('assigned','on_scene')",[id,me.unitId])).length)
  const [g]=await going(tx,id)
  check(g,'No unit is driving for this emergency now.',409)
  return g
 },r=>{
  const g=r as Awaited<ReturnType<typeof going>>[number]
  return roads.find(legKey(g),g.from,g.to)
 })
 route('POST','signals/:junctionId',['signals'],async(tx,_m,b,_id,params)=>{
  const p=z.object({emergencyId:s.id,state:z.enum(['clearing','normal'])}).parse(b)
  const j=await setSignal(tx,params.junctionId,p.emergencyId,p.state)
  check(j,'This signal is no longer on the way.',409)
  return j
 })
 action('ready',['hospital'],async(tx,me,b,id)=>ward.ready(tx,me.hospitalId!,await emergency(tx,me,id),z.object({ready:z.boolean()}).parse(b).ready))
 action('arrived',['ambulance'],(tx,_m,_b,id)=>rescue.arrive(tx,id))
 action('nobody-there',['ambulance'],(tx,_m,_b,id)=>tx.query("select scene($1,'nobody_there')",[id]))
 action('ask-hospitals',['ambulance'],(tx,_m,b,id)=>rescue.ask(tx,s.transfer.parse(b),id))
 const dest=z.object({hospitalId:s.id.optional()})
 action('leave',['ambulance'],(tx,_m,b,id)=>rescue.leave(tx,id,dest.parse(b).hospitalId))
 action('assign',['control'],(tx,m,b,id)=>rescue.assign(tx,m,id,z.object({unitId:s.id}).parse(b).unitId))
 // The crew no longer sees the emergency afterwards, so there is nothing to send back.
 route('POST','emergencies/:id/replace',['control','ambulance'],async(tx,me,b,id)=>{
  const a=z.object({reason:s.text.min(1),unitId:s.id.optional()}).parse(b)
  await rescue.replace(tx,me,id,a.reason,me.role==='control'?a.unitId:undefined)
  return {ok:true}
 })
 action('note',['control'],(tx,m,b,id)=>rescue.log(tx,id,z.object({text:s.text.min(1)}).parse(b).text,m.label,true))
 action('close',['control'],async(tx,m,b,id)=>{
  const {reason}=z.object({reason:s.text.min(1)}).parse(b)
  await rescue.close(tx,id,reason,m.label)
 })
 route('POST','emergencies/:id/add-patient',['ambulance','control'],async(tx,me,_b,id)=>{
  const child=await rescue.addPatient(tx,id)
  return emergency(tx,me,child)
 })
 route('POST','referrals',['hospital'],async(tx,me,b)=>{
  const id=await rescue.refer(tx,b,s.transfer.parse(b),s.gate)
  return (await referrals(tx,me,id))[0]
 })
 route('POST','referrals/:id/withdraw',['hospital'],async(tx,_m,b,id)=>{
  await rescue.withdraw(tx,id,z.object({reason:s.text.min(1)}).parse(b).reason)
  return {ok:true}
 })
 route('POST','referrals/:id/answer',['hospital'],(tx,_m,b,id)=>{
  const a=s.reply.parse(b)
  return 'advise' in a?ward.advise(tx,id,a.advise):rescue.answer(tx,id,a)
 })
 for(const [op,act] of [['bring-to',(tx,id,b)=>ward.bringTo(tx,id,s.bringTo.parse(b))],['police',(tx,id,b)=>ward.police(tx,id,z.object({yes:z.boolean()}).parse(b).yes)]] as [string,(tx:Tx,id:string,b:unknown)=>Promise<void>][])
  route('POST','referrals/:id/'+op,['hospital'],async(tx,me,b,id)=>{
   await act(tx,id,b)
   return (await referrals(tx,me,id))[0]
  })
 route('GET','referrals/:id/slip',['hospital'],(tx,_m,_b,id)=>ward.slip(tx,id))
 for(const op of ['depart','cancel','arrived']){
  route('POST','referrals/:id/'+op,['hospital'],async(tx,me,b,id)=>{
   if(op==='arrived')await rescue.received(tx,id)
   else if(op==='depart')await rescue.depart(tx,id,dest.parse(b).hospitalId)
   else{
    const rows=await tx.query(`update requests set status='cancelled' where id=$1 and from_facility=my_facility()
      and status not in ('arrived','cancelled') returning id`,[id])
    check(rows.length,'Cannot cancel this referral.',409)
   }
   return (await referrals(tx,me,id))[0]
  })
 }
 route('POST','referrals/:id/prep',['hospital'],async(tx,me,b,id)=>{
  await rescue.prepare(tx,id,s.prep.parse(b).done)
  return (await referrals(tx,me,id))[0]
 })
 route('POST','referrals/:id/outcome',['hospital'],async(tx,me,b,id)=>{
  await rescue.outcome(tx,id,z.object({text:s.text.min(1)}).parse(b).text)
  return (await referrals(tx,me,id))[0]
 })
 route('PUT','hospital/beds',['hospital'],async(tx,me,b)=>{
  await ward.setBeds(tx,me.hospitalId!,s.bed.parse(b))
  return own(tx,me.hospitalId!)
 })
 const mine=(method:'PUT'|'POST',path:string,act:(tx:Tx,me:Me,b:unknown,id:string)=>Promise<unknown>)=>route(method,'hospital/'+path,['hospital'],async(tx,me,b,id)=>{
  await act(tx,me,b,id)
  return own(tx,me.hospitalId!)
 })
 mine('PUT','rules',(tx,me,b)=>ward.setRule(tx,me.hospitalId!,me.label,s.rule.parse(b)))
 mine('PUT','kit',(tx,me,b)=>ward.setKit(tx,me,s.kit.parse(b)))
 mine('PUT','flow',(tx,me,b)=>ward.setFlow(tx,me,s.flow.parse(b)))
 mine('PUT','on-call',(tx,me,b)=>ward.setOnCall(tx,me,s.onCall.parse(b)))
 mine('POST','casualties',(tx,me,b)=>ward.casualty(tx,me,s.casualty.parse(b)))
 mine('PUT','casualties/:id',(tx,me,b,id)=>ward.editCasualty(tx,me,id,s.casualtyPatch.parse(b)))
 route('POST','hospital/disaster',['hospital','control'],async(tx,me,b)=>{
  await ward.disaster(tx,me,s.disaster.parse(b))
  return me.role==='hospital'?own(tx,me.hospitalId!):{ok:true}
 })
 route('POST','blood-requests',['hospital'],async(tx,me,b)=>blood.oneBlood(tx,me,await blood.askBlood(tx,me.hospitalId!,s.bloodRequest.parse(b))))
 route('POST','blood-requests/:id/answer',['hospital'],(tx,_m,b,id)=>blood.answerBlood(tx,id,s.bloodAnswer.parse(b)))
 for(const [op,sql] of [['sent','select blood_send($1)'],['cancel','select blood_cancel($1)']])route('POST','blood-requests/:id/'+op,['hospital'],async(tx,me,_b,id)=>{
  await tx.query(sql,[id])
  return blood.oneBlood(tx,me,id)
 })
 route('POST','blood-requests/:id/received',['hospital'],async(tx,me,b,id)=>{
  await tx.query('select blood_receive($1,$2)',[id,z.object({from:s.id.optional()}).parse(b).from??null])
  return blood.oneBlood(tx,me,id)
 })
 route('PUT','oversight/reserve-limit',['overseer'],async(tx,_m,b)=>{
  const {percent}=z.object({percent:z.int().min(0).max(100)}).parse(b)
  await tx.query('update city_settings set reserve_percent=$1',[percent])
  return {reserveLimit:percent}
 })
 route('PUT','hospital/blood',['hospital'],async(tx,me,b)=>{
  const p=z.object({group:z.enum(groups),bags:s.count}).parse(b)
  await tx.query("update blood_stock set bags=$2,updated_at=now() where facility_id=my_facility() and blood_group=$1",[p.group,p.bags])
  return own(tx,me.hospitalId!)
 })
 route('PUT','hospital/info',['hospital'],async(tx,me,b)=>{
  const p=s.info.parse(b)
  if(p.dutyDoctor!=null)await tx.query("update facilities set duty_doctor=$1 where id=my_facility()",[p.dutyDoctor])
  if(p.services){
   await tx.query("delete from facility_services where facility_id=my_facility()")
   await tx.query("insert into facility_services select my_facility(),unnest($1::text[]) on conflict do nothing",[p.services])
  }
  if(p.roster){
   await tx.query("delete from roster where facility_id=my_facility()")
   for(const r of p.roster)await tx.query("insert into roster values(my_facility(),$1,$2,$3)",[r.team,r.name,r.onDuty])
  }
  return own(tx,me.hospitalId!)
 })
 route('POST','sms/simulate',['control'],async(tx,_m,b)=>{
  const p=z.object({number:s.short,text:s.text.min(1)}).parse(b)
  return inbound(tx,g,p.number,p.text)
 })
 route('POST','sim',['control'],async(tx,_m,b)=>{
  const p=s.sim.parse(b)
  await tx.query(`update simulation set running=coalesce($1,running),auto=coalesce($2,auto),speed=coalesce($3,speed),
    per_minute=coalesce($4,per_minute)`,[p.running??null,p.auto??null,p.speed??null,p.perMinute??null])
  return simulation(tx)
 })
 route('POST','sim/burst',['control'],async(tx,_m,b)=>{
  await burst(tx,z.object({count:z.int().min(1).max(40)}).parse(b).count)
  return simulation(tx)
 })
 route('POST','sim/reset',['control'],async tx=>{await reset(tx);return simulation(tx)})
 let trying=false
 route('GET','ai',['control'],async()=>undefined,async()=>({voice:await voiceReady(ears)}))
 app.post('/api/ai/try',async req=>{
  await db.transaction(async tx=>{
   const me=await authenticate(tx,bearer(req))
   check(me.role==='control')
  })
  check(ears,'The voice AI is not running.',503)
  check(!trying,'Another voice test is already running. Try again in a moment.',429)
  trying=true
  try{
   const file=await media.upload(req,true)
   check(await voiceReady(ears),'The voice AI is not running.',503)
   const started=Date.now()
   let text:string
   try{text=await ears.hear(file.file)}
   catch{throw new Problem('The voice AI is not running.',503)}
   return {text:text||null,signs:signs(text),ms:Date.now()-started}
  }finally{trying=false}
 })
 const findPlace=z.object({text:z.string().overwrite(t=>t.replace(/\p{Cs}/gu,'\ufffd')).trim().regex(/^[^\0]*$/u).max(4000)})
 // Pure lookup: no transaction stays open, nothing is logged, written or broadcast.
 app.post('/api/place/find',async req=>{
  await run(req,['control'],async()=>{})
  return {places:places(findPlace.parse(req.body??{}).text)}
 })
 return Object.assign(route,{run})
}
export type Route=ReturnType<typeof routes>
