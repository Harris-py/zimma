// The two lines the doctor at the door reads first. Only what a person confirmed, in fixed words.
import type {Answers,Emergency,Profile,Told,YesNo} from '../../shared/types'
import {kinds,since} from './model'
import {lang,t} from './strings'
import type {Ask} from './visual'

export const dangerNames={crash:'Road crash',fire:'Fire',trapped:'Someone trapped',electric:'Electric shock'}
const all:Ask[]=['awake','breathing','bleeding']
export const said:Record<Ask,Record<YesNo,string>>={
  awake:{yes:'awake',no:'not awake',unsure:'not sure if awake'},
  breathing:{yes:'breathing normally',no:'not breathing normally',unsure:'not sure about breathing'},
  bleeding:{yes:'heavy bleeding',no:'no heavy bleeding',unsure:'not sure about bleeding'}}
const names:Record<Ask,string>={awake:'awake or not',breathing:'breathing',bleeding:'bleeding'}
const sources:Record<Told['by'],string>={person:'told by the person',control:'written by control',crew:'checked by the crew'}
// What to do differently: name, for the crew, and for the hospital where that is not the same.
export const support:Record<NonNullable<Profile['support']>[number],[string,string,string?]>={
  blind:['Blind or low vision','Say who you are before you touch them.'],deaf:['Deaf or hard of hearing','Do not phone. Show text on a screen.','Show text on a screen.'],no_speech:['Cannot speak','Ask yes or no questions.'],
  wheelchair:['Uses a wheelchair','Bring the wheelchair too.','Have a wheelchair ready.'],confused:['Gets confused easily','Use short words. Explain each step.']}
export const helpWith=(k:keyof typeof support,hospital:boolean)=>hospital?support[k][2]??support[k][1]:support[k][1]

// Records from before have one source and time for every answer.
export const toldOf=(a:Answers|undefined,k:Ask):Told|undefined=>a?.[k]?a.from?.[k]??{by:a.by,at:a.at}:undefined
export function groups(a:Answers,now:number){
  const list:{by:Told['by'];when:string;asks:Ask[]}[]=[]
  for(const k of all){
    const f=toldOf(a,k)
    if(!f)continue
    const when=since(f.at,now),same=list.find(g=>g.by===f.by&&g.when===when)
    if(same)same.asks.push(k);else list.push({by:f.by,when,asks:[k]})
  }
  return list
}
const upper=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1)
export function brief(e:Pick<Emergency,'kind'|'people'|'dangers'|'answers'|'profile'>,now:number){
  const comma=lang()==='ur'?'، ':', ',stop=lang()==='ur'?'۔':'.',a=e.answers,missing=all.filter(k=>!a?.[k])
  const crash=e.dangers?.includes('crash'),what=[...(e.kind==='crash'&&crash?[]:[kinds[e.kind]]),...(e.dangers??[]).map(d=>dangerNames[d])].map(v=>t(v))
  if(e.people>1)what.push(t('{n} people at the scene',{n:e.people}))
  for(const g of a?groups(a,now):[])what.push(upper(g.asks.map(k=>t(said[k][a![k]!])).join(comma))+' ('+t(sources[g.by])+comma+g.when+')')
  what.push(missing.length===3?t('Condition not known'):missing.length?t('Not known')+': '+missing.map(k=>t(names[k])).join(comma):'')
  return {what:what.filter(Boolean).map(v=>v+stop).join(' '),help:(e.profile?.support??[]).map(k=>({name:t(support[k][0]),how:t(helpWith(k,true))}))}
}
export const briefWords=[...Object.values(said).flatMap(v=>Object.values(v)),...Object.values(names),...Object.values(sources),...Object.values(dangerNames),...Object.values(support).flat()] as string[]
