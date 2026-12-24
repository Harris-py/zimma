import {randomUUID} from 'node:crypto'
import type {Kind,Point,Profile,Sim} from '../../shared/types.ts'
import {as,bloodShare,groups,type DB,type Tx} from './db.ts'
import {identity} from './auth.ts'
import {blank,distance,simulation} from './view.ts'
import {ask,answer,leave,report,respond} from './rescue.ts'
import {dropSimSignals} from './junctions.ts'
import {alive} from './simExtras.ts'
import {advise,bringTo} from './ward.ts'
import type {Roads} from './roads.ts'
import {kinds} from './schema.ts'

// Approximate corridors along Canal Road, Ferozepur Road, Mall Road and Jail Road.
const roads=[[31.465,74.245,31.58,74.38],[31.455,74.349,31.56,74.321],
 [31.57,74.308,31.548,74.371],[31.539,74.301,31.535,74.361]]
const pick=<T>(a:readonly T[])=>a[Math.floor(Math.random()*a.length)]
function blood(){
 let n=Math.random()*Object.values(bloodShare).reduce((a,b)=>a+b)
 return groups.find(g=>(n-=bloodShare[g])<0)??'B+'
}
function location(){
 const [a,b,c,d]=pick(roads),t=Math.random(),spread=Math.random()<.8?.004:.055
 return {lat:a+(c-a)*t+spread*(Math.random()-.5),lng:b+(d-b)*t+spread*(Math.random()-.5)}
}
async function create(tx:Tx){
 const id=await identity(tx,'sim:'+randomUUID(),true)
 const profile:Profile={...blank,share:true,name:pick(['Amina','Hassan','Ali','Maryam','Farah','Yasir'])+' (demo)',
   age:8+Math.floor(Math.random()*76),blood:blood(),conditions:pick([[],['Asthma'],['Diabetes']]),
   allergies:pick([[],['Penicillin']])}
 await tx.query("insert into profiles values($1,$2)",[id,JSON.stringify(profile)])
 const kind=pick(kinds)
 const incident=await report(tx,{},id,{...location(),kind,people:1,demo:true,note:{
   ill:'Feeling unwell',crash:'Road collision',fall:'Fell at home',hurt:'Injured arm',other_person:'A passerby needs help'
 }[kind]+' (demo)'},'sim')
 // About half of the invented callers answer the questions and describe the place.
 const roll=Math.random()   // most people are awake and breathing
 if(Math.random()<.55)await tx.query('update incidents set answers=$2,battery=$3,landmark=$4,dangers=$5 where id=$1 and sim',[incident,
  JSON.stringify({awake:roll<.03?'no':roll<.1?pick(['no','unsure']):'yes',breathing:roll<.03?'no':roll<.06?'unsure':'yes',bleeding:pick(['yes','no','no','no','no']),by:'person',at:new Date().toISOString()}),
  5+Math.floor(Math.random()*95),pick(['Blue gate beside the pharmacy (demo)','Opposite the petrol pump (demo)','Second floor, white building (demo)',null]),
  kind==='crash'?pick([['crash'],['crash'],['crash','trapped'],['crash','fire']]):[]])
}

export async function burst(tx:Tx,count:number){
 await tx.query('select * from simulation for update')
 const sim=await simulation(tx)
 for(let i=0;i<Math.min(40-sim.active,count);i++)await create(tx)
}
export async function reset(tx:Tx){
 await tx.query('update simulation set running=false,credit=0')
 await dropSimSignals(tx)
 await tx.query('delete from blood_requests where sim')
 // Closing first tells connected partners. The rows are then removed.
 await tx.query("update incidents set status='closed',closed_at=now() where sim and status not in ('closed','false_alarm')")
 await tx.exec('set constraints all immediate; set constraints all deferred')
 await tx.query("update requests set status='cancelled' where status not in ('arrived','cancelled') and id in (select request_id from incidents where sim)")
 // Undo only simulated admissions. Keep staff edits and real admissions.
 await tx.query(`with used as (select going_to,bed_kind(needs) bed,count(*)::int n from requests r join incidents i
    on i.request_id=r.id where i.sim and r.status='arrived' and r.accepted_by_facility=r.going_to group by 1,2)
    update beds b set occupied=greatest(0,b.occupied-used.n) from used where b.facility_id=going_to and b.bed=used.bed`)
 await tx.query('delete from events where request_id in (select request_id from incidents where sim)')
 const refs=await tx.query<{request_id:string}>('delete from incidents where sim returning request_id')
 await tx.query('delete from requests where id=any($1::uuid[])',[refs.map(r=>r.request_id).filter(Boolean)])
 await tx.query('delete from auth.users where id in (select id from accounts where sim)')
 await tx.query("update units set on_duty=false where sim and not exists(select 1 from incidents i where i.unit_id=units.id and i.status in ('assigned','on_scene'))")
}

