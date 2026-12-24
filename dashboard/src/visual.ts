// Pure helpers behind the pictures. Tested in visual.test.ts.
import type {Emergency,Point,YesNo,Answers,State} from '../../shared/types'
import type {Notice} from './notify'
import {done} from './model'

// ---- Mini map: public/lahore.svg is Web Mercator, tile zoom 12, 1000 units a tile.
const SIZE=1500,SPAN=8.35 // km across one tile at Lahore
export function toSvg(p:Point){
  const x=(p.lng+180)/360*4096,s=Math.sin(p.lat*Math.PI/180)
  return {x:(x-2893)*1000,y:((.5-Math.log((1+s)/(1-s))/(4*Math.PI))*4096-1668.78)*1000}
}
export const onSvg=(p:Point,edge=60)=>{const {x,y}=toSvg(p);return x>edge&&y>edge&&x<SIZE-edge&&y<SIZE-edge}
export const kmToSvg=(km:number)=>km/SPAN*1000
export function frame(points:Point[],ratio:number,min=260){
  const p=points.map(toSvg),xs=p.map(a=>a.x),ys=p.map(a=>a.y)
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys)
  const w=Math.max(min,(x1-x0)*1.5,(y1-y0)*(ratio>2?1.35:1.7)*ratio)
  const h=w/ratio,fit=(v:number,size:number)=>size>SIZE?v:Math.max(0,Math.min(SIZE-size,v))
  return {x:fit((x0+x1)/2-w/2,w),y:fit((y0+y1)/2-h/2,h),w,h}
}

// ---- Journey
export const steps=['alert','seen','ambulance','arrived','hospital','handed'] as const
export type Step={key:typeof steps[number];at?:string;state:'done'|'now'|'next'}
export function journey(e:Emergency):Step[]{
  const when=(re:RegExp)=>e.log.find(l=>re.test(l.text))?.at
  const rank={checking:0,open:0,assigned:2,on_scene:3,to_hospital:4,closed:0,false_alarm:0}[e.status]
  const at:Partial<Record<Step['key'],string>>={alert:e.at,seen:e.times?.seen??e.seen?.controlAt??e.seen?.unitAt,ambulance:e.times?.accepted??when(/ambulance assigned/i),arrived:e.times?.arrived??when(/crew arrived/i),
    hospital:when(/crew left for hospital/i),handed:e.times?.handedOver??(e.status==='closed'&&when(/crew left for hospital/i)?e.log.findLast(l=>/closed|handed over|arrived at hospital/i.test(l.text))?.at:undefined)}
  const over=done(e)
  const reached=steps.map((key,i)=>!!at[key]||!over&&i<=rank&&key!=='seen')
  const last=reached.lastIndexOf(true)
  return steps.map((key,i)=>({key,at:at[key],state:reached[i]?(i===last&&!over?'now':'done'):'next'}))
}

// ---- Sensor in plain words
export function sensorWords(e:Pick<Emergency,'kind'|'sensor'>){
  const r=e.sensor
  if(!r)return ''
  const hard=r.peakG>=6?'Very hard hit':r.peakG>=3?'Hard hit':'Light hit'
  if(e.kind==='crash'||(r.speedKmh??0)>=15)return hard+' while moving'
  return r.freeFallMs>=120?hard+' after a fall':hard
}
export const fallMetres=(ms:number)=>.5*9.81*(ms/1000)**2

// ---- Condition answers. For bleeding, yes is the bad answer.
export type Ask='awake'|'breathing'|'bleeding'
export const bad=(k:Ask,v?:YesNo)=>k==='bleeding'?v==='yes':v==='no'
export const danger=(a?:Answers)=>!a?3:bad('breathing',a.breathing)?0:bad('awake',a.awake)?1:bad('bleeding',a.bleeding)?2:3

