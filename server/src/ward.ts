// What a hospital keeps about itself: rules, kit, flow, who is on call, disaster mode. Everything here stays inside own(), except need_public.
import type {z} from 'zod'
import type {Disaster,Emergency,Flow,Kit,Me,Nearby,Need,OwnRule,Shift,Slip,State} from '../../shared/types.ts'
import type {Tx} from './db.ts'
import type * as s from './schema.ts'
import {check,distance,Problem} from './view.ts'

const clean=<T extends object>(rows:T[])=>rows.map(r=>Object.fromEntries(Object.entries(r).filter(([,v])=>v!==null)) as T)
const today="date_trunc('day',now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi'"
// Patients who come and go through Zimma are counted on top of the last typed number.
const flowSql=`select f.waiting,f.waiting_icu "waitingIcu",f.longest_wait "longestWaitMin",f.updated_at "updatedAt",f.updated_at<=now()-interval '2 hours' old,
 greatest(0,f.in_er+(select count(*) from requests where going_to=$1 and arrived_at>f.in_er_at)-(select count(*) from requests where from_facility=$1 and departed_at>f.in_er_at))::int "inEr",
 (case when f.arrived_at>=${today} then f.arrived else 0 end+(select count(*) from requests where going_to=$1 and arrived_at>greatest(f.arrived_at,${today})))::int "arrivedToday",
 (case when f.sent_at>=${today} then f.sent else 0 end+(select count(*) from requests where from_facility=$1 and departed_at>greatest(f.sent_at,${today})))::int "sentToday"
 from flow f where facility_id=$1`

export async function own(tx:Tx,id:string):Promise<Partial<NonNullable<State['own']>>>{
 const rules=clean(await tx.query<OwnRule>(`select n.need,coalesce(r.take,'yes') take,coalesce(r.keep,0) keep,r.until,r.reason,coalesce(r.by,'') by,coalesce(r.updated_at,b.updated_at,now()) "updatedAt",
   r.updated_at is not null and r.updated_at<=now()-interval '2 hours' and coalesce(r.until<=now(),true) old
  from need_public n left join rules r on r.facility_id=n.facility_id and r.need=n.need left join beds b on b.facility_id=n.facility_id and b.bed=bed_kind(array[n.need])
  where n.facility_id=$1 and (r.need is not null or exists(select 1 from facility_services where facility_id=$1 and service=n.need)) order by n.need`,[id]))
 const kit=await tx.query<Kit>(`select item,state,updated_at "updatedAt",updated_at<=now()-interval '2 hours' old from kit where facility_id=$1 order by item`,[id])
 const flow=clean(await tx.query<Flow>(flowSql,[id]))[0]
 const [now,previous]=await tx.query<Shift>(`select shift,dms,cmo,unit_medical "unitMedical",unit_surgical "unitSurgical",since from on_call where facility_id=$1 order by id desc limit 2`,[id])
 const [d]=await tx.query<Disaster>(`select started_at since,confirmed_by "confirmedBy",reason,coalesce((select jsonb_agg(jsonb_build_object('id',id,'severity',severity,'area',area,
   'police',police,'handedOver',handed_over,'at',at) order by at desc) from casualties where disaster_id=d.id),'[]') casualties from disasters d where facility_id=$1 and ended_at is null`,[id])
 const [{limit}]=await tx.query<{limit:number}>('select reserve_percent "limit" from city_settings')
 return {rules,kit,flow,onCall:now&&{...now,...(previous?{previous}:{})},disaster:d,reserveLimit:limit}
}

