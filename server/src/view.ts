import type {Emergency, Hospital, Me, Point, Profile, Referral, Sim, State, Unit, Stats, Sms} from '../../shared/types.ts'
import {center, type Tx} from './db.ts'
import {placeName} from './place.ts'
import {junction} from './junctions.ts'
import * as ward from './ward.ts'
import {loved} from './family.ts'
import {bloodRequests} from './blood.ts'
import {oversight} from './oversight.ts'

export class Problem extends Error {
  constructor(message:string,readonly statusCode=400){super(message)}
}
export function check(value:unknown,message="You can't do that.",code=403):asserts value {
  if(!value) throw new Problem(message,code)
}
export const iso=()=>new Date().toISOString()
export const blank:Profile={name:'',phone:'',blood:'unknown',allergies:[],conditions:[],medicines:[],notes:'',contacts:[],share:false}
// A phone without a fix may send 0,0, a point in the sea. It is never a place.
export const nowhere=(p:Point)=>Math.abs(p.lat)<.01&&Math.abs(p.lng)<.01
export function distance(a:Point,b:Point){
  const rad=Math.PI/180
  return 1.35*12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a.lat-b.lat)*rad/2)**2+
    Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2)))
}
export function estimate(a:Point,b:Point){
  const km=distance(a,b)
  return {km:Math.round(km*100)/100,etaMin:Math.ceil(km*60/28)}
}
export async function network(tx:Tx){
  return (await tx.query<{online:boolean}>('select network_on($1,$2) online',[center.lat,center.lng]))[0].online
}
export async function simulation(tx:Tx){
  return (await tx.query<Sim>(`select running,per_minute "perMinute",speed,auto,counts.* from simulation,
    (select count(*)::int created,count(*) filter(where status not in ('closed','false_alarm'))::int active,
      count(*) filter(where status in ('closed','false_alarm'))::int closed from incidents where sim) counts`))[0]
}

