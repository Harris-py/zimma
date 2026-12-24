// Helpers for round 3. All the shapes come from shared/types.ts and are optional there:
// when the server leaves a field out, the part of the screen that needs it is not drawn.
import type {Bed,BringTo,Emergency,Media,Need,OwnBeds,OwnRule,Point,Referral,SignalRun,Spot,State} from '../../shared/types'

export type Take=OwnRule['take']
export type Own=NonNullable<State['own']>
export type Photo=Omit<Media,'kind'>&{kind:Media['kind']|'injury';bodyPart?:string}
export interface BloodPlace extends Point {id:string;name:string}
export const spots:Spot[]=['resus','minor_theatre','theatre','surgical','medical','ortho','neuro','labour','children']
export const spotNames:Record<Spot,string>={resus:'Resus',minor_theatre:'Minor theatre',theatre:'Operating theatre',surgical:'Surgical emergency',medical:'Medical emergency',ortho:'Bone ward',neuro:'Head injury ward',labour:'Labour room',children:'Children'}
export const bringOf=(e:Emergency,r?:Referral):BringTo|undefined=>e.bringTo??r?.bringTo

// Old after two hours: the hospital is told to check it.
export const old=(at:string|undefined,now:number)=>!!at&&now-Date.parse(at)>2*3600000
// Bed bar: what each place is right now. Always adds up to the total.
export function bedParts(b:Pick<OwnBeds,'total'|'occupied'|'held'|'reserve'|'down'>){
  let left=Math.max(0,b.total)
  const take=(n:number)=>{const v=Math.min(left,Math.max(0,n));left-=v;return v}
  const occupied=take(b.occupied),held=take(b.held),down=take(b.down??0),reserve=take(b.reserve)
  return {occupied,held,reserve,free:left,down}
}
// What everybody else can see for one need. They never see the rule itself.
export function othersSee(rule:OwnRule|undefined,safetyNet:boolean,now:number,stale=false):'can_be_asked'|'call_first'|'hidden'{
  if(!rule||rule.until&&Date.parse(rule.until)<now)return stale?'call_first':'can_be_asked'
  if(rule.take==='not_now')return safetyNet?'call_first':'hidden'
  return rule.take==='call_first'||stale?'call_first':'can_be_asked'
}
// Arrivals per hour of today in Lahore, counted from patients who came through Zimma.
export function arrivals(referrals:Referral[],now:number):number[]{
  const local=(t:number)=>new Date(t+5*3600000)
  const day=local(now).toISOString().slice(0,10),hours=Array<number>(24).fill(0)
  for(const r of referrals)if(r.direction==='in'&&r.arrivedAt){
    const d=local(Date.parse(r.arrivedAt))
    if(d.toISOString().slice(0,10)===day)hours[d.getUTCHours()]++
  }
  return hours
}
export const sameJunction=(runs:SignalRun[])=>{
  const seen=new Map<string,SignalRun[]>()
  for(const r of runs)for(const j of r.junctions)if(j.state!=='passed')seen.set(j.id,[...(seen.get(j.id)??[]),r])
  return [...seen].filter(([,list])=>list.length>1).map(([id,list])=>({id,runs:list}))
}
export const bedOf=(needs:Need[]):Bed=>needs.includes('ventilator')?'ventilator':needs.includes('icu')?'icu':'er'
