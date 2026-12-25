// What the phone shows and says for "seen", condition answers, ring, question cards and the place. No screen code here.
import type {Card,Emergency,Profile,YesNo} from '../../shared/types'
import {closed,type Danger,type Pending} from './domain'
import type {Key} from './words'

export type Question='awake'|'breathing'|'bleeding'
export const questions=[{id:'awake',text:'Awake?'},{id:'breathing',text:'Breathing normally?'},{id:'bleeding',text:'Heavy bleeding?'}] as const
export const cards={safe_to_talk:'Is it safe to talk?',see_ambulance:'Can you see the ambulance?',someone_with_you:'Is someone with you?',
 inside_building:'Are you inside a building?',meet_at_road:'Can someone meet the ambulance at the road?'} as const satisfies Record<Card,string>
export const choices={yes:'Yes',no:'No',unsure:'Not sure'} as const satisfies Record<YesNo,string>

// Only while help is really asked for: not during the countdown and not after it is closed.
export const live=(e?:Emergency):e is Emergency=>!!e&&!closed(e)&&e.status!=='checking'
// Somebody who pressed the button themself is awake, so they are not asked that. "Condition" under More still has it.
export function nextQuestion(p:Pending,e?:Emergency){
 if(p.skipped)return
 const pressed=p.body.kind==='hurt'||p.body.kind==='ill'
 return questions.find(q=>!(pressed&&q.id==='awake')&&!p.given?.[q.id]&&!e?.answers?.[q.id])
}
// What would quietly fail in a real emergency, the worst first. Home shows one at a time.
export type Gap='location'|'family'|'share'|'health'
export const gapText={location:'Turn on location, so help can find you',family:'Add someone we can text',share:'Turn on sharing, so help can see your card',health:'Add allergies and blood group'} as const satisfies Record<Gap,Key>
export function gaps({profile:p,location}:{profile:Profile;location:string}):Gap[]{
 const health=p.blood!=='unknown'||!!p.allergies.length||!!p.noneKnown?.includes('allergies')
 return [...(location==='Location off'?['location' as const]:[]),...(!p.contacts.length?['family' as const]:[]),...(!p.share&&(p.contacts.length||health)?['share' as const]:[]),...(!health?['health' as const]:[])]
}
// "Is it safe to talk?" comes first, then the newest card.
export function nextCard(p:Pending,e?:Emergency){
 if(!live(e))return
 const open=(e.prompts??[]).filter(c=>cards[c.card]&&!c.answer&&!p.replies?.[c.id])
 return open.find(c=>c.card==='safe_to_talk')??open.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]
}
// Once it is not safe to make noise, the phone stays silent until this emergency ends or they turn sound back on.
export const silent=(p:Pending,e?:Emergency)=>!p.noisy&&(!!p.silent||!!e?.prompts?.some(c=>c.card==='safe_to_talk'&&c.answer==='no'))
// A ring that should be going on now. `offset` is server clock minus phone clock.
export function ringing(e:Emergency|undefined,now:number,offset=0){
 if(!live(e)||!e.ring||e.ring.refused)return
 const left=Date.parse(e.ring.until)-now-offset
 // A stale clock can otherwise replay a cached ring for hours after a restart.
 return left>0&&left<=61000?{until:e.ring.until,left:Math.min(60000,left)}:undefined
}
export function place(landmark:string,floor:string){
 return [landmark,floor].map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean).join(', ')
}
export const battery=(level:number)=>level>=0&&level<=1?Math.round(level*100):undefined

export interface Now{base:string;loading:boolean;online:boolean;networkOn?:boolean;watch:string;location:string}
export function statusLine({base,loading,online,networkOn,watch,location}:Now){
 const guard:Key=watch==='Off'?'Protection off.':watch.startsWith('On')?'Protection on.':watch==='Waiting for speed'?'Protection is waiting for speed.':
  watch==='No readings'?'Protection has no motion readings.':watch==='Starting'?'Protection is starting.':'Protection paused.'
 const room:Key=!base?'No server set.':loading?'Connecting.':!online?'Offline.':networkOn?'Control room reachable.':'Control room is off.'
 const where:Key[]=location==='Location off'?['Location off.']:location==='No GPS signal'?['No GPS signal.']:location==='Location not saved'?['Location not saved.']:[]
 const attention=!base||!loading&&!(online&&networkOn)||watch==='No readings'||!!where.length
 return {parts:[guard,room,...where,...(watch==='On, no gyroscope'?['No gyroscope.' as const]:[])],attention,on:watch.startsWith('On')&&!attention&&!loading}
}
export type Stage='sent'|'seen'|'ambulance'|'hospital'
// Four steps. Each is filled only by something the server really recorded, with the time when we have it.
export function track(e?:Emergency):{id:Stage;done:boolean;at?:string}[]{
 const seen=e?.seen?.controlAt??e?.seen?.unitAt??e?.times?.seen
 return [{id:'sent',done:!!e,at:e?.at},{id:'seen',done:!!seen,at:seen},{id:'ambulance',done:!!e?.unit,at:e?.unit&&e.times?.accepted},{id:'hospital',done:!!e?.hospital,at:e?.hospital&&e.times?.hospitalYes}]
}
// "false_alarm" is also what the server writes when a crew came and found nobody. That person may still need help.
export type End='cancelled'|'missed'|'handed'|'closed'
export function ending(e:Emergency):End{
 if(e.status==='false_alarm')return e.times?.arrived?'missed':e.times?.accepted?'closed':'cancelled'
 return e.hospital&&e.times?.handedOver?'handed':'closed'
}
export const dangers=[['crash','Road crash','car'],['fire','Fire','fire'],['trapped','Someone trapped','trapped'],['electric','Electric shock','bolt']] as const satisfies [Danger,Key,string][]
export const times=[['seen','Seen'],['accepted','Ambulance accepted'],['arrived','Ambulance arrived'],['hospitalYes','Hospital said yes'],['handedOver','Handed over']] as const satisfies [keyof NonNullable<Emergency['times']>,Key][]