type Row=Omit<Emergency,'unit'|'hospital'|'exact'> & {
  unitId:string|null; service:string; label:string; ulat:number; ulng:number
  hid:string|null; hname:string; confirmed:string|null; privileged:boolean; owner:boolean; unknown:boolean
  seenAt:Emergency['seen']; ring:Emergency['ring']; locate:Emergency['locate']; next:{id:string;eta:number;state:'normal'|'asked'|'clearing'}|null
}
export async function emergencies(tx:Tx,me:Me,id?:string):Promise<Emergency[]>{
  const control=me.role==='control', person=me.role==='person'
  // Scope first, then construct the public shape explicitly. Joined reporters
  // can only retrieve their own card and attachments.
  const rows=await tx.query<Row>(`
    with visible as (
      select i.*,i.reporter=$1 "owner",r.going_to hid,r.needs,r.bring_spot,r.bring_gate,
        r.confirmed_by confirmed,r.accepted_at yes_at,r.arrived_at handed_at,r.status phase, f.name hname,
        coalesce($2 or (i.unit_id=$3 and i.status not in ('closed','false_alarm'))
          or (r.accepted_by_facility=$4 and r.status<>'cancelled'),false) privileged
      from incidents i left join requests r on r.id=i.request_id left join facilities f on f.id=r.going_to
      where ${id?'i.id=$5':'$5::uuid is null'} and
      ($2 or ($6 and exists(select 1 from incident_reports p where p.incident_id=i.id and p.reporter=$1))
        or (not $6 and (i.status in ('open','assigned','on_scene') or i.unit_id=$3 or r.accepted_by_facility=$4)))
      and ($5::uuid is not null or i.status not in ('closed','false_alarm') or i.id in (select id from incidents e
        where e.status in ('closed','false_alarm') and (($6 and exists(select 1 from incident_reports p where p.incident_id=e.id and p.reporter=$1)) or (not $6 and e.closed_at>now()-interval '1 day'))
        order by e.closed_at desc limit 100))
    )
    select i.id,i.code,i.kind,case when i.phase='departed' then 'to_hospital' else i.status::text end status,
      i.created_at at,i.sim,i.demo,i.lat,i.lng,i.accuracy_m "accuracyM",i.location_at "locationAt",
      i.channel source,i.note,i.people,i.reports,i.suspect,i.needs_human "needsHuman",i.check_until "checkUntil",
      case when i.safe_at is not null then jsonb_build_object('by',i.safe_by,'at',i.safe_at) end "saysSafe",
      i.sensor,i.unit_id "unitId",u.service,u.label,u.lat ulat,u.lng ulng,i.hid,i.hname,i.confirmed,i.privileged,i.owner,i.unknown_location "unknown",
      case when i.connection_id is not null and i.privileged then (select jsonb_build_object('name',c.name,'theirId',p.external_id)
        from connections c join partner_ids p on p.partner=c.id::text where c.id=i.connection_id and p.incident_id=i.id limit 1) end partner,
      case when $6 then (select client_id from submission_keys where incident_id=i.id and owner_id=$1 limit 1) end "clientId",
      jsonb_strip_nulls(jsonb_build_object('controlAt',i.seen_control,'unitAt',i.seen_unit,'hospitalAt',i.seen_hospital)) "seenAt",i.answers,i.battery,i.landmark,
      case when $2 or $6 or i.unit_id=$3 or ($4::uuid is not null and i.privileged) or (i.status='open' and exists(select 1 from offers where incident_id=i.id and unit_id=$3 and state in ('offered','missed'))) then nullif(i.dangers,'{}') end dangers,
      case when $2 or i.owner then jsonb_strip_nulls(jsonb_build_object('seen',least(i.seen_control,i.seen_unit),'accepted',i.accepted_at,'arrived',i.on_scene_at,'hospitalYes',i.yes_at,'handedOver',i.handed_at)) end times,
      case when i.ring_until is not null then jsonb_strip_nulls(jsonb_build_object('until',i.ring_until,'heardAt',i.ring_heard,'refused',nullif(i.ring_refused,false))) end ring,
      case when i.privileged or i.owner then (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',id,'card',card,'at',at,'answer',answer,'answeredAt',answered_at)) order by at)
        from prompts where incident_id=i.id) end prompts,
      case when $2 then (select jsonb_strip_nulls(jsonb_build_object('sentAt',max(sent_at),'sharedAt',max(shared_at))) from locate_links where incident_id=i.id having count(*)>0) end locate,
      case when i.privileged and i.bring_spot is not null then jsonb_strip_nulls(jsonb_build_object('spot',i.bring_spot,'gate',i.bring_gate)) end "bringTo",
      case when i.privileged and $4::uuid is null and i.hid is null then (select jsonb_agg(jsonb_build_object('hospitalId',f.id,'name',f.name,'until',o.at+interval '15 minutes') order by o.at)
        from ready_offers o join facilities f on f.id=o.facility_id where o.incident_id=i.id and o.at>now()-interval '15 minutes'
        and exists(select 1 from need_public where facility_id=f.id and need=any(o.needs) and status='can_be_asked')) end ready,
      case when i.privileged and $4::uuid is null then (select jsonb_build_object('id',junction_id,'eta',eta,'state',state) from signal_runs
        where incident_id=i.id and state<>'passed' order by pos limit 1) end next,
      case when i.privileged then (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',id,'kind',kind,'at',at,'url','/api/media/'||id,'bodyPart',body_part)) order by at)
        from media where incident_id=i.id and kind='injury' and ($4::uuid is null or injury_open(id,$4))) end injuries,
      i.request_id "requestId",i.needs,i.linked_to "linkedTo",
      (select count(*)::int from volunteers where incident_id=i.id) volunteers,
      exists(select 1 from offers where incident_id=i.id and unit_id=$3 and state in ('offered','missed') and i.status='open' and u2.on_duty) offered,
      (select c from patient_card(i.id,case when $6 then $1 else i.reporter end) c where (i.privileged or $6) and ($6 or c->>'share'='true')) profile,
      coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',id,'kind',kind,'at',at,
        'url','/api/media/'||id,'seconds',seconds,'by',case when kind='voice' and exists(select 1 from accounts where accounts.id=media.owner_id and role='ambulance') then 'crew' end,
        'heard',case when i.privileged and not $6 and $4::uuid is null then (select jsonb_build_object('state',h.state,'text',h.body,'signs',h.signs) from hearings h where h.media_id=media.id) end)) order by at) from media where incident_id=i.id and kind<>'injury'
        and (i.privileged or ($6 and owner_id=$1))),'[]') media,
      coalesce((select jsonb_agg(jsonb_build_object('who',who,'at',at,'text',body) order by at)
        from timeline where incident_id=i.id and (not private or $2) and (not circle or i.privileged or i.owner)),'[]') log
    from visible i left join units u on u.id=i.unit_id left join units u2 on u2.id=$3 order by i.created_at desc`,
    [me.id,control,me.unitId??null,me.hospitalId??null,id??null,person],id?'one_emergency':'emergencies')
  return rows.map(r=>{
    const exact=person||r.privileged
    const privateFields=exact&&(!person||r.owner)
    const e:Emergency={
      id:r.id,code:r.code,kind:r.kind,status:r.status,at:r.at,sim:r.sim,demo:r.demo,exact,
      lat:exact?r.lat:+r.lat.toFixed(2),lng:exact?r.lng:+r.lng.toFixed(2),locationAt:r.locationAt,
      source:r.source,people:r.people,reports:r.reports,suspect:control&&r.suspect,needsHuman:r.needsHuman,
      volunteers:r.volunteers,media:r.media,log:r.log,linkedTo:r.linkedTo??undefined,needs:r.needs??undefined,
      requestId:r.requestId??undefined,saysSafe:r.saysSafe??undefined,
      offered:me.role==='ambulance'?r.offered:undefined,
      checkUntil:r.status==='checking'?r.checkUntil:undefined,profile:r.profile??undefined,
      accuracyM:exact?r.accuracyM??undefined:undefined,note:privateFields?r.note??undefined:undefined,
      sensor:privateFields?r.sensor??undefined:undefined,partner:r.partner??undefined,
      clientId:r.clientId??undefined,
      dangers:r.dangers??undefined,times:r.times&&Object.keys(r.times).length?r.times:undefined,injuries:r.injuries??undefined,ready:r.ready??undefined,locate:r.locate??undefined,bringTo:r.bringTo??undefined,
      nextSignal:r.next?{...junction(r.next.id),etaSec:r.next.eta,state:r.next.state}:undefined
    }
    if(privateFields){
      const over=['closed','false_alarm'].includes(r.status)
      if(Object.keys(r.seenAt??{}).length)e.seen=r.seenAt
      Object.assign(e,{answers:r.answers??undefined,prompts:r.prompts??undefined,battery:r.battery??undefined,landmark:r.landmark??undefined,ring:over?undefined:r.ring??undefined})
    }
    // An SMS without a position sits at the city centre. That is not where the person is.
    if(!r.unknown)e.place=placeName(e,exact)
    if(r.unitId){
      // Once it is over, where the crew drives next is nobody's business.
      const p=['closed','false_alarm'].includes(r.status)?{lat:e.lat,lng:e.lng}:{lat:exact?r.ulat:+r.ulat.toFixed(2),lng:exact?r.ulng:+r.ulng.toFixed(2)}
      e.unit={id:r.unitId,label:r.label,service:r.service,...p,...estimate(e,p)}
    }
    if(r.hid)e.hospital={id:r.hid,name:r.hname,confirmedBy:r.confirmed??''}
    return e
  })
}

