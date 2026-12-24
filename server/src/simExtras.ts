// Small things that make the screens look alive. Only simulated hospitals, units and emergencies, and never one a person is using.
import {as,groups,type Tx} from './db.ts'
import {askBlood,answerBlood} from './blood.ts'
import {setSignal} from './junctions.ts'
import {emergency} from './view.ts'
import {ready,setRule} from './ward.ts'

const pick=<T>(a:readonly T[])=>a[Math.floor(Math.random()*a.length)]
const alone="(a.human_seen is null or a.human_seen<now()-interval '60 seconds')"
interface House {id:string;user:string;services:string[]}
async function house(tx:Tx,where='true',values:unknown[]=[]){
 const [h]=await tx.query<House>(`select f.id,a.id "user",array(select service from facility_services where facility_id=f.id) services from facilities f join staff s on s.facility_id=f.id
  join accounts a on a.id=s.user_id where f.simulated and ${alone} and ${where} order by random() limit 1`,values)
 return h
}

async function service(tx:Tx){
 const h=await house(tx)
 if(!h)return false
 const take=pick(['yes','yes','yes','call_first','call_first','not_now'] as const)
 return setRule(tx,h.id,'Duty desk (demo)',{need:pick(h.services) as 'general',take,reason:take==='yes'?undefined:pick(['Theatre busy (demo)','Waiting for staff (demo)','Many patients at once (demo)'])})
}
async function kit(tx:Tx){
 const h=await house(tx)
 if(!h)return false
 const rows=await tx.query(`update kit set state=case state when 'down' then 'working' else 'down' end,updated_at=now() where facility_id=$1 and item=
  (select item from kit where facility_id=$1 and state<>'none' and item<>'oxygen' order by state='down' desc,random() limit 1) returning item`,[h.id])
 return rows.length>0
}
async function flow(tx:Tx){
 const h=await house(tx)
 if(!h)return false
 await tx.query('update flow set waiting=greatest(0,waiting+$2),waiting_icu=greatest(0,waiting_icu+$3),longest_wait=greatest(5,coalesce(longest_wait,20)+$4),updated_at=now() where facility_id=$1',
  [h.id,pick([-2,-1,1,2]),pick([-1,0,0,1]),pick([-6,-3,4,7])])
 return true
}
async function offer(tx:Tx){
 const [i]=await tx.query<{id:string;lat:number;lng:number}>("select id,lat,lng from incidents where sim and status in ('assigned','on_scene') and request_id is null order by random() limit 1")
 const h=i&&await house(tx,`exists(select 1 from need_public where facility_id=f.id and need='general' and status='can_be_asked') and km(f.lat::float8,f.lng::float8,$1,$2)<9
  and not exists(select 1 from ready_offers where incident_id=$3 and facility_id=f.id)`,[i.lat,i.lng,i.id])
 if(!h)return false
 await as(tx,h.user)
 await ready(tx,h.id,await emergency(tx,{id:h.user,role:'hospital',label:'',hospitalId:h.id},i.id),true)
 return true
}
async function signal(tx:Tx){
 const [r]=await tx.query<{incident_id:string;junction_id:string}>(`select s.incident_id,s.junction_id from signal_runs s join incidents i on i.id=s.incident_id where i.sim and s.state='asked'
  and not exists(select 1 from accounts a where a.role='signals' and a.human_seen>now()-interval '60 seconds') order by s.eta limit 1`)
 return !!r&&!!await setSignal(tx,r.junction_id,r.incident_id,'clearing')
}
// One step for one simulated request: ask, answer, send, receive.
async function blood(tx:Tx){
 const [q]=await tx.query<{id:string;from_facility:string;state:string}>("select id,from_facility,state from blood_requests where sim and state not in ('received','cancelled') order by random() limit 1 for update")
 if(!q||(q.state==='open'&&Math.random()<.3)){
  const [{n}]=await tx.query<{n:number}>("select count(*)::int n from blood_requests where sim and state not in ('received','cancelled')")
  const h=n<3&&await house(tx)
  if(!h)return false
  // A hospital with somebody at the screen may be asked too. Only that person can answer.
  const targets=await tx.query<{id:string}>(`select id from (select f.id,1 o from facilities f where simulated and id<>$1 and exists(select 1 from staff s join accounts a on a.id=s.user_id where s.facility_id=f.id and ${alone}) order by random() limit 2) x
   union (select f.id from facilities f join staff s on s.facility_id=f.id join accounts a on a.id=s.user_id where not f.simulated and a.human_seen>now()-interval '60 seconds' order by random() limit 1)`,[h.id])
  if(!targets.length)return false
  await askBlood(tx,h.id,{group:pick(groups),component:pick(['red_cells','red_cells','platelets','plasma'] as const),bags:pick([1,2,3,4]),urgency:pick([1,2,3] as const),
   neededBy:new Date(Date.now()+pick([30,60,120])*60000).toISOString(),targets:targets.map(t=>t.id)},true)
  return true
 }
 const step=async(where:string)=>{
  const [t]=await tx.query<{user:string;id:string}>(`select a.id "user",f.id from blood_targets t join facilities f on f.id=t.facility_id and f.simulated join staff s on s.facility_id=f.id join accounts a on a.id=s.user_id
   where t.request_id=$1 and ${where} and ${alone} order by random() limit 1`,[q.id])
  if(t)await as(tx,t.user)
  return t
 }
 if(await step("t.step='sent'")){
  const h=await house(tx,'f.id=$1',[q.from_facility])
  if(!h)return false
  await as(tx,h.user)
  await tx.query('select blood_receive($1,null)',[q.id])
  return true
 }
 const giver=await step("t.step='promised'")
 if(giver){
  const [enough]=await tx.query(`select 1 from blood_targets t join blood_requests q on q.id=t.request_id join blood_stock b on b.facility_id=t.facility_id and b.blood_group=q.blood_group
   where t.request_id=$1 and t.facility_id=$2 and (q.component<>'red_cells' or b.bags>=t.bags)`,[q.id,giver.id])
  if(enough)await tx.query('select blood_send($1)',[q.id])
  else await answerBlood(tx,q.id,{yes:false,reason:'Used for our own patient (demo)'})
  return true
 }
 if(q.state!=='open'||!await step("t.reply='pending'"))return false
 await answerBlood(tx,q.id,Math.random()<.7?{yes:true,bags:pick([1,2,3,4])}:{yes:false,reason:'None to spare (demo)'})
 return true
}
export async function alive(tx:Tx){
 return pick([service,kit,flow,offer,offer,signal,signal,blood,blood,blood])(tx)
}