interface Run extends Point{
 id:string; status:string; kind:Kind; unit_id:string; crew:string; ulat:number; ulng:number; sim_seconds:number
 request_id:string|null; phase:string|null; destlat:number; destlng:number; receiving:string|null; age:number
}
async function advance(tx:Tx,id:string,speed:number,roads:Roads){
 // Recheck presence and ownership inside every short step, even between ticks.
 const [r]=await tx.query<Run>(`select i.*,u.user_id crew,u.lat ulat,u.lng ulng,q.status phase,
  f.lat::float8 destlat,f.lng::float8 destlng,h.id receiving,(p.data->>'age')::int age
  from incidents i join units u on u.id=i.unit_id and u.sim join accounts a on a.id=u.user_id
  left join profiles p on p.owner_id=i.reporter left join requests q on q.id=i.request_id
  left join facilities f on f.id=q.going_to and f.simulated left join staff s on s.facility_id=f.id
  left join accounts h on h.id=s.user_id and (h.human_seen is null or h.human_seen<now()-interval '60 seconds')
  where i.id=$1 and i.status in ('assigned','on_scene') and (a.human_seen is null or a.human_seen<now()-interval '60 seconds')
  for update of i,u,a`,[id])
 if(!r)return
 await as(tx,r.crew)
 const seconds=r.sim_seconds+speed
 let step=false
 if(r.status==='assigned'||r.phase==='departed'){
   if(r.phase==='departed'&&!r.receiving)return
   const dest=r.status==='assigned'?r:{lat:r.destlat,lng:r.destlng}
   const from={lat:r.ulat,lng:r.ulng}
   const fraction=Math.min(1,(28*speed/3600)/Math.max(distance(from,dest),.00001))
   // Along the road when we know it, otherwise straight ahead.
   const next=(fraction<1&&roads.ahead(id+(r.status==='assigned'?'to_patient':'to_hospital'),from,dest,28000*speed/3600))||
    {lat:from.lat+fraction*(dest.lat-from.lat),lng:from.lng+fraction*(dest.lng-from.lng)}
   await tx.query('update units set lat=$2,lng=$3,seen_at=now() where id=$1',[r.unit_id,next.lat,next.lng])
   if(fraction===1){
    if(r.status==='assigned')await tx.query("select scene($1,'on_scene')",[id])
    else{
     await as(tx,r.receiving!)
     await tx.query("select move($1,'arrived')",[r.request_id])
    }
    step=true
   }
 }else if(!r.request_id&&seconds>=5){
   const targets=await tx.query<{id:string}>(`select id from facilities where simulated order by km(lat::float8,lng::float8,$1,$2) limit 3`,[r.lat,r.lng])
   await ask(tx,{needs:[r.kind==='ill'?'general':'trauma'],urgency:2,age:r.age<16?'child':r.age>65?'elderly':'adult',
      note:'Patient assessment (demo)',reason:'',treatment:'First aid (demo)',targets:targets.map(t=>t.id)},id)
   step=true
 }else if(r.phase==='accepted'&&seconds>=5){
   await leave(tx,id); step=true
 }else if(r.phase==='escalated'||(r.phase==='open'&&seconds>=60)){
   const [dest]=await tx.query<{id:string}>('select id from facilities where safety_net and simulated order by km(lat::float8,lng::float8,$1,$2) limit 1',[r.lat,r.lng])
   await leave(tx,id,dest.id);step=true
 }else if(r.phase==='open'&&seconds>=10){
   const [h]=await tx.query<{id:string;available:boolean}>(`select a.id,b.usable>b.reserve available from targets t
     join staff s on t.facility_id=s.facility_id join accounts a on s.user_id=a.id join facilities f on s.facility_id=f.id
     join requests q on q.id=t.request_id join beds b on b.facility_id=f.id and b.bed=bed_kind(q.needs)
     where t.request_id=$1 and t.reply='pending' and f.simulated and (a.human_seen is null or a.human_seen<now()-interval '60 seconds')
     order by km(f.lat::float8,f.lng::float8,$2,$3) limit 1 for update of a,b`,[r.request_id,r.lat,r.lng])
   if(h){
    await as(tx,h.id)
    const yes=h.available&&Math.random()>.2
    if(!yes&&Math.random()<.4)await advise(tx,r.request_id!,{needs:[pick(['burns','neurosurgery','orthopaedic'] as const)],text:'Better at a specialist unit (demo)'})
    else await answer(tx,r.request_id!,yes?{yes,confirmedBy:'Dr Noor (demo)'}:{yes,reason:pick(['No free bed (demo)','No surgeon now (demo)','Please try another hospital (demo).'])})
    if(yes)await bringTo(tx,r.request_id!,{spot:pick(['resus','surgical','medical'] as const),gate:'Gate '+pick([1,2])})
    step=yes
   }
 }
 await tx.query('update incidents set sim_seconds=$2 where id=$1',[id,step?0:seconds])
}

