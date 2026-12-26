import type {z} from 'zod'
import type {Emergency,Me} from '../../shared/types.ts'
import {as,center,type Tx} from './db.ts'
import {check,iso,nowhere} from './view.ts'
import type * as s from './schema.ts'
import {notifyContacts,type Gateway} from './outbox.ts'

type Call=z.infer<typeof s.call>
const kinds:Record<Call['kind'],string>={ill:'Feeling ill',hurt:'Injury',crash:'Crash',fall:'Fall',other_person:'Someone needs help'}
export async function report(tx:Tx,g:Gateway,owner:string,b:Call,channel:Emergency['source'],unknown=false){
 await as(tx,owner)
 if(b.clientId){
  await tx.query('select pg_advisory_xact_lock(hashtext($1))',[owner+b.clientId],'lock_text')
  const [old]=await tx.query<{id:string}>('select incident_id id from submission_keys where owner_id=$1 and client_id=$2',[owner,b.clientId],'sent_before')
  if(old)return old.id
 }
 if(nowhere(b)){unknown=true;b={...b,...center,accuracyM:undefined,note:['Location unknown. Phone the sender.',b.note].filter(Boolean).join(' ')}}
 const checking=channel==='sensor'
 if(unknown)await tx.query("select set_config('app.unknown','yes',true)")
 const [row]=await tx.query<{id:string}>("select report($1,$2,$3,$4) id",
  [checking?'phone_sensor':b.kind==='other_person'?'bystander':'victim_button',b.lat,b.lng,b.accuracyM??null])
 const id=row.id
 const [made]=await tx.query(`update incidents set kind=$2,channel=$3,note=$4,people=$5,sensor=$6,demo=$7,
   location_at=$8,check_until=case when status='checking' then now()+make_interval(secs=>$9) end
   where id=$1 and reporter=$10 and created_at=now() returning id`,
  [id,b.kind,channel,b.note||null,b.people,b.sensor?JSON.stringify(b.sensor):null,b.demo,past(b.locationAt),b.demo?10:30,owner])
 // It joined an earlier report. What this caller said must not be lost, but only a person may change the record.
 if(!made)await log(tx,id,`Another report joined. ${kinds[b.kind]}. People: ${b.people}.${b.note?' Note: '+b.note:''}`,'Zimma',true)
 const other=b.kind==='other_person'||b.forFamily!==undefined
 if(other)await tx.query(`update incident_reports set for_other=true,card=(select data->'family'->$3::int from profiles where owner_id=$2 and $3>=0
    and data->'family'->$3::int->>'name'=$4 and $4<>'') where incident_id=$1 and reporter=$2 and at=now()`,[id,owner,b.forFamily??-1,b.forFamilyName??''])
 // The list may have changed since the phone last sent it. Wrong allergies are worse than none.
 if(b.forFamily!==undefined&&!(await tx.query('select 1 from incident_reports where incident_id=$1 and reporter=$2 and card is not null',[id,owner])).length)await logCircle(tx,id,'Card not matched.')
 if(b.clientId)await tx.query('insert into submission_keys values($1,$2,$3)',[owner,b.clientId,id],'remember')
 if(channel!=='sim')await notifyContacts(tx,g,id)
 return id
}

// A phone with a wrong clock must not lock out its own later updates.
const past=(at?:string)=>at&&Date.parse(at)<Date.now()?at:iso()

