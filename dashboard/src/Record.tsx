import {useEffect,type ReactNode} from 'react'
import {MapPin,Users,Navigation,UserCheck,TriangleAlert,Headset,BatteryLow,BatteryMedium,DoorOpen,BellRing,VolumeX,Volume2,MessageCircle,Ambulance,Building2,MessageSquareText,Images,History,Activity,MessageCircleQuestion,Eye,Home,Bandage} from 'lucide-react'
import type {Card,Emergency,Sms} from '../../shared/types'
import {age,allowed,clock,demoName,done,hm,kinds,placeName,since,tone,words,statuses} from './model'
import {Empty,Shape,useDesk,yesNoIcon} from './ui'
import type {Photo} from './next'
import {AllergyBand,Condition,Journey,MedicalCard,CopyPlace,MiniMap,Sensor,Timeline} from './marks'
import {dangerNames,groups} from './brief'
import {CrewVoice,Heard,Photos,Voice} from './media'
import {lang,t} from './strings'

export function Messages({list,select}:{list:Sms[];select?:(id:string)=>void}){
  return list.length?<div className="bubbles">{[...list].sort((a,b)=>b.at.localeCompare(a.at)).map(m=><article key={m.id} className={m.direction}>
    <p dir="auto">{m.text}</p><small><bdi>{m.number}</bdi> · {clock(m.at)}{m.direction==='out'&&' · '+words(m.status)}</small>
    {select&&m.emergencyId&&<button onClick={()=>select(m.emergencyId!)}>{t('Open')}</button>}
  </article>)}</div>:<Empty>{t('No messages yet')}</Empty>
}

export const Dangers=({e}:{e:Emergency})=>e.dangers?.length?<div className="needs">{e.dangers.map(d=><span key={d} className="chip help"><TriangleAlert/>{t(dangerNames[d])}</span>)}</div>:null
const Warn=({icon,children}:{icon:ReactNode;children:ReactNode})=><p className="notice warn">{icon}<span>{children}</span></p>
const short=(v:string)=>v.replace(' (demo)','')
// Where first, then what and when. It stays on top while the record scrolls.
export function Head({e}:{e:Emergency}){
  const {now}=useDesk(),name=placeName(e.place)
  return <div className="record-top"><Shape status={e.status} kind={e.kind} size={32}/><div><h2 dir="auto">{name??t(kinds[e.kind])}</h2><small><b className={'tone '+tone(e)}>{t(statuses[e.status])}</b>{name&&<> · {t(kinds[e.kind])}</>} · <span className="nowrap">{age(e.at,now)}</span></small></div>
    {e.people>1&&<span className="many" title={t('People')}><Users/>{e.people}</span>}</div>
}
export function Going({e}:{e:Emergency}){
  if(!e.unit&&!e.hospital)return null
  return <div className="going">
    {e.unit&&<div><i className="disc"><Ambulance/></i><span><b dir="auto">{short(e.unit.label)}</b><small dir="auto">{e.unit.service}</small></span>{e.status==='assigned'&&<strong>{t('{n} min',{n:e.unit.etaMin})}<small>{t('{n} km',{n:e.unit.km.toFixed(1)})}</small></strong>}</div>}
    {e.hospital?<div><i className="disc yes"><Building2/></i><span><b dir="auto">{demoName(e.hospital.name)}</b><small dir="auto">{e.hospital.confirmedBy?t('Yes from {x}',{x:e.hospital.confirmedBy}):t('No answer yet')}</small></span>{e.seen?.hospitalAt&&<em className="safe"><Eye/>{t('Seen')}</em>}</div>
      :e.unit&&['on_scene','to_hospital'].includes(e.status)&&<div className="none"><i className="disc"><Building2/></i><span>{t('No hospital yet')}</span></div>}
  </div>
}
export function Flags({e}:{e:Emergency}){
  const facts=e.landmark||e.battery!=null||e.volunteers>0||e.reports>1||e.partner
  if(!facts&&!e.dangers?.length&&!e.saysSafe&&!e.suspect&&!e.needsHuman&&!e.note)return null
  return <div className="stack tight">
    <Dangers e={e}/>
    {e.saysSafe&&<Warn icon={<UserCheck/>}>{t('Says safe. Phone to confirm.')} <time>{hm(e.saysSafe.at)}</time></Warn>}
    {e.suspect&&<Warn icon={<TriangleAlert/>}>{t('Check this report with the caller.')}</Warn>}
    {e.needsHuman&&<Warn icon={<Headset/>}>{t('Needs a person to check.')}</Warn>}
    {e.note&&<p className="quote" dir="auto">{e.note}</p>}
    {facts&&<div className="needs facts">
      {e.landmark&&<span className="chip" dir="auto"><DoorOpen/>{e.landmark}</span>}
      {e.battery!=null&&<span className={'chip '+(e.battery<15?'warn':'')} title={t('Phone battery')}>{e.battery<15?<BatteryLow/>:<BatteryMedium/>}<span className="sr">{t('Phone battery')}</span><bdi>{e.battery}%</bdi></span>}
      {e.volunteers>0&&<span className="chip"><Users/>{t('{n} going to help',{n:e.volunteers})}</span>}
      {e.reports>1&&<span className="chip"><MessageCircle/>{t('{n} reports',{n:e.reports})}</span>}
      {e.partner&&<span className="chip"><Building2/>{e.partner.name} <bdi>{e.partner.theirId}</bdi></span>}
    </div>}
  </div>
}
export function Summary({e,map=true,vital=true}:{e:Emergency;map?:boolean;vital?:boolean}){
  const {s}=useDesk()
  const hospital=s.hospitals.find(h=>h.id===e.hospital?.id)
  return <div className="stack snug">
    <Head e={e}/>
    {map&&<MiniMap patient={e} unit={e.unit&&!done(e)?e.unit:undefined} hospital={e.status==='to_hospital'?hospital:undefined} exact={e.exact} height={170}/>}
    {vital&&allowed(s,e)&&e.profile&&!done(e)&&<div className="vital"><AllergyBand p={e.profile}/><div className="group"><strong><bdi>{e.profile.blood==='unknown'?'?':e.profile.blood}</bdi></strong><small>{t('Blood group')}</small></div></div>}
    <Journey e={e}/><Going e={e}/><Flags e={e}/>
  </div>
}

