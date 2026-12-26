import {danger} from './visual'
import {t,lang} from './strings'
import type { Emergency, Kind, Need, Blood, Bed, Point, Hospital, State, Role, Referral } from '../../shared/types'

/** The phone could not say where it is. The pin is only the middle of Lahore, so no minutes or distances are real. */
export const noPlace=(e:{note?:string})=>!!e.note?.startsWith('Location unknown.')
export const kinds: Record<Kind,string> = {ill:'Feeling ill', hurt:'Injury', crash:'Crash', fall:'Fall', other_person:'Someone needs help'}
export const statuses = {checking:'Checking', open:'Waiting', assigned:'Unit on the way', on_scene:'At scene', to_hospital:'To hospital', closed:'Closed', false_alarm:'False alarm'}
export const needs: Need[] = ['general','trauma','neurosurgery','cardiac','icu','ventilator','burns','children','maternity','orthopaedic']
export const blood: Blood[] = ['A+','A-','B+','B-','AB+','AB-','O+','O-']
export const beds: Record<Bed,string> = {er:'ER',icu:'ICU',ventilator:'Ventilator',ot:'Operating theatre'}
export const urgency = ['','1 · Immediate','2 · Urgent','3 · Routine']
export const words = (s:string) => t(s==='icu'?'ICU':s==='open'?'Waiting':s.replaceAll('_',' ').replace(/^./,v=>v.toUpperCase()))
export const demoName = (s:string) => s.endsWith(' (demo)')?s:s+' (demo)'
export const done = (e:Pick<Emergency,'status'>) => ['closed','false_alarm'].includes(e.status)
export const attention = (e:Emergency) => !done(e) && (e.needsHuman || !!e.saysSafe || e.suspect)
export const tone = (e:Pick<Emergency,'status'>) => done(e)?'safe':e.status==='open'?'help':e.status==='checking'||e.status==='on_scene'?'warn':'moving'
export const queue = (list:Emergency[]) => [...list].sort((a,b)=>{
  const rank=(e:Emergency)=>attention(e)?0:e.status==='open'?1:e.status==='checking'?2:done(e)?4:3
  return rank(a)-rank(b) || (rank(a)===1?danger(a.answers)-danger(b.answers):0) || (Date.parse(a.at)-Date.parse(b.at))*(done(a)?-1:1) || a.id.localeCompare(b.id)
})
export function duration(sec:number|null){
  if(sec===null||!Number.isFinite(sec))return '—'
  const n=Math.max(0,Math.floor(sec))
  if(n<60)return t('{n}s',{n})
  if(n<3600)return t('{n}m',{n:Math.floor(n/60)})+(n%60?' '+t('{n}s',{n:n%60}):'')
  if(n<86400)return t('{n}h',{n:Math.floor(n/3600)})+' '+t('{n}m',{n:Math.floor(n%3600/60)})
  return t('{n}d',{n:Math.floor(n/86400)})+' '+t('{n}h',{n:Math.floor(n%86400/3600)})
}
export const since=(at:string,now=Date.now())=>t('{x} ago',{x:duration((now-Date.parse(at))/1000)})
// One unit only, for places that are looked at, not read.
export function age(at:string,now=Date.now()){
  const n=Math.max(0,Math.floor((now-Date.parse(at))/1000))
  return n<60?t('now'):n<3600?t('{n}m',{n:Math.floor(n/60)}):n<86400?t('{n}h',{n:Math.floor(n/3600)}):t('{n}d',{n:Math.floor(n/86400)})
}
const format=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit',second:'2-digit'})
export const hm=(at:string|number)=>format.format(new Date(at)).slice(0,5)
export const clock=(at:string|number)=>format.format(new Date(at))
export const center={lng:74.3436,lat:31.5497}
export function km(a:Point,b:Point){
  const rad=Math.PI/180
  return 12742*Math.asin(Math.sqrt(Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2))
}
export const estimate=(d:number)=>Math.max(1,Math.ceil(d*1.35*60/28))
export const coords=(p:Point):[number,number]=>[p.lng,p.lat]
export const position=(p:Point)=>p.lat.toFixed(5)+', '+p.lng.toFixed(5)
export const placeName=(p?:{en:string;ur?:string})=>p&&(lang()==='ur'&&p.ur||p.en)
export function route(e?:Emergency){
  if(!e)return []
  return [...(e.unit?[coords(e.unit)]:[]), coords(e)]
}
export function mapData(emergencies:Emergency[],selected?:Emergency,hospitals:Hospital[]=[]){
  const path=route(selected)
  const dest=hospitals.find(h=>h.id===selected?.hospital?.id)
  if(dest)path.push(coords(dest))
  return {
    points:{type:'FeatureCollection' as const,features:emergencies.filter(e=>!done(e)&&e.id!==selected?.id).map(e=>({
      type:'Feature' as const,geometry:{type:'Point' as const,coordinates:coords(e)},properties:{id:e.id,tone:tone(e),code:e.code}
    }))},
    line:{type:'FeatureCollection' as const,features:path.length<2?[]:[{type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:path}}]}
  }
}
export function privateAccess(role:Role,e:Emergency,unitId?:string,hospitalId?:string,referrals:Referral[]=[]){
  return role==='control'||role==='person'||(role==='ambulance'&&!!unitId&&e.unit?.id===unitId)||
    (role==='hospital'&&!!hospitalId&&(e.hospital?.id===hospitalId||referrals.some(r=>r.direction==='in'&&r.emergencyId===e.id&&r.myReply==='accepted'&&r.status!=='cancelled')))
}
export const allowed=(s:State,e:Emergency)=>privateAccess(s.me.role,e,s.me.unitId,s.me.hospitalId,s.referrals)
export const finished=(r:Referral)=>['arrived','cancelled'].includes(r.status)
export const incoming=(r:Referral)=>r.direction==='in'&&['open','escalated'].includes(r.status)&&['pending','warned'].includes(r.myReply??'pending')