export async function relocate(tx:Tx,id:string,p:{lat:number;lng:number;accuracyM?:number;at:string;battery?:number;landmark?:string}){
 check(!nowhere(p),'This place is not right. Choose it again.',400)
 const [changed]=await tx.query(`update incidents set lat=$2,lng=$3,accuracy_m=$4,location_at=$5,unknown_location=false,
   note=nullif(regexp_replace(note,'^(Location unknown\\. Phone the sender\\. ?)+',''),''),
   landmark=case when $6::text is not null and (text_landmark_at is null or text_landmark_at<$5) then nullif($6,'') else landmark end
   where id=$1 and (location_at<=$5 or unknown_location) returning status`,[id,p.lat,p.lng,p.accuracyM??null,past(p.at),p.landmark??null])
 if(changed&&p.battery!==undefined)await battery(tx,id,p.battery,p.at)
 if(changed?.status==='open')await tx.query('select offer_nearest($1) where not exists(select from offers where incident_id=$1)',[id])
}
async function battery(tx:Tx,id:string,value:number,at:string){
 await tx.query(`update incidents set battery=$2,battery_at=$3
   where id=$1 and (battery_at is null or battery_at<=$3)`,[id,value,past(at)])
}
// A typed clue may refer to an old fix. Order it only against other text-only
// updates. It must neither move nor re-date the GPS fix.
export async function describe(tx:Tx,id:string,p:{at:string;battery?:number;landmark?:string}){
 if(p.landmark!==undefined)await tx.query(`update incidents set landmark=nullif($2,''),text_landmark_at=$3
   where id=$1 and (text_landmark_at is null or text_landmark_at<$3)`,[id,p.landmark,past(p.at)])
 if(p.battery!==undefined)await battery(tx,id,p.battery,p.at)
}
export async function close(tx:Tx,id:string,reason:string,who:string,privateLine=true){
 const rows=await tx.query("update incidents set status='closed',closed_at=now(),needs_human=false where id=$1 and status in ('open','assigned','on_scene') returning id",[id])
 check(rows.length,'Only an active emergency can be closed.',409)
 await log(tx,id,reason,who,privateLine)
}
export async function log(tx:Tx,id:string,body:string,who='Zimma',privateLine=false){
 await tx.query('insert into timeline(incident_id,who,body,private) values($1,$2,$3,$4)',[id,who,body,privateLine])
}
// For control, the assigned crew, the accepting hospital and the person. Everybody else sees nothing.
export async function logCircle(tx:Tx,id:string,body:string,who='Zimma',answerKey?:string){
 await tx.query('insert into timeline(incident_id,who,body,circle,answer_key) values($1,$2,$3,true,$4)',[id,who,body,answerKey??null])
}
export async function guardPerson(tx:Tx,id:string,owner:string){
 const [r]=await tx.query<{status:string;expired:boolean;owner:boolean}>(`select i.status, i.check_until<=now() expired,i.reporter=$2 owner
 from incidents i join incident_reports p on p.incident_id=i.id where i.id=$1 and p.reporter=$2 for update of i`,[id,owner])
 check(r,'Emergency not found.',404)
 check(!['closed','false_alarm'].includes(r.status),'This emergency has ended.',409)
 return r
}
export async function safe(tx:Tx,id:string){
 const [i]=await tx.query("select safe_by from incidents where id=$1 for update",[id])
 if(i?.safe_by==='person')return
 await tx.query('select im_safe($1)',[id])
 await log(tx,id,'Reported safe. Control must phone to confirm.')
}
export async function respond(tx:Tx,id:string,b:z.infer<typeof s.answer>){
 const [r]=await tx.query<{result:string}>('select respond($1,$2,$3) result',[id,b.yes,b.reason??null])
 // respond() has locked the unit and incident. A repeated yes for the current
 // holder is an acknowledgement, never a second transition or a new offer.
 if(b.yes&&r.result==='closed'&&(await tx.query("select 1 from incidents where id=$1 and unit_id=my_unit() and status in ('assigned','on_scene')",[id])).length)return {result:'accepted'}
 if(r.result==='accepted'){
  await tx.query("update incidents set needs_human=true where id=$1 and safe_at is not null",[id])
  // A second ambulance on the same record takes over the hospital request of the first.
  await tx.query("update requests set from_unit=my_unit() where id=(select request_id from incidents where id=$1) and from_unit is not null and status in ('open','escalated','accepted')",[id])
 }
 return r
}
// The ambulance cannot continue. The same record opens again, so nothing the crew learned is lost, and a hospital's yes stays.
export async function replace(tx:Tx,me:Me,id:string,reason:string,unit?:string){
 // Same order of locks as respond(): the unit first, then the emergency.
 const [had]=await tx.query<{unit_id:string|null}>('select unit_id from incidents where id=$1',[id])
 // Always in the same order, so two of these can never wait for each other.
 await tx.query('select 1 from units where id=any($1::uuid[]) order by id for update',[[had?.unit_id,unit].filter(Boolean)])
 const [i]=await tx.query<{status:string;unit_id:string|null;unknown:boolean}>('select status,unit_id,unknown_location "unknown" from incidents where id=$1 for update',[id])
 check(i&&(me.role==='control'||i.unit_id===me.unitId),'Emergency not found.',404)
 check(i.unit_id&&i.unit_id===had.unit_id&&['assigned','on_scene'].includes(i.status),'No ambulance is on this emergency now.',409)
 check(unit!==i.unit_id,'Choose another unit.',409)
 const [u]=await tx.query<{connection_id:string|null}>('select connection_id from units where id=$1',[i.unit_id])
 check(!u.connection_id,'That unit belongs to a connected service. Phone them.',409)
 const [r]=await tx.query<{status:string}>('select r.status from requests r join incidents n on n.request_id=r.id where n.id=$1 for update of r',[id])
 check(!r||['open','escalated','accepted'].includes(r.status),'The crew has already left for the hospital. Phone them.',409)
 await tx.query("update offers set state='declined',reason=$3,answered_at=now() where incident_id=$1 and unit_id=$2",[id,i.unit_id,reason])
 // The others may be asked again. Only a unit that said no is left out.
 await tx.query("delete from offers where incident_id=$1 and state in ('withdrawn','missed')",[id])
 await tx.query('update units set on_duty=false where id=$1',[i.unit_id])
 await tx.query('delete from signal_runs where incident_id=$1',[id])
 await tx.query("update incidents set status='open',unit_id=null,accepted_at=null,on_scene_at=null,needs_human=(safe_at is not null) where id=$1",[id])
 await log(tx,id,'The ambulance cannot continue. Finding another.')
 await log(tx,id,reason,me.label,true)
 if(unit)await assign(tx,me,id,unit)
 // Without a known place the pin is only the city centre. No crew may be sent there: a person decides.
 else if(i.unknown)await tx.query('update incidents set needs_human=true where id=$1',[id])
 else await tx.query('select offer_nearest($1)',[id])
}
// A hospital may take back its yes only before the crew leaves. After that the patient is on the road to its door.
export async function withdraw(tx:Tx,ref:string,reason:string){
 await tx.query('select 1 from incidents where request_id=$1 for update',[ref])   // the emergency first, as in leave()
 const [r]=await tx.query<{status:string}>('select status from requests where id=$1 and accepted_by_facility=my_facility() for update',[ref])
 check(r,'Referral not found.',404)
 check(r.status==='accepted','The crew is already on the way. Phone the control room.',409)
 await tx.query("update targets set reply='declined',decline_reason=$2,replied_by=auth.uid(),replied_at=now() where request_id=$1 and facility_id=my_facility()",[ref,reason])
 const waiting=await tx.query("update targets set asked_at=now() where request_id=$1 and reply='pending' returning 1",[ref])
 // Changing going_to gives the held bed back (reconcile_hold).
 await tx.query("update requests set status=$2::req_status,accepted_by_facility=null,going_to=null,confirmed_by=null,accepted_at=null,police_case=null,prep='{}',bring_spot=null,bring_gate=null where id=$1",[ref,waiting.length?'open':'escalated'])
 await tx.query("insert into events(request_id,actor,kind,detail) values($1,auth.uid(),'took back yes',$2)",[ref,reason])
 const [i]=await tx.query<{id:string}>('update incidents set needs_human=true where request_id=$1 returning id',[ref])
 if(i)await log(tx,i.id,'The hospital cannot take the patient now. Choose another hospital.')
}
export async function assign(tx:Tx,me:Me,id:string,unit:string){
 const [u]=await tx.query<{user_id:string;kind:string;connection_id:string|null}>('select user_id,kind,connection_id from units where id=$1 and on_duty for update',[unit])
 check(u,'Choose a unit on duty.',409)
 check(u.kind!=='transport','Transport units do not go to emergencies.',409)
 check(!u.connection_id,'That unit belongs to a connected service. They must accept it.',409)
 await tx.query(`insert into offers(incident_id,unit_id,km)
   select i.id,u.id,km(i.lat,i.lng,u.lat,u.lng) from units u,incidents i where i.id=$1 and u.id=$2 and i.status='open'
   on conflict(incident_id,unit_id) do update set state='offered'`,[id,unit])
 await as(tx,u.user_id)
 const r=await respond(tx,id,{yes:true})
 check(r.result==='accepted',r.result==='busy'?'That unit is busy.':'This request has ended.',409)
 await as(tx,me.id)
}
export async function addPatient(tx:Tx,id:string){
 const [{child}]=await tx.query<{child:string}>('select add_patient($1) child',[id])
 await tx.query(`update incidents c set kind=p.kind,channel=p.channel,location_at=p.location_at,sim=p.sim,demo=p.demo
   from incidents p where c.id=$1 and p.id=$2`,[child,id])
 return child
}
export async function ask(tx:Tx,b:Omit<z.infer<typeof s.transfer>,'mediaIds'>&{mediaIds?:string[]},incident?:string){
 const photos=b.mediaIds??[]
 const send=async(request:string)=>{
  const sent=await tx.query(`insert into media_sends select id,$2 from media where id=any($1::uuid[]) and incident_id=$3 and kind='injury'
   on conflict(media_id,request_id) do update set request_id=excluded.request_id returning media_id`,[photos,request,incident])
  check(sent.length===photos.length,'Choose photos of this patient.',400)
 }
 const [open]=incident?await tx.query<{id:string|null}>('select request_id id from incidents where id=$1 and unit_id=my_unit() for update',[incident]):[]
 if(open?.id){
  await tx.query('select ask_more($1,$2,$3,$4,$5,$6,$7,$8)',[open.id,b.needs,b.urgency,b.age,b.note,b.treatment,b.targets,b.blood??null])
  if(photos.length)await send(open.id)
  await log(tx,incident!,'Crew asked more hospitals.')
  return open.id
 }
 const args=[b.needs,b.urgency,b.age,b.note,b.treatment,b.targets,b.blood??null]
 const [row]=incident
   ?await tx.query<{id:string}>('select crew_request($8,$1,$2,$3,$4,$5,$6,$7) id',[...args,incident])
   :await tx.query<{id:string}>('select send_request($1,$2,$3,$7,$4,$8,$5,$6) id',[...args,b.reason])
 await tx.query('select note_nearest($1)',[row.id])
 if(photos.length){check(incident,'Only a crew can send photos.',400);await send(row.id)}
 if(incident)await log(tx,incident,'Crew asked hospitals.')
 return row.id
}
export async function answer(tx:Tx,id:string,b:z.infer<typeof s.answer>){
 const [r]=await tx.query<{result:string}>('select answer($1,$2,$3,$4) result',[id,b.yes,b.reason??null,b.confirmedBy??null])
 // As in respond(): the hospital that has the patient may repeat its yes. Nothing changes.
 if(b.yes&&r.result==='closed'&&(await tx.query("select 1 from requests where id=$1 and accepted_by_facility=my_facility() and status in ('accepted','departed','arrived')",[id])).length)return {result:'accepted'}
 if(r.result==='accepted'){
   const [row]=await tx.query<{id:string}>('update incidents set needs_human=(safe_at is not null) where request_id=$1 returning id',[id])
   if(row)await log(tx,row.id,'Hospital accepted.')
 }
 return r
}