// A simulated ambulance that was asked, is on duty, is not busy, and has nobody at its screen.
const free=`o.state in ('offered','missed') and u.sim and u.on_duty and (a.human_seen is null or a.human_seen<now()-interval '60 seconds')
  and not exists(select from incidents j where j.unit_id=u.id and j.status in ('assigned','on_scene'))`

export async function simulate(db:DB,roads:Roads){
 const [settings]=await db.query<Sim>('select running,auto,speed from simulation')
 if(!settings.running)return false
 const count=await db.transaction(async tx=>{
   if(settings.auto)await tx.query(`update units set on_duty=true,seen_at=now() where sim and user_id in
     (select id from accounts where human_seen is null or human_seen<now()-interval '60 seconds')`)
   const [r]=await tx.query<{n:number}>(`select (credit+per_minute*speed)/60 n from simulation for update`)
   await tx.query('update simulation set credit=(credit+per_minute*speed)%60')
   return r.n
 })
 for(let i=0;i<count;i++)await db.transaction(tx=>burst(tx,1))
 if(!settings.auto)return count>0
 let busy=false,failure:unknown
 if(Math.random()<settings.speed/40)try{busy=await db.transaction(alive)}catch(e){failure=e}
 const speed=settings.speed
 // One pass for everybody who waits. Only those with a free simulated ambulance get their own transaction.
 const waiting=await db.transaction(async tx=>{
   const [run]=await tx.query("select 1 from simulation where running and auto for share")
   if(!run)return
   const open=await tx.query<{id:string;sim_seconds:number}>("update incidents set sim_seconds=sim_seconds+$1 where sim and status='open' returning id,sim_seconds",[speed])
   const again=open.filter(i=>i.sim_seconds>=20&&i.sim_seconds%20<speed).map(i=>i.id)
   if(again.length)await tx.query('select offer_nearest(id) from unnest($1::uuid[]) id',[again])
   return {again:again.length,ready:await tx.query<{id:string}>(`select i.id from incidents i where i.sim and i.status='open' and i.sim_seconds>=4 and exists(
     select 1 from offers o join units u on o.unit_id=u.id join accounts a on u.user_id=a.id where o.incident_id=i.id and ${free}) order by i.created_at`)}
 })
 if(!waiting)return count>0
 const step=async(work:(tx:Tx)=>Promise<unknown>)=>{try{await db.transaction(async tx=>{
   const [run]=await tx.query("select 1 from simulation where running and auto for share")
   if(run)await work(tx)
 })}catch(e){failure??=e}}   // One bad record must not hold up the others.
 for(const {id} of waiting.ready)await step(async tx=>{
   const [u]=await tx.query<{id:string}>(`select a.id from offers o join units u on o.unit_id=u.id join accounts a on u.user_id=a.id
      where o.incident_id=$1 and ${free} order by o.km limit 1 for update of a,u`,[id])
   if(!u)return
   await as(tx,u.id)
   await respond(tx,id,{yes:true})
   await tx.query("update incidents set sim_seconds=0 where id=$1",[id])
 })
 const moving=await db.query<{id:string}>(`select i.id from incidents i join units u on i.unit_id=u.id
   where u.sim and i.status in ('assigned','on_scene') order by i.created_at`)
 for(const {id} of moving)await step(tx=>advance(tx,id,speed,roads))
 if(failure)throw failure
 return busy||count>0||waiting.again+waiting.ready.length>0||moving.length>0
}
