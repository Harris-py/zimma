// What a hospital's own software may do, only for hospitals control has tied to it, with the "referrals" scope.
// It sees what that hospital's own screen sees: rounded emergencies near it, and requests addressed to it.
import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {Me} from '../../shared/types.ts'
import {as,services,type DB,type Tx} from './db.ts'
import {fresh,stale,type Conn,type Handler} from './partner.ts'
import * as rescue from './rescue.ts'
import * as s from './schema.ts'
import {check,emergencies,emergency,referrals} from './view.ts'
import type {Roads} from './roads.ts'
import {roadMinutes} from './junctions.ts'
import * as ward from './ward.ts'

async function acting(tx:Tx,conn:Conn,id:string):Promise<Me>{
 check(s.id.safeParse(id).success,'Hospital not found.',404)
 const [h]=await tx.query<{user:string;name:string}>(`select s.user_id "user",f.name from facilities f join staff s on s.facility_id=f.id and s.active
  where f.id=$1 and f.connection_id=$2 order by s.user_id limit 1`,[id,conn.id])
 check(h,'This hospital is not tied to your connection.')
 await as(tx,h.user)
 return {id:h.user,role:'hospital',label:h.name+' (own system)',hospitalId:id}
}
const ok={body:{result:'ok'}}
const reply:Handler=async({tx,conn,id,second,body})=>{
 const b=s.partnerReply.parse(body),me=await acting(tx,conn,id)
 fresh(b.at)
 const [asked]=await tx.query<{reply:string;mine:boolean}>('select t.reply,r.accepted_by_facility=$2 mine from targets t join requests r on r.id=t.request_id where t.request_id=$1 and t.facility_id=$2',[s.id.parse(second),me.hospitalId])
 check(asked,'This request was not sent to that hospital.',404)
 if(b.yes&&asked.mine)return {body:{result:'accepted'},log:'duplicate'}
 const {result}=b.advise?await ward.advise(tx,second,b.advise):await rescue.answer(tx,second,{yes:b.yes!,reason:b.reason,confirmedBy:b.confirmed_by})
 return {body:{result},log:result==='closed'?'refused':'ok'}
}
const service:Handler=async({tx,conn,id,second,body})=>{
 const b=s.partnerService.parse(body),me=await acting(tx,conn,id),need=services.find(n=>n===second)
 check(need,'We do not know this service.',404)
 fresh(b.at)
 return await ward.setRule(tx,me.hospitalId!,me.label,{need,take:b.take,keep:b.keep,until:b.until},b.at)?ok:stale
}
const beds:Handler=async({tx,conn,id,body})=>{
 const {at,...b}=s.partnerBeds.parse(body),me=await acting(tx,conn,id)
 fresh(at)
 return await ward.setBeds(tx,me.hospitalId!,b,at)?ok:stale
}
const ready:Handler=async({tx,conn,id,second,body})=>{
 const b=s.partnerReady.parse(body),me=await acting(tx,conn,id)
 fresh(b.at)
 await ward.ready(tx,me.hospitalId!,await emergency(tx,me,s.id.parse(second)),b.ready)
 return ok
}
export const hospitalCalls:[string,RegExp,string,string,Handler][]=[
 ['POST',/^\/v1\/hospitals\/([^/]+)\/requests\/([^/]+)\/answer$/,'referrals','answer',reply],
 ['PUT',/^\/v1\/hospitals\/([^/]+)\/services\/([^/]+)$/,'referrals','service',service],
 ['PUT',/^\/v1\/hospitals\/([^/]+)\/beds$/,'referrals','beds',beds],
 ['POST',/^\/v1\/hospitals\/([^/]+)\/ready\/([^/]+)$/,'referrals','ready',ready]
]
export function hospitalReads(app:FastifyInstance,db:DB,who:(req:FastifyRequest)=>Promise<Conn>,roads:Roads){
 const read=(path:string,fn:(tx:Tx,me:Me)=>Promise<object[]>)=>app.get('/v1/hospitals/:id/'+path,async req=>{
  const c=await who(req)
  return db.transaction(async tx=>{
   const [now]=await tx.query<Conn>('select id,name,is_on "on",scopes from connections where id=$1',[c.id])
   check(now?.on,'This connection is off.')
   check(now.scopes.includes('referrals'),'This connection may not do that.')
   await tx.query('update connections set last_seen=now() where id=$1',[c.id])
   return {items:await fn(tx,await acting(tx,now,(req.params as {id:string}).id))}
  })
 })
 read('nearby',async(tx,me)=>(await ward.nearby(tx,me.hospitalId!,await emergencies(tx,me)))
  .map(n=>({zimma_id:n.id,code:n.code,kind:n.kind,status:n.status,lat:n.lat,lng:n.lng,area:n.place?.en,km:n.km,eta_min:n.etaMin,needs:n.needs,sim:n.sim||undefined,ready:n.ready})))
 // Photos and names stay on Zimma's own screen. The note only while the hospital is asked, or has said yes.
 read('requests',async(tx,me)=>(await roadMinutes(tx,roads,{referrals:await referrals(tx,me)})).referrals.filter(r=>r.direction==='in').map(r=>{
  const mine=r.goingTo===me.hospitalId,waiting=r.status==='open'&&['pending','advised'].includes(r.myReply??'')
  return {request_id:r.id,code:r.code,from:r.from,from_kind:r.fromKind,needs:r.needs,urgency:r.urgency,age:r.age,at:r.at,
   status:mine?r.status==='departed'?'on_the_way':r.status:waiting?'waiting':['declined','no_answer','advised'].includes(r.myReply??'')?r.myReply:'closed',
   eta_min:mine?r.etaMin:undefined,...(mine||waiting?{note:r.note,treatment:r.treatment,blood:r.blood,condition:r.condition,tests:r.tests}:{})}
 }))
}