export function MapsLink({point,label,primary}:{point:{lat:number;lng:number};label?:string;primary?:boolean}){
  return <a className={'button'+(primary?' primary next-action':'')} target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+point.lat+','+point.lng}><Navigation/>{label??t('Drive with Google Maps')}</a>
}

// Tell the phone that a person really opened this record. Only after a tap, never for a hidden tab.
export function useSeen(){
  const {soft}=useDesk()
  return (id:string)=>{if(document.visibilityState==='visible')void soft('/emergencies/'+id+'/seen')}
}

const cards:[Card,string,typeof Eye][]=[['safe_to_talk','Safe to talk?',MessageCircle],['see_ambulance','See the ambulance?',Eye],['someone_with_you','Someone with you?',Users],['inside_building','Inside a building?',Home],['meet_at_road','Can someone come to the road?',MapPin]]
export function Reach({e}:{e:Emergency}){
  const {soft,has,busy,now}=useDesk()
  const ring=e.ring,on=!!ring&&Date.parse(ring.until)>now&&!ring.refused
  const silent=e.prompts?.some(p=>p.card==='safe_to_talk'&&p.answer==='no')
  const path='/emergencies/'+e.id
  if(done(e)||!has('ring')&&!has('prompts'))return null
  return <div className="stack tight reach">
    {has('ring')&&<button type="button" className={'ringer'+(on?' on':'')} disabled={busy||silent} onClick={()=>soft(path+'/ring',{on:!on})}>
      {silent||ring?.refused?<VolumeX/>:on?<Volume2/>:<BellRing/>}<span>{silent||ring?.refused?t('They asked for silence'):on?t('Stop the ringing'):t('Make their phone ring')}</span>
      {on&&<small>{ring!.heardAt?t('Phone is ringing'):t('Sent. Waiting for the phone.')}</small>}</button>}
    {has('prompts')&&<div className="questions" role="group" aria-label={t('Silent questions')}>{cards.map(([card,text,Icon])=>{
      const p=e.prompts?.findLast(p=>p.card===card)
      return <button type="button" key={card} disabled={busy||!!p&&!p.answer&&now-Date.parse(p.at)<60000} onClick={()=>soft(path+'/prompts',{card})}><Icon/><span>{t(text)}</span>
        {p&&<b className={p.answer?p.answer==='yes'?'safe':'help':'warn'}>{p.answer?yesNoIcon(p.answer):<MessageCircleQuestion/>}{p.answer?t(p.answer==='yes'?'Yes':'No'):t('No reply')}</b>}</button>})}</div>}
  </div>
}

