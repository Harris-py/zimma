// The family's own phone. If somebody has your number in their family contacts and shares their card, you see their emergency in the app.
// Numbers are typed in, not proven. So the place and the call button show only when both people have each other on their card.
import type {Loved,Me,Profile} from '../../shared/types.ts'
import type {Tx} from './db.ts'
import {phone} from './outbox.ts'
import {placeName} from './place.ts'
import {estimate} from './view.ts'

const same=(raw?:string)=>{const n=raw&&phone(raw);return n?n.replace(/\D/g,'').slice(-10):undefined}
export async function loved(tx:Tx,me:Me):Promise<Loved[]>{
 const [mine]=await tx.query<{data:Profile}>('select data from profiles where owner_id=$1',[me.id],'my_card')
 const number=same(mine?.data.phone)
 if(!number)return []
 const rows=await tx.query<Omit<Loved,'name'|'unit'|'hospital'>&{data:Profile;lat:number;lng:number;unknown:boolean;label:string|null;ulat:number;ulng:number;hospital:string|null}>(`
  select i.id,i.code,i.kind,i.created_at at,i.demo,i.lat,i.lng,i.unknown_location unknown,p.data,
   case when i.status in ('closed','false_alarm') then 'closed' when r.status='departed' then 'to_hospital' else i.status::text end status,
   u.label,u.lat ulat,u.lng ulng,f.name hospital
  from incident_reports ir join incidents i on i.id=ir.incident_id join profiles p on p.owner_id=ir.reporter
   left join requests r on r.id=i.request_id left join units u on u.id=i.unit_id left join facilities f on f.id=r.going_to
  where not i.sim and not ir.for_other and ir.reporter<>$1 and p.data->>'share'='true'
   and (i.status in ('open','assigned','on_scene') or (ir.notified and i.closed_at>now()-interval '30 minutes'))
  order by i.created_at desc`,[me.id],'family_alerts')
 return rows.filter(r=>r.data.contacts.some(c=>same(c.phone)===number)).slice(0,5).map(r=>{
  const theirs=same(r.data.phone),known=theirs?mine.data.contacts.find(c=>same(c.phone)===theirs):undefined,over=r.status==='closed'
  return {id:r.id,code:r.code,kind:r.kind,status:r.status,at:r.at,demo:r.demo,name:r.data.name.slice(0,80),
   unit:r.label&&!over?{label:r.label,etaMin:estimate(r,{lat:r.ulat,lng:r.ulng}).etaMin}:undefined,hospital:r.hospital??undefined,
   ...(known?{phone:known.phone,place:r.unknown||over?undefined:placeName(r,true)}:{})}
 })
}