export async function emergency(tx:Tx,me:Me,id:string){
  const [e]=await emergencies(tx,me,id)
  check(e,'Emergency not found.',404)
  return e
}

export async function units(tx:Tx,id?:string):Promise<Unit[]>{
 const rows=await tx.query<Unit>(`select u.id,label,service,u.lat,u.lng,u.kind,c.name partner,on_duty "onDuty",(i.id is not null or u.partner_busy) busy,
   i.id "emergencyId",u.sim,u.seen_at "seenAt" from units u left join connections c on c.id=u.connection_id left join incidents i on i.unit_id=u.id
   and i.status in ('assigned','on_scene') where ($1::uuid is null or u.id=$1) order by label`,[id??null],'units')
 return rows.map(u=>({...u,partner:u.partner??undefined,emergencyId:u.emergencyId??undefined}))
}
const blood=`,(select jsonb_object_agg(blood_group,case when bags>=4 and updated_at>now()-interval '2 hours' and not exists(select 1 from disasters where facility_id=f.id and ended_at is null)
    then 'can_be_asked' else 'call_first' end) from blood_stock where facility_id=f.id) blood`
// Services that a hospital hides are missing here, exactly as if it never offered them.
export async function hospitals(tx:Tx,role?:Me['role']){
  const rows=await tx.query<Hospital>(`select f.id,f.name,f.lat::float8 lat,f.lng::float8 lng,f.safety_net "safetyNet",
    array(select p.need from need_public p join facility_services s on s.facility_id=f.id and s.service=p.need where p.facility_id=f.id and p.status is not null order by 1) services,
    (select jsonb_object_agg(need,status) from need_public where facility_id=f.id and status is not null) "byNeed",
    exists(select 1 from disasters where facility_id=f.id and ended_at is null) "majorIncident",
    array(select distinct team from roster where facility_id=f.id and on_duty order by team) teams,c.name partner,coalesce((select status from need_public where facility_id=f.id and need='general'),'call_first') status${role==='hospital'?blood:''}
    from facilities f left join connections c on c.id=f.connection_id order by f.name`,[],role==='hospital'?'hospitals_blood':'hospitals')
  const headline=role&&['control','ambulance','hospital'].includes(role)
  return rows.map(h=>({...h,partner:h.partner??undefined,majorIncident:headline&&h.majorIncident||undefined}))
}
export async function own(tx:Tx,id:string):Promise<NonNullable<State['own']>>{
 const [info]=await tx.query<Pick<NonNullable<State['own']>,'dutyDoctor'|'services'>>(`select duty_doctor "dutyDoctor",
  array(select service from facility_services where facility_id=$1 order by service) services from facilities where id=$1`,[id])
 return {...info,...await ward.own(tx,id),roster:await tx.query('select team,name,on_duty "onDuty" from roster where facility_id=$1 order by team,name',[id]),beds:await tx.query(`select bed,total,occupied,held,down,least(reserve,total*reserve_percent/100) reserve,usable,updated_at "updatedAt",
   updated_at<=now()-interval '2 hours' old,
   case when usable>least(reserve,total*reserve_percent/100) and greatest(updated_at,(select max(r.updated_at) from rules r where r.facility_id=$1 and bed_kind(array[r.need])=beds.bed and r.take='yes'))>now()-interval '2 hours' then 'can_be_asked' else 'call_first' end status
   from beds cross join city_settings where facility_id=$1 order by bed`,[id]),
   blood:await tx.query('select blood_group "group",bags,updated_at "updatedAt" from blood_stock where facility_id=$1 order by blood_group',[id])}
}

