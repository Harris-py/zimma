import {createContext,useContext,type ReactNode} from 'react'
import {Inbox,ShieldAlert,Ambulance,Bike,Car,Bandage,Brain,HeartPulse,Activity,Wind,Flame,Baby,Milk,Bone,Stethoscope,CarFront,HandHelping,Languages,Check,X,CircleHelp,type LucideIcon} from 'lucide-react'
import type {State, Emergency, Hospital, Unit, Need, Kind, Status as St, YesNo} from '../../shared/types'
import type {Body} from './api'
import {statuses,tone,words} from './model'
import {t,lang,setLang} from './strings'

type Desk={s:State;token:string;busy:boolean;now:number;
  send:(path:string,body?:Body,method?:string)=>Promise<unknown>
  // For calls an older server may not know: a 404 hides that button and says nothing.
  soft:(path:string,body?:Body|FormData,method?:string)=>Promise<unknown>
  has:(feature:string)=>boolean
  open?:{id:string;n:number}}
export const Context=createContext<Desk>(null!)
export const useDesk=()=>useContext(Context)
export function Brand(){return <div className="brand"><img src="/zimma.svg" width="34" alt=""/>Zimma</div>}
export function Demo(){return <span className="demo"><ShieldAlert size={15}/>{t('Demo data. Not real availability.')}</span>}
export function Empty({children}:{children:ReactNode}){return <div className="empty"><Inbox size={22}/>{children}</div>}
export function Status({e}:{e:Pick<Emergency,'status'>}){return <span className={'badge '+tone(e)}>{t(statuses[e.status])}</span>}
export function Availability({status}:{status:Hospital['status']}){return <span className={'badge '+(status==='call_first'?'warn':'safe')}>{words(status)}</span>}
export function UnitIcon({kind}:{kind?:Unit['kind']}){const Icon=kind==='motorbike'?Bike:kind==='transport'?Car:Ambulance;return <Icon/>}
export function LangButton(){return <button className="lang quiet" lang={lang()==='ur'?'en':'ur'} onClick={()=>setLang(lang()==='ur'?'en':'ur')}><Languages/>{lang()==='ur'?'English':'اردو'}</button>}

export const needIcons:Record<Need,LucideIcon>={general:Stethoscope,trauma:Bandage,neurosurgery:Brain,cardiac:HeartPulse,icu:Activity,ventilator:Wind,burns:Flame,children:Baby,maternity:Milk,orthopaedic:Bone}
export function NeedIcon({need}:{need:Need}){const Icon=needIcons[need]??Stethoscope;return <Icon/>}
export function Needs({list,marked=[]}:{list:Need[];marked?:Need[]}){
  return <span className="needs">{list.map(n=><span key={n} className={'chip'+(marked.includes(n)?' on':'')}><NeedIcon need={n}/>{words(n)}{marked.includes(n)&&<Check/>}</span>)}</span>
}
function Falling(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6.5" cy="7" r="2.3"/><path d="M9 10l5 4 5-1M14 14l-4 4 1 3M11 11.500l3-5M3 21h18"/></svg>}
const kindIcons:Record<Kind,LucideIcon|typeof Falling>={ill:HeartPulse,hurt:Bandage,crash:CarFront,fall:Falling,other_person:HandHelping}
export function KindIcon({kind}:{kind:Kind}){const Icon=kindIcons[kind]??HeartPulse;return <Icon/>}

// Shape says the status, so colour is never alone. The picture inside says what happened.
const outline:Record<St,string>={
  open:'M20 3a17 17 0 1 0 0 34a17 17 0 1 0 0-34z',
  checking:'M17.5 3.500q2.5-2.5 5 0l14 14q2.5 2.5 0 5l-14 14q-2.5 2.5-5 0l-14-14q-2.5-2.5 0-5z',
  assigned:'M9 4h22a5 5 0 0 1 5 5v22a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5z',
  on_scene:'M12 4h16q2 0 3 2l6.5 12q1 2 0 4L31 34q-1 2-3 2H12q-2 0-3-2L2.5 22q-1-2 0-4L9 6q1-2 3-2z',
  to_hospital:'M7 5h17q2 0 3.5 1.700l10 11.600q1.5 1.7 0 3.400l-10 11.600Q26 35 24 35H7q-3 0-3-3V8q0-3 3-3z',
  closed:'M20 6a14 14 0 1 0 0 28a14 14 0 1 0 0-28z',false_alarm:'M20 6a14 14 0 1 0 0 28a14 14 0 1 0 0-28z'}
export function Shape({status,kind,size=34}:{status:St;kind?:Kind;size?:number}){
  return <span className={'shape '+tone({status})} style={{width:size,height:size}}>
    <svg viewBox="0 0 40 40" className="edge" aria-hidden><path d={outline[status]}/></svg>
    {kind&&<span className="glyph">{status==='closed'?<Check/>:status==='false_alarm'?<X/>:<KindIcon kind={kind}/>}</span>}
  </span>
}
export function Signal({state='normal'}:{state?:string}){
  return <svg className={'light '+state} viewBox="0 0 24 24" aria-hidden><rect x="7" y="1.5" width="10" height="21" rx="4"/><circle cx="12" cy="6.3" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="17.7" r="2"/></svg>
}
export const yesNoIcon=(v?:YesNo)=>v==='yes'?<Check/>:v==='no'?<X/>:<CircleHelp/>
// One choice out of a few, as one control. Every option has a picture and a word.
export function Choice<V extends string>({options,value,change,label,disabled}:{options:readonly {v:V;text:string;icon:ReactNode;tone?:string}[];value?:V;change:(v:V)=>void;label:string;disabled?:boolean}){
  return <div className="choice" role="group" aria-label={label}>{options.map(o=><button type="button" key={o.v} className={o.tone??''} disabled={disabled} title={o.text} aria-label={o.text} aria-pressed={value===o.v} onClick={()=>change(o.v)}>{o.icon}<span>{o.text}</span></button>)}</div>
}