// Both senders may switch to a safety net even after a yes. Reopening
// and leaving are atomic. No other request can consume the hold in between.
export async function depart(tx:Tx,ref:string,dest?:string,incident?:string){
 const [r]=await tx.query<{status:string;going_to:string}>(`select status,going_to from requests
   where id=$1 and (from_facility=my_facility() or from_unit=my_unit()) for update`,[ref])
 check(r,'Referral not found.',404)
 if(r.status==='departed'){
  check(!dest||dest===r.going_to,'You have already left for another hospital. Phone the control room.',409)
  return   // a second tap
 }
 if(r.status==='accepted'&&dest&&dest!==r.going_to){
   await tx.query("update requests set status='open',accepted_by_facility=null,going_to=null,confirmed_by=null,accepted_at=null,police_case=null,prep='{}',bring_spot=null,bring_gate=null where id=$1",[ref])
   r.status='open'
 }
 if(incident){
  await tx.query("select crew_leave($1,$2)",[incident,dest??null])
  await log(tx,incident,'Crew left for hospital.')
 }else if(r.status==='accepted')await tx.query("select move($1,'departed')",[ref])
 else await tx.query('select leave_now($1,$2)',[ref,dest??null])
}
// A second tap, or a retry after a lost reply, is not an error.
export async function arrive(tx:Tx,id:string){
 const [there]=await tx.query("select 1 from incidents where id=$1 and unit_id=my_unit() and status='on_scene' for update",[id])
 if(!there)await tx.query("select scene($1,'on_scene')",[id])
}
export async function received(tx:Tx,ref:string){
 const [done]=await tx.query("select 1 from requests where id=$1 and going_to=my_facility() and status='arrived' for update",[ref])
 if(!done)await tx.query("select move($1,'arrived')",[ref])
}
export async function leave(tx:Tx,id:string,dest?:string){
 const [r]=await tx.query<{request_id:string|null}>(`select request_id from incidents where id=$1 and unit_id=my_unit()
    and status='on_scene' for update`,[id])
 check(r,'Only the crew at the scene can leave.',409)
 let ref=r.request_id
 if(!ref){
   check(dest,'Choose a safety-net hospital.',400)
   ref=await ask(tx,{targets:[dest],needs:['general'],age:'adult',urgency:1,note:'Age unconfirmed. Leaving without a reply.',reason:'',treatment:''},id)
 }
 await depart(tx,ref,dest,id)
}

// A hospital sending a patient on must say why it may, and what was already done.
export async function refer(tx:Tx,body:unknown,t:z.infer<typeof s.transfer>,schema:typeof s.gate){
 check((body as {gate?:unknown}).gate,'Say if the patient is stable, or cannot be treated here.',400)
 check(t.treatment,'Write the treatment already given.',400)
 const g=schema.parse(body),id=await ask(tx,t)
 await tx.query('update requests set gate=$2,condition=$3,tests=$4,family_agrees=$5,escort=$6 where id=$1',
  [id,g.gate,g.condition,g.tests,g.familyAgrees,g.escort])
 return id
}
export async function prepare(tx:Tx,id:string,done:string[]){
 const rows=await tx.query("update requests set prep=$2::text[] where id=$1 and going_to=my_facility() and status in ('accepted','departed') returning id",[id,[...new Set(done)]])
 check(rows.length,'Only the hospital receiving this patient can do that.',409)
}
export async function outcome(tx:Tx,id:string,text:string){
 const rows=await tx.query("update requests set outcome=$2 where id=$1 and going_to=my_facility() and status='arrived' returning id",[id,text])
 check(rows.length,'You can do this after the patient arrives with you.',409)
}