export async function referrals(tx:Tx,me:Me,id?:string):Promise<Referral[]>{
 const rows=await tx.query<Referral & {km:number}>(`select r.id,r.ref_code code,
   case when mine.facility_id is null then 'out' else 'in' end direction,
   coalesce(s.name,u.label) "from",case when r.from_unit is null then 'hospital' else 'ambulance' end "fromKind",
   i.id "emergencyId",r.needs,r.urgency,r.age_band age,r.blood_group blood,r.clinical_note note,r.reason,
   r.treatment_given treatment,r.created_at at,
   -- "escalated" tells a hospital that the others refused, so only the sender sees it.
   case when mine.facility_id is not null and r.status='escalated' then 'open' else r.status::text end status,
   r.gate,r.condition,r.tests,r.family_agrees "familyAgrees",r.escort,r.accepted_at "answeredAt",r.arrived_at "arrivedAt",
   case when r.accepted_by_facility=$1 or r.going_to=$1 then r.prep end prep,
   case when mine.facility_id is null or r.going_to=$1 then r.outcome end outcome,mine.reply "myReply",r.going_to "goingTo",r.confirmed_by "confirmedBy",
   -- Photos: only while this hospital's answer is waiting or yes.
   case when mine.facility_id is not null then (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',m.id,'kind',m.kind,'at',m.at,'url','/api/media/'||m.id,'bodyPart',m.body_part)) order by m.at)
     from media_sends x join media m on m.id=x.media_id where x.request_id=r.id and injury_open(m.id,$1)) end injuries,
   case when r.bring_spot is not null and (mine.facility_id is null or r.going_to=$1) then jsonb_strip_nulls(jsonb_build_object('spot',r.bring_spot,'gate',r.bring_gate)) end "bringTo",
   case when r.going_to=$1 then r.police_case end "policeCase",
   case when dest.id is not null then (1.35*km(coalesce(u.lat,s.lat),coalesce(u.lng,s.lng),dest.lat::float8,dest.lng::float8))::float8 end km,
   case when mine.facility_id is null then
    (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('hospitalId',f.id,'name',f.name,'reply',t.reply,'reason',t.decline_reason,
       'advice',case when t.advice_needs is not null then jsonb_build_object('needs',t.advice_needs,'text',t.advice_text) end)))
       from targets t join facilities f on f.id=t.facility_id where t.request_id=r.id) end targets
   from requests r left join facilities s on s.id=r.from_facility left join units u on u.id=r.from_unit
   left join incidents i on i.request_id=r.id
   left join targets mine on mine.request_id=r.id and mine.facility_id=$1
   -- Before a yes, a hospital that was asked sees how far away the patient is from itself.
   left join facilities dest on dest.id=coalesce(r.going_to,case when mine.reply='pending' then mine.facility_id end)
   where (mine.facility_id is not null or r.from_facility=$1 or r.from_unit=$2 and (i.id is null or i.unit_id=$2)) and ($3::uuid is null or r.id=$3)
   and ($3::uuid is not null or r.status not in ('arrived','cancelled') or r.created_at>now()-interval '1 day')
   order by r.status in ('arrived','cancelled'),r.created_at desc limit 200`,[me.hospitalId??null,me.unitId??null,id??null],'referrals')
 return rows.map(({km,...raw})=>{const r=Object.fromEntries(Object.entries(raw).filter(([,v])=>v!==null)) as unknown as Referral;return {...r,etaMin:km==null?undefined:Math.ceil(km*60/28),targets:r.targets??undefined,
  }})
}
async function stats(tx:Tx,list:Emergency[],fleet:Unit[]):Promise<Stats>{
 const [counts]=await tx.query<Pick<Stats,'closedToday'|'falseAlarms'|'medianAcceptSec'|'medianHospitalSec'>>(`
  select count(*) filter(where i.status='closed')::int "closedToday",count(*) filter(where i.status='false_alarm')::int "falseAlarms",
   round(percentile_cont(0.5) within group(order by extract(epoch from i.accepted_at-i.opened_at)))::int "medianAcceptSec",
   round(percentile_cont(0.5) within group(order by extract(epoch from r.accepted_at-r.created_at)))::int "medianHospitalSec"
   from incidents i left join requests r on r.id=i.request_id where coalesce(i.closed_at,i.created_at) >=
   date_trunc('day',now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi'`)
 const live=list.filter(e=>!['closed','false_alarm'].includes(e.status))
 const n=(s:Emergency['status'])=>live.filter(e=>e.status===s).length
 return {...counts,live:live.length,checking:n('checking'),waiting:n('open'),onTheWay:n('assigned'),atScene:n('on_scene'),
 toHospital:n('to_hospital'),needsHuman:live.filter(e=>e.needsHuman).length,
 unitsBusy:fleet.filter(u=>u.busy).length,unitsFree:fleet.filter(u=>u.onDuty&&!u.busy).length}
}

