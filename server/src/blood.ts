// Blood asked from other hospitals. A reply is only what that hospital typed; its stock is never shown.
import type {z} from 'zod'
import type {BloodRequest,Me} from '../../shared/types.ts'
import {places,type Tx} from './db.ts'
import type * as s from './schema.ts'
import {check} from './view.ts'

export async function bloodRequests(tx:Tx,facility:string,id?:string):Promise<BloodRequest[]>{
 return (await tx.query<{r:BloodRequest}>(`select jsonb_strip_nulls(jsonb_build_object('id',q.id,'code',q.code,'direction',case when q.from_facility=$1 then 'out' else 'in' end,'from',f.name,
   'group',q.blood_group,'component',q.component,'bags',q.bags,'left',case when q.state='cancelled' then 0 else blood_left(q.id) end,'neededBy',q.needed_by,'urgency',q.urgency,'state',q.state,'at',q.at,'sim',q.sim,
   'mine',case when t.request_id is not null then jsonb_build_object('reply',t.reply,'bags',t.bags,'step',t.step) end,
   'targets',case when q.from_facility=$1 then (select jsonb_agg(jsonb_build_object('id',place,'name',name,'reply',reply,'bags',bags,'step',step,'reason',reason) order by name) from blood_targets where request_id=q.id) end)) r
  from blood_requests q join facilities f on f.id=q.from_facility left join blood_targets t on t.request_id=q.id and t.facility_id=$1
  where (q.from_facility=$1 or t.request_id is not null) and ($2::uuid is null or q.id=$2)
  and ($2::uuid is not null or q.state not in ('received','cancelled') or q.at>now()-interval '1 day') order by q.at desc limit 100`,[facility,id??null])).map(x=>x.r)
}
export async function oneBlood(tx:Tx,me:Me,id:string){
 const [r]=await bloodRequests(tx,me.hospitalId!,id)
 check(r,'Blood request not found.',404)
 return r
}
export async function askBlood(tx:Tx,facility:string,b:z.infer<typeof s.bloodRequest>,sim=false){
 check(Date.parse(b.neededBy)>Date.now()-60000,'Choose a later time.',400)
 check(!b.targets.includes(facility),'Choose other hospitals.',400)
 const [{id}]=await tx.query<{id:string}>('insert into blood_requests(from_facility,blood_group,component,bags,needed_by,urgency,sim) values($1,$2,$3,$4,$5,$6,$7) returning id',
  [facility,b.group,b.component,b.bags,b.neededBy,b.urgency,sim])
 for(const place of b.targets){
  // A blood bank is a place on the map without a Zimma screen: it has to be phoned.
  const bank=places.bloodBanks.find(p=>p.id===place)
  const rows=bank?await tx.query("insert into blood_targets(request_id,place,name,reply) values($1,$2,$3,'phone') returning place",[id,place,bank.name])
   :await tx.query('insert into blood_targets(request_id,place,facility_id,name) select $1,id::text,id,name from facilities where id::text=$2 returning place',[id,place])
  check(rows.length,'Choose hospitals or blood banks from the list.',400)
 }
 return id
}
export async function answerBlood(tx:Tx,id:string,b:z.infer<typeof s.bloodAnswer>){
 return (await tx.query<{result:string}>('select blood_reply($1,$2,$3,$4) result',[id,b.yes,b.bags??null,b.reason??null]))[0]
}