export async function setRule(tx:Tx,facility:string,by:string,b:z.infer<typeof s.rule>,at?:string){
 const [has]=await tx.query("select 1 from facility_services where facility_id=$1 and service=$2 union select 1 where $2='general'",[facility,b.need])
 check(has,'Add this service to your list first.',409)
 const rows=await tx.query(`insert into rules(facility_id,need,take,keep,until,reason,by,updated_at) values($1,$2,coalesce($3,'yes'),coalesce($4,0),$5,$6,$7,coalesce($8::timestamptz,now()))
  on conflict(facility_id,need) do update set take=coalesce($3,rules.take),keep=coalesce($4,rules.keep),by=$7,updated_at=excluded.updated_at,
   -- A new state starts clean: an old end time or reason would no longer be true.
   until=case when $9 or $3::text is not null then excluded.until else rules.until end,reason=case when $10 or $3::text is not null then excluded.reason else rules.reason end
  where $8::timestamptz is null or rules.updated_at<=$8::timestamptz returning need`,
  [facility,b.need,b.take??null,b.keep??null,b.until??null,b.reason||null,by,at??null,b.until!==undefined,b.reason!==undefined])
 return rows.length>0
}
export async function setBeds(tx:Tx,facility:string,p:z.infer<typeof s.bed>,at?:string){
 const [b]=await tx.query<{held:number;down:number}>('select held,down from beds where facility_id=$1 and bed=$2 for update',[facility,p.bed])
 check(!b?.held||p.occupied+(p.down??b.down)>p.total||p.occupied+(p.down??b.down)+b.held<=p.total,'A bed is held for a patient on the way. If you cannot keep it, phone the control room.',409)
 const rows=await tx.query(`update beds set total=$3,occupied=$4,reserve=least($5,$3*(select reserve_percent from city_settings)/100),down=coalesce($6,down),updated_at=coalesce($7::timestamptz,now())
  where facility_id=$1 and bed=$2 and ($7::timestamptz is null or updated_at<=$7::timestamptz) returning bed`,[facility,p.bed,p.total,p.occupied,p.reserve,p.down??null,at??null])
 return rows.length>0
}
export async function setKit(tx:Tx,me:Me,b:z.infer<typeof s.kit>){
 await tx.query('insert into kit(facility_id,item,state) values($1,$2,$3) on conflict(facility_id,item) do update set state=excluded.state,updated_at=now()',[me.hospitalId,b.item,b.state])
}
export async function setFlow(tx:Tx,me:Me,b:z.infer<typeof s.flow>){
 await tx.query('insert into flow(facility_id) values($1) on conflict do nothing',[me.hospitalId])
 await tx.query(`update flow set in_er=coalesce($2,in_er),in_er_at=case when $2::int is null then in_er_at else now() end,arrived=coalesce($3,arrived),arrived_at=case when $3::int is null then arrived_at else now() end,
  sent=coalesce($4,sent),sent_at=case when $4::int is null then sent_at else now() end,waiting=coalesce($5,waiting),waiting_icu=coalesce($6,waiting_icu),
  longest_wait=case when $8 then $7 else longest_wait end,updated_at=now() where facility_id=$1`,
  [me.hospitalId,b.inEr??null,b.arrivedToday??null,b.sentToday??null,b.waiting??null,b.waitingIcu??null,b.longestWaitMin??null,b.longestWaitMin!==undefined])
}
export async function setOnCall(tx:Tx,me:Me,b:z.infer<typeof s.onCall>){
 const f=[me.hospitalId,b.shift,b.dms,b.cmo,b.unitMedical,b.unitSurgical]
 const [last]=await tx.query<{id:string;shift:string}>('select id,shift from on_call where facility_id=$1 order by id desc limit 1',[me.hospitalId])
 if(last&&last.shift===b.shift&&!b.handOver)await tx.query('update on_call set shift=$2,dms=$3,cmo=$4,unit_medical=$5,unit_surgical=$6 where facility_id=$1 and id=$7',[...f,last.id])
 else await tx.query('insert into on_call(facility_id,shift,dms,cmo,unit_medical,unit_surgical) values($1,$2,$3,$4,$5,$6)',f)
}

const same=(a:string,b:string)=>a.trim().toLowerCase().replace(/\s+/g,' ')===b.trim().toLowerCase().replace(/\s+/g,' ')
export async function disaster(tx:Tx,me:Me,b:z.infer<typeof s.disaster>){
 const id=me.role==='control'?b.hospitalId:me.hospitalId
 check(id,'Choose a hospital.',400)
 check(!b.hospitalId||b.hospitalId===id,'Choose your own hospital.')
 await tx.query('select 1 from facilities where id=$1 for update',[id])
 const [d]=await tx.query<{id:string;confirmed_by:string}>('select id,confirmed_by from disasters where facility_id=$1 and ended_at is null',[id])
 if(b.on){
  check(me.role==='hospital','Only the hospital can start this.')
  check(b.reason,'Write the reason.',400)
  check(!d||same(d.confirmed_by,b.confirmedBy),'Disaster mode is already on.',409)
  if(!d)await tx.query('insert into disasters(facility_id,confirmed_by,reason) values($1,$2,$3)',[id,b.confirmedBy,b.reason])
  return
 }
 check(d,'This is not switched on.',409)
 check(me.role==='control'||same(d.confirmed_by,b.confirmedBy),'Only the person who started it, or the control room, can end it.')
 await tx.query('update disasters set ended_at=now(),ended_by=$2 where id=$1',[d.id,b.confirmedBy])
}
export async function casualty(tx:Tx,me:Me,b:z.infer<typeof s.casualty>){
 const rows=await tx.query('insert into casualties(disaster_id,severity,area,police) select id,$2,$3,$4 from disasters where facility_id=$1 and ended_at is null returning id',[me.hospitalId,b.severity,b.area,b.police])
 check(rows.length,'Switch on disaster mode first.',409)
}
export async function editCasualty(tx:Tx,me:Me,id:string,b:z.infer<typeof s.casualtyPatch>){
 const rows=await tx.query(`update casualties set severity=coalesce($3,severity),area=coalesce($4,area),police=coalesce($5,police),handed_over=coalesce($6,handed_over)
  where id=$2 and disaster_id in (select id from disasters where facility_id=$1 and ended_at is null) returning id`,[me.hospitalId,id,b.severity??null,b.area??null,b.police??null,b.handedOver??null])
 check(rows.length,'Not found on your list.',404)
}