// Each role builds its own response. No shared state object is cached.
async function control(tx:Tx,s:State):Promise<State>{
 const fleet=await units(tx)
 return {...s,units:fleet,stats:await stats(tx,s.emergencies,fleet),sim:await simulation(tx),
  sms:await tx.query<Sms>(`select id,at,direction,number,regexp_replace(body,'locate=[A-Za-z0-9_-]+','locate=(hidden)') "text",status,incident_id "emergencyId" from sms_log order by at desc limit 150`)}
}
async function person(tx:Tx,s:State):Promise<State>{return {...s,family:await loved(tx,s.me)}}
async function ambulance(tx:Tx,s:State):Promise<State>{
 const fleet=await units(tx,s.me.unitId)
 return {...s,units:fleet,referrals:await referrals(tx,s.me),hospitals:s.hospitals.map(h=>({...h,km:estimate(h,fleet[0]).km}))}
}
async function hospital(tx:Tx,s:State):Promise<State>{
 const h=s.hospitals.find(f=>f.id===s.me.hospitalId)!
 return {...s,own:await own(tx,h.id),referrals:await referrals(tx,s.me),nearby:await ward.nearby(tx,h.id,s.emergencies),bloodRequests:await bloodRequests(tx,h.id),
   hospitals:s.hospitals.map(f=>({...f,km:estimate(f,h).km}))}
}
export async function state(tx:Tx,me:Me,v:number,runs:(tx:Tx)=>Promise<State['signalRuns']>=async()=>[]):Promise<State>{
 const base:State={v,me,now:iso(),demoMode:true,networkOn:await network(tx),emergencies:[],units:[],hospitals:[]}
 // These two see no emergency, no patient and no hospital's answers.
 if(me.role==='signals')return {...base,signalRuns:await runs(tx)}
 if(me.role==='overseer')return {...base,oversight:await oversight(tx)}
 return {control,person,ambulance,hospital}[me.role](tx,{...base,emergencies:await emergencies(tx,me),hospitals:await hospitals(tx,me.role)})
}
