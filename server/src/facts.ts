// Features F1 to F6 and danger tags. None of this may ever delay or change an alert.
import {randomBytes} from 'node:crypto'
import type {z} from 'zod'
import type {Answers,Me,Sms,Told} from '../../shared/types.ts'
import type {Tx} from './db.ts'
import {hash} from './auth.ts'
import {queue,type Gateway} from './outbox.ts'
import {guardPerson,log,logCircle,relocate} from './rescue.ts'
import type * as s from './schema.ts'
import {check,iso,Problem} from './view.ts'

const live=['open','assigned','on_scene']
interface Held {status:string;silent:boolean}
// Control, or the unit that holds this emergency now.
async function staffOf(tx:Tx,me:Me,id:string,accepted=false){
 const [i]=await tx.query<Held&{unit_id:string|null}>('select status,silent,unit_id from incidents where id=$1 for update',[id])
 check(i,'Emergency not found.',404)
 check(me.role==='control'||me.role==='ambulance'&&i.unit_id===me.unitId)
 check((accepted?live.slice(1):live).includes(i.status),accepted&&i.status==='open'?'Wait until an ambulance has accepted.':'This emergency has ended.',409)
 return i
}
async function owner(tx:Tx,me:Me,id:string){
 const r=await guardPerson(tx,id,me.id)
 check(r.owner)
 return r
}

export async function seen(tx:Tx,me:Me,id:string){
 const allowed=me.role==='control'||(me.role==='ambulance'
  ?await tx.query('select 1 from offers where incident_id=$1 and unit_id=$2',[id,me.unitId])
  :await tx.query('select 1 from incidents i join targets t on t.request_id=i.request_id where i.id=$1 and t.facility_id=$2',[id,me.hospitalId])).length
 check(allowed)
 const col={control:'seen_control',ambulance:'seen_unit',hospital:'seen_hospital'}[me.role as 'control']
 await tx.query(`update incidents set ${col}=now() where id=$1 and ${col} is null and status not in ('closed','false_alarm')`,[id])
}

type Ask='awake'|'breathing'|'bleeding'
const words={awake:'Awake',breathing:'Breathing normally',bleeding:'Heavy bleeding'} as const
export async function answers(tx:Tx,me:Me,id:string,b:z.infer<typeof s.answers>){
 if(me.role==='person')await owner(tx,me,id)
 else await staffOf(tx,me,id)
 // Both access checks lock the incident. Key on the original timestamp, before clock correction.
 const key=hash(JSON.stringify([me.id,b]))
 if((await tx.query('select 1 from timeline where incident_id=$1 and answer_key=$2',[id,key])).length)return
 const {at:sent,...given}=b,at=Date.parse(sent)<Date.now()?sent:iso()
 const by=me.role==='person'?'person':me.role==='control'?'control':'crew'
 const [{old}]=await tx.query<{old:Answers|null}>('select answers old from incidents where id=$1',[id])
 // Each answer keeps its own source and time. Records from before that have one for all.
 const asks=Object.keys(words) as Ask[],from:Partial<Record<Ask,Told>>={}
 for(const k of asks)if(old?.[k])from[k]=old.from?.[k]??{by:old.by,at:old.at}
 // Late news stays in the history, but does not replace what we know now.
 const told=asks.filter(k=>given[k]),fresh=told.filter(k=>!from[k]||Date.parse(from[k].at)<=Date.parse(at)),late=told.filter(k=>!fresh.includes(k))
 const say=(list:Ask[],end:string)=>list.length?list.map(k=>words[k]+': '+{yes:'yes',no:'no',unsure:'not sure'}[given[k]!]).join('. ')+end:''
 if(fresh.length){
  for(const k of fresh)from[k]={by,at}
  const newest=old&&Date.parse(old.at)>Date.parse(at)?{by:old.by,at:old.at}:{by,at}
  await tx.query('update incidents set answers=$2 where id=$1',[id,JSON.stringify({...old,...Object.fromEntries(fresh.map(k=>[k,given[k]])),...newest,from})])
 }
 await logCircle(tx,id,[say(fresh,'.'),say(late,'. (Sent earlier, arrived late.)')].filter(Boolean).join(' '),{person:'Person',control:'Control room',crew:'Crew'}[by],key)
}