export function RecordDetails({e,answer=false}:{e:Emergency;answer?:boolean}){
  const {s,soft,has,busy,now}=useDesk()
  const can=allowed(s,e),media:Photo[]=can?e.media:[],injuries=can?e.injuries??[]:[]
  const photos=media.filter(m=>m.kind!=='voice'),voice=media.filter(m=>m.kind==='voice')
  const crew=answer&&can&&!done(e)&&has('answers')&&s.me.role==='ambulance',mine=crew?voice.findLast(m=>m.by==='crew'):undefined
  const sms=s.sms?.filter(m=>m.emergencyId===e.id)
  const edit=answer&&can&&!done(e)&&has('answers')
  return <div className="details">
    {can&&<section><MedicalCard p={e.profile} e={e}/></section>}
    {injuries.length>0&&<section><h3><Bandage/>{t('Injury photos')}</h3><Photos list={injuries}/></section>}
    {media.length>(mine?1:0)&&<section><h3><Images/>{t('Photos and voice')}</h3><div className="stack tight">{voice.filter(m=>m!==mine).map((m:Photo)=><div key={m.id}>{m.by==='crew'&&<small>{t('Said by the crew')} · {since(m.at,now)}</small>}<Voice m={m}/><Heard m={m} e={e} change={edit&&s.me.role==='control'&&m.by!=='crew'}/></div>)}<Photos list={photos}/></div></section>}
    {can&&(e.answers||edit)&&<section><h3><Activity/>{t('Condition')}</h3>
      <Condition a={e.answers} disabled={busy} change={edit?(k,v)=>void soft('/emergencies/'+e.id+'/answers',{[k]:v,at:new Date().toISOString()}):undefined}/>
      {e.answers&&groups(e.answers,now).map((g,_,all)=><small key={g.asks[0]} className="told">{all.length>1&&g.asks.map(k=>t(({awake:'Awake',breathing:'Breathing',bleeding:'Heavy bleeding'} as const)[k])).join(lang()==='ur'?'، ':', ')+': '}{t(({person:'Told by the person',control:'Written by control',crew:'Checked by the crew'} as const)[g.by])} · {g.when}</small>)}
      {crew&&<CrewVoice id={e.id}/>}
      {mine&&<div><small>{t('Said by the crew')} · {since(mine.at,now)}</small><Voice m={mine}/><Heard m={mine} e={e} change/></div>}
    </section>}
    {e.sensor&&<section><Sensor e={e}/></section>}
    <section><h3><History/>{t('What happened')}</h3><Timeline e={e}/></section>
    {!!sms?.length&&<section><h3><MessageSquareText/>SMS</h3><Messages list={sms}/></section>}
    <div className="fix"><CopyPlace p={e} exact={e.exact}/><small><bdi>{e.code}</bdi> · {e.exact?e.accuracyM!=null&&t('Place is right to about {n} m',{n:Math.round(e.accuracyM)}):t('Approximate place')} · {since(e.locationAt,now)}</small></div>
  </div>
}
// Opens from a toast or the bell: move to the card and mark it for a moment.
export function useOpened(pick:(id:string)=>void){
  const {open}=useDesk()
  useEffect(()=>{if(open){pick(open.id);setTimeout(()=>document.getElementById('card-'+open.id)?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),60)}},[open?.n])
}