// ---- Who acted, for the timeline icon
export type Actor='zimma'|'control'|'crew'|'hospital'|'person'
export function actor(who:string,text=''):Actor{
  const w=who.toLowerCase()
  if(/control/.test(w))return 'control'
  if(/hospital|doctor|\bdr\b/.test(w))return 'hospital'
  if(/unit|crew|ambulance|amb\d/.test(w))return 'crew'
  if(/person|caller|family|patient/.test(w))return 'person'
  if(/crew|ambulance/i.test(text))return 'crew'
  if(/hospital/i.test(text))return 'hospital'
  if(/help requested|reported safe|family/i.test(text))return 'person'
  return 'zimma'
}

// ---- Movement
export function bearing(a:Point,b:Point){
  const r=Math.PI/180,d=(b.lng-a.lng)*r
  return (Math.atan2(Math.sin(d)*Math.cos(b.lat*r),Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos(d))/r+360)%360
}

// ---- Voice: loudness bars from raw samples, 0.08 to 1
export function peaks(samples:ArrayLike<number>,count:number){
  const size=Math.max(1,Math.floor(samples.length/count)),out:number[]=[]
  for(let i=0;i<count;i++){let m=0;for(let k=i*size;k<Math.min(samples.length,(i+1)*size);k++)m=Math.max(m,Math.abs(samples[k]));out.push(m)}
  const top=Math.max(...out,.0001)
  return out.map(v=>Math.max(.08,v/top))
}

// ---- What is new between two states. The first state never makes noise.
export function news(before:NewsState|undefined,after:NewsState):Notice[]{
  if(!before)return []
  const list:Notice[]=[],had=new Map(before.emergencies.map(e=>[e.id,e])),role=after.me.role
  const live=(e:Emergency)=>!done(e)&&e.status!=='checking'&&(role!=='ambulance'||!!e.offered)
  if(role==='control'||role==='ambulance'){
    const fresh=after.emergencies.filter(e=>{const o=had.get(e.id);return live(e)&&e.source!=='sms'&&(!o||!live(o))})
    if(fresh.length>3)list.push({id:'many'+after.v,type:'emergency',title:'{n} new emergencies',vars:{n:fresh.length}})
    else for(const e of fresh)list.push({id:'e'+e.id,type:'emergency',title:'New emergency',text:e.place?.en,ur:e.place?.ur,kind:e.kind,open:e.id})
  }
  const sms=new Set(before.sms?.map(m=>m.id))
  for(const m of after.sms??[])if(m.direction==='in'&&!sms.has(m.id))list.push({id:'s'+m.id,type:'sms',title:'New SMS',text:m.text,open:m.emergencyId??'sms'})
  const refs=new Map(before.referrals?.map(r=>[r.id,r]))
  for(const r of after.referrals??[]){
    const o=refs.get(r.id)
    if(r.direction==='in'&&role==='hospital'&&!o&&r.status==='open')list.push({id:'r'+r.id,type:'request',title:'A crew is asking for a place',text:r.code,open:r.id})
    if(r.direction==='out'&&o&&o.status!==r.status&&r.status==='accepted')list.push({id:'y'+r.id,type:'yes',title:'A hospital said yes',text:r.goingTo,open:r.id})
    if(r.direction==='out'&&o)for(const x of r.targets??[])if(x.reply==='advised'&&o.targets?.find(y=>y.hospitalId===x.hospitalId)?.reply!=='advised')list.push({id:'a'+r.id+x.hospitalId,type:'advice',title:'A hospital sent advice',text:x.name,open:r.id})
  }
  const blood=new Set(before.bloodRequests?.map(b=>b.id))
  for(const b of after.bloodRequests??[])if(b.direction==='in'&&!blood.has(b.id)&&b.state==='open')list.push({id:'b'+b.id,type:'blood',title:'A hospital needs blood',text:b.group+' · '+b.from,open:'blood'})
  for(const e of after.emergencies)for(const p of e.prompts??[])
    if(p.answer&&had.get(e.id)?.prompts?.some(q=>q.id===p.id&&!q.answer))list.push({id:'p'+p.id,type:'reply',title:p.answer==='yes'?'They answered yes':'They answered no',text:e.code,open:e.id})
  return list
}
type NewsState=Pick<State,'emergencies'|'sms'|'referrals'|'bloodRequests'|'me'|'v'>