export async function ring(tx:Tx,me:Me,id:string,on:boolean){
 const i=await staffOf(tx,me,id,true)
 if(!on)await tx.query('update incidents set ring_until=null,ring_heard=null,ring_refused=false where id=$1',[id])
 else if(i.silent)await tx.query('update incidents set ring_until=now(),ring_heard=null,ring_refused=true where id=$1',[id])
 else{
  await tx.query("update incidents set ring_until=now()+interval '60 seconds',ring_heard=null,ring_refused=false where id=$1",[id])
  await logCircle(tx,id,'Asked the phone to ring.',me.role==='control'?'Control room':'Crew')
 }
}
export async function heard(tx:Tx,me:Me,id:string,refused?:boolean){
 await owner(tx,me,id)
 // Silent until this emergency ends, or until they turn the sound on again with {refused:false}.
 if(refused===false)await tx.query('update incidents set silent=false,ring_until=null,ring_heard=null,ring_refused=false where id=$1 and silent',[id])
 else if(refused)await tx.query('update incidents set silent=true,ring_refused=ring_until is not null,ring_until=least(ring_until,now()) where id=$1',[id])
 else await tx.query("update incidents set ring_heard=coalesce(ring_heard,now()) where id=$1 and not ring_refused and ring_until>now()-interval '5 seconds'",[id])
}

export async function prompt(tx:Tx,me:Me,id:string,card:string){
 await staffOf(tx,me,id)
 const [{n}]=await tx.query<{n:number}>('select count(*)::int n from prompts where incident_id=$1',[id])
 check(n<30,'Too many questions for this emergency.',409)
 await tx.query('insert into prompts(incident_id,card) values($1,$2) on conflict do nothing',[id,card])
}
export async function replyPrompt(tx:Tx,me:Me,id:string,promptId:string,answer:'yes'|'no'){
 await owner(tx,me,id)
 const [p]=await tx.query<{card:string}>('select card from prompts where id=$1 and incident_id=$2',[promptId,id])
 check(p,'Question not found.',404)
 const [first]=await tx.query('update prompts set answer=$2,answered_at=now() where id=$1 and answer is null returning id',[promptId,answer])
 if(first&&p.card==='safe_to_talk'&&answer==='no')await tx.query('update incidents set silent=true,ring_refused=ring_until is not null,ring_until=least(ring_until,now()) where id=$1',[id])
}

export async function dangers(tx:Tx,me:Me,id:string,tags:string[]){
 const list=[...new Set(tags)]
 if(me.role==='control')await staffOf(tx,me,id)
 // Somebody else at the same accident may add a danger, not take one away.
 const add=me.role==='person'&&!(await guardPerson(tx,id,me.id)).owner
 const changed=await tx.query(`with next as (select array(select distinct x from unnest($2::text[]||case when $3 then dangers else '{}' end) x order by 1) tags from incidents where id=$1)
   update incidents set dangers=next.tags from next where id=$1 and dangers<>next.tags returning id`,[id,list,add])
 if(!changed.length)return
 await log(tx,id,list.length?'Danger: '+list.join(', ')+'.':'No danger now.',me.role==='control'?'Control room':'Person',true)
}

export async function locateLink(tx:Tx,me:Me,g:Gateway,id:string,origin:string,number?:string){
 const i=await staffOf(tx,me,id)
 check(live.includes(i.status),'This emergency has ended.',409)
 const token=randomBytes(32).toString('base64url'),url='/?locate='+token
 const [row]=await tx.query<{expires:string}>('insert into locate_links(digest,incident_id) values($1,$2) returning expires',[hash(token),id])
 const to=number??(await tx.query<{number:string}>("select number from sms_log where incident_id=$1 and direction='in' order by at desc limit 1",[id]))[0]?.number
 const sms:Sms['status']=to?await queue(tx,g,to,'Zimma: open this link and tap Send my location. '+origin+url,id):'not_configured'
 await log(tx,id,'Location link made.','Control room',true)
 return {url,expiresAt:row.expires,sms}
}
export async function located(tx:Tx,token:string){
 const [r]=await tx.query<{id:string;code:string;expires:string;ended:boolean}>(`select i.id,i.code,l.expires,l.expires<=now() or i.status not in ('open','assigned','on_scene') ended
  from locate_links l join incidents i on i.id=l.incident_id where l.digest=$1 for update of i`,[hash(token)])
 check(r,'This link is not right.',404)
 if(r.ended)throw new Problem('This link has ended.',410)
 return r
}
// They tapped just now, so our clock counts, not theirs.
export async function locate(tx:Tx,token:string,p:z.infer<typeof s.location>){
 const r=await located(tx,token)
 await relocate(tx,r.id,{lat:p.lat,lng:p.lng,accuracyM:p.accuracyM,landmark:p.landmark||undefined,at:iso()})
 await tx.query('update locate_links set shared_at=now() where digest=$1',[hash(token)])
 await log(tx,r.id,'Caller sent their location with the link.','Zimma',true)
}