const wants:Record<Emergency['kind'],Need[]>={crash:['trauma','general'],fall:['trauma','orthopaedic','general'],hurt:['trauma','general'],ill:['cardiac','general'],other_person:['general']}
interface Place {lat:number;lng:number;open:Need[]}
async function place(tx:Tx,id:string){
 const [h]=await tx.query<Place>(`select lat::float8 lat,lng::float8 lng,array(select p.need from need_public p where p.facility_id=f.id and p.status is not null
   and coalesce((select take from rules r where r.facility_id=f.id and r.need=p.need and (r.until is null or r.until>now())),'yes')<>'not_now') open from facilities f where id=$1`,[id])
 return h
}
const matching=(h:Place,e:Emergency)=>(e.needs?.length?e.needs:wants[e.kind]).filter(n=>h.open.includes(n))
const near=(h:Place,e:Emergency)=>['open','assigned','on_scene'].includes(e.status)&&!e.hospital&&distance(h,e)/1.35<=10&&matching(h,e).length>0
// Built from the already rounded list, so a distance cannot give the exact place away.
export async function nearby(tx:Tx,id:string,list:Emergency[]):Promise<Nearby[]>{
 const h=await place(tx,id)
 const mine=new Map((await tx.query<{id:string;until:string}>("select incident_id id,at+interval '15 minutes' until from ready_offers where facility_id=$1 and at>now()-interval '15 minutes'",[id])).map(r=>[r.id,r.until]))
 return list.filter(e=>near(h,e)).map(e=>{
  const lat=+e.lat.toFixed(2),lng=+e.lng.toFixed(2),km=distance(h,{lat,lng})
  return {id:e.id,code:e.code,kind:e.kind,status:e.status,lat,lng,place:e.exact?undefined:e.place,km:Math.round(km*10)/10,etaMin:Math.ceil(km*60/28),needs:e.needs,sim:e.sim,ready:mine.has(e.id),readyUntil:mine.get(e.id)}
 }).sort((a,b)=>a.km-b.km)
}
// An offer, not a hold. The crew still has to ask.
export async function ready(tx:Tx,id:string,e:Emergency,on:boolean){
 if(!on){await tx.query('delete from ready_offers where incident_id=$1 and facility_id=$2',[e.id,id]);return}
 const h=await place(tx,id)
 check(near(h,e),'This emergency is not near you, or has a hospital.',409)
 const needs=matching(h,e)
 const [free]=await tx.query("select 1 from need_public where facility_id=$1 and need=any($2::text[]) and status='can_be_asked'",[id,needs])
 check(free,'You are at your reserve, or your numbers are old. Check them first.',409)
 await tx.query('insert into ready_offers(incident_id,facility_id,needs) values($1,$2,$3) on conflict(incident_id,facility_id) do update set at=now(),needs=excluded.needs',[e.id,id,needs])
}

export async function advise(tx:Tx,id:string,a:z.infer<typeof s.advice>){
 return (await tx.query<{result:string}>('select advise($1,$2,$3) result',[id,a.needs,a.text||null]))[0]
}
export async function bringTo(tx:Tx,id:string,b:z.infer<typeof s.bringTo>){
 const rows=await tx.query("update requests set bring_spot=$2,bring_gate=$3 where id=$1 and going_to=my_facility() and status in ('accepted','departed') returning id",[id,b.spot,b.gate||null])
 check(rows.length,'Only the hospital receiving this patient can do that.',409)
}
export async function police(tx:Tx,id:string,yes:boolean){
 const rows=await tx.query("update requests set police_case=$2 where id=$1 and going_to=my_facility() and status in ('accepted','departed','arrived') returning id",[id,yes])
 check(rows.length,'Only the hospital receiving this patient can do that.',409)
}
export async function slip(tx:Tx,id:string):Promise<Slip>{
 const [r]=await tx.query<{code:string;age:Slip['age'];blood:Slip['blood']|null;treatment:string;at:string;card:{blood:Slip['blood'];allergies:string[];noneKnown?:string[]}|null}>(`
  select coalesce(i.code,r.ref_code) code,r.age_band age,r.blood_group blood,r.treatment_given treatment,coalesce(r.arrived_at,r.departed_at,r.accepted_at) at,
   (select c from patient_card(i.id,i.reporter) c where c->>'share'='true') card
  from requests r left join incidents i on i.request_id=r.id where r.id=$1 and r.accepted_by_facility=my_facility() and r.status in ('accepted','departed','arrived')`,[id])
 if(!r)throw new Problem('Only the hospital receiving this patient can print this.',404)
 const typed=r.card?.blood&&r.card.blood!=='unknown'?r.card.blood:r.blood??undefined
 return {code:r.code,age:r.age,blood:typed,allergies:r.card?.allergies??[],allergiesNoneKnown:r.card?.allergies.length===0&&!!r.card.noneKnown?.includes('allergies'),
  treatment:r.treatment,at:r.at,text:'Blood group is what the person told us. Cross-match.'}
}
