import {Suspense,useRef,useState} from 'react'
import {again} from './again'
import {ArrowLeft,Check,Plus,TriangleAlert,X,MapPinCheck,UserX,Camera,Contact,Lock} from 'lucide-react'
import type {Emergency,Route,Unit} from '../../shared/types'
import {km,estimate,demoName,done,queue,placeName,kinds,hm,duration} from './model'
import {useDesk,Availability,Empty,UnitIcon,Shape,Signal} from './ui'
import {bringOf} from './next'
import {Dangers,Flags,RecordDetails,MapsLink,Reach,useSeen,useOpened} from './Record'
import {MiniMap,Condition,AllergyBand,Journey} from './marks'
import {Ask,Departure,Replies,BringBig} from './Referral'
import {InjuryCamera,Photos} from './media'
import {useRoute} from './useRoute'
import {t,lang} from './strings'

const Lahore=again(()=>import('./Lahore'))
const LiveMap=(p:{e:Emergency;unit:Unit;route?:Route})=>{
  const {s}=useDesk()
  return <div className="crew-map"><Suspense fallback={<div className="empty">{t('Loading Lahore map…')}</div>}><Lahore lang={lang()} locked legend={false} emergencies={s.emergencies.filter(x=>x.id===p.e.id)} units={s.units.filter(u=>u.id===p.unit.id)} hospitals={s.hospitals} selected={p.e} route={p.route} select={()=>{}} picking={false} pick={()=>{}}/></Suspense></div>
}
const cameBy:Record<Emergency['source'],string>={app:'Zimma app',sensor:'Phone felt a crash',sms:'SMS',partner:'Another service',control:'Control room',sim:'Simulation'}
// The open request: everything a crew may know before it says yes. The server keeps the name, allergies, condition and exact place until then.
function Offer({e,unit}:{e:Emergency;unit:Unit}){
  const {s,send,busy,now}=useDesk()
  const seen=useSeen(),d=km(unit,e)*1.35,name=placeName(e.place)
  const respond=async(yes:boolean)=>{const r=await send('/emergencies/'+e.id+'/respond',{yes}) as {result?:string}|undefined;if(yes&&r&&(!r.result||r.result==='accepted'))seen(e.id)}
  const near=s.hospitals.map(h=>({h,far:km(e,h)})).sort((a,b)=>a.far-b.far).slice(0,3)
  const facts:[string,string][]=[['Waiting',duration((now-Date.parse(e.at))/1000)+' · '+hm(e.at)],['People',String(e.people)],['Reported by',t(e.source==='sensor'&&e.kind==='fall'?'Phone felt a fall':cameBy[e.source])+(e.reports>1?' · '+t('{n} reports',{n:e.reports}):'')],
    ['Danger',e.dangers?.length?'':t('None reported')],['Place',e.exact?t('Exact'):t('Within about 1 km')],...(e.volunteers>0?[['Helpers',t('{n} going to help',{n:e.volunteers})] as [string,string]]:[])]
  return <section className="card offer" id={'card-'+e.id}>
    <header className="task-head"><Shape status={e.status} kind={e.kind} size={36}/><div className="grow"><h1 dir="auto">{name??t(kinds[e.kind])}</h1><small>{[name&&t(kinds[e.kind]),e.people>1&&t('{n} people',{n:e.people}),e.sim&&t('Simulation')].filter(Boolean).join(' · ')}</small></div>
      <div className="task-eta"><strong>{estimate(km(unit,e))} {t('min')}</strong><small>{t('{n} km',{n:d.toFixed(1)})}</small></div></header>
    {e.profile&&<AllergyBand p={e.profile}/>}
    {e.answers&&<Condition a={e.answers}/>}
    <MiniMap patient={e} unit={unit} exact={e.exact} fill/>
    <dl className="offer-facts">{facts.map(([k,v])=><div key={k}><dt>{t(k)}</dt><dd dir="auto">{v||<Dangers e={e}/>}</dd></div>)}</dl>
    {near.length>0&&<div className="offer-near"><h2>{t('Nearest hospitals')}</h2>{near.map(({h,far})=><div key={h.id}><b dir="auto">{demoName(h.name)}</b><span>{estimate(far)} {t('min')} · {t('{n} km',{n:far.toFixed(1)})}</span><Availability status={h.status}/></div>)}</div>}
    {!e.profile&&!e.exact&&<p className="after-yes"><Lock/>{t('Opens after you accept: exact place, name, allergies, condition.')}</p>}
    <footer><button disabled={busy} onClick={()=>respond(false)}><X/>{t("Can't go")}</button><button className="primary" disabled={busy} onClick={()=>respond(true)}><Check/>{t('Accept')}</button></footer>
  </section>
}

const replaceReasons=['Vehicle broke down','Crew needs help','Road is blocked'] as const
// Left: the job now, with everything needed to do it. Right: the map and the patient.
function Patient({e,unit}:{e:Emergency;unit:Unit}){
  const {s,token,send,soft,has,busy,now}=useDesk()
  const [confirm,set]=useState('')
  const route=useRoute(e,token)
  const r=s.referrals?.find(r=>r.id===e.requestId)??s.referrals?.find(r=>r.emergencyId===e.id)
  const advice=r?r.targets?.flatMap(x=>x.advice?.needs??[])??[]:[]
  // Everybody answered and nobody took the patient, or somebody sent advice: the crew may ask again.
  const again=!!r&&r.status!=='accepted'&&(advice.length>0||!!r.targets?.length&&r.targets.every(x=>x.reply!=='pending'))
  const photos=e.injuries??[],sig=e.nextSignal,going=e.status==='assigned',here=e.status==='on_scene'
  const min=going?e.unit?.etaMin:e.status==='to_hospital'&&route?Math.round(route.min):undefined
  const dest=s.hospitals.find(h=>h.id===e.hospital?.id)
  const title=going?placeName(e.place)??t(kinds[e.kind]):here?r?.status==='accepted'?t('A hospital said yes'):r?.status==='open'?t('Waiting for hospitals'):t('Choose a hospital'):dest?demoName(dest.name):t('Take the patient to hospital')
  const under=going?t('Go to'):here?placeName(e.place)??t(kinds[e.kind]):t('Going to hospital')
  return <div className="case">
    <div className="case-main">
      <section className="card task">
        <header className="task-head"><Shape status={e.status} kind={e.kind} size={36}/><div className="grow"><small dir="auto">{under}</small><h1 dir="auto">{title}</h1></div>
          {min!=null&&<div className="task-eta"><strong>{min} {t('min')}</strong><small>{hm(now+min*60000)}</small></div>}</header>
        <Journey e={e}/>
        <BringBig b={bringOf(e,r)}/>
        {sig&&<div className="next-signal"><Signal state={sig.state}/><span><b>{sig.name??t('Next signal')}</b><small>{sig.state==='clearing'?t('Being cleared. Look before you cross.'):t('Not cleared')} · {t('Simulation')}</small></span></div>}
        {e.profile&&<div className="phone-only"><AllergyBand p={e.profile}/></div>}
        <Flags e={e}/>
        {going?<div className="task-do"><button className="primary" disabled={busy} onClick={()=>send('/emergencies/'+e.id+'/arrived')}><MapPinCheck/>{t("I've arrived")}</button><MapsLink point={e}/></div>:<Departure e={e} origin={e} r={r}/>}
      </section>
      {going&&<section className="card"><h2><Contact/>{t('Find them')}</h2><Reach e={e}/></section>}
      {!going&&r&&<section className="card" id={'card-'+r.id}><h2>{t('Hospital answers')}</h2><Replies r={r}/></section>}
      {here&&(!r||again)&&<section className="card"><Ask key={r?.id??''+advice.length} origin={e} e={e} advised={advice} complete={()=>scrollTo({top:0,behavior:'smooth'})}/></section>}
    </div>
    <div className="case-side">
      {!here&&<LiveMap e={e} unit={unit} route={route}/>}
      <section className="card"><RecordDetails e={e} answer/></section>
      {here&&has('media')&&<section className="card stack tight"><h2><Camera/>{t('Injury photos')}</h2><Photos list={photos}/><InjuryCamera id={e.id} count={photos.length}/></section>}
      {here&&<LiveMap e={e} unit={unit} route={route}/>}
      {e.status!=='to_hospital'&&<section className="other-steps">
        {here&&<button className="quiet" disabled={busy} onClick={()=>set('nobody-there')}><UserX/>{t('Nobody there')}</button>}
        <button className="quiet" disabled={busy} onClick={()=>set('add-patient')}><Plus/>{t('Add patient')}</button>
        {(going||here)&&has('replace')&&<button type="button" className="quiet" disabled={busy} onClick={()=>set(confirm==='replace'?'':'replace')}><TriangleAlert/>{t("We can't continue")}</button>}
        {confirm==='replace'?<div className="card stack tight">
          {replaceReasons.map(reason=><button type="button" key={reason} className="big" disabled={busy} onClick={async()=>{if(await soft('/emergencies/'+e.id+'/replace',{reason}))set('')}}>{t(reason)}</button>)}
          <button type="button" className="quiet" disabled={busy} onClick={()=>set('')}><ArrowLeft className="flip"/>{t('Back')}</button>
        </div>:confirm&&<div className="card stack tight"><b>{confirm==='add-patient'?t('Ask for another ambulance for a second patient?'):t('Are you sure nobody was here?')}</b>
          <div className="pair"><button onClick={()=>set('')}>{t('Cancel')}</button><button disabled={busy} className="primary" onClick={async()=>{if(await action(confirm))set('')}}>{t('Yes')}</button></div></div>}
      </section>}
    </div>
  </div>
  function action(op:string){return send('/emergencies/'+e.id+'/'+op)}
}

export default function Crew(){
  const {s,send,busy}=useDesk()
  useOpened(()=>{})
  const unit=s.units.find(u=>u.id===s.me.unitId)
  const current=s.emergencies.find(e=>e.unit?.id===unit?.id&&e.unit&&!done(e))
  const transport=unit?.kind==='transport'
  const [picked,pick]=useState('')
  // Real people before simulated ones, then the nearest. One request is open, the list is beside it.
  const offers=transport||!unit?[]:queue(s.emergencies.filter(e=>e.offered&&e.status==='open')).sort((a,b)=>Number(a.sim)-Number(b.sim)||km(unit,a)-km(unit,b))
  // The open card never swaps under a finger. Only a real person may replace a simulated one.
  const held=useRef(''),kept=offers.find(e=>e.id===(picked||held.current))
  const first=kept&&(picked||!kept.sim||offers[0].sim)?kept:offers[0]
  held.current=first?.id??''
  if(!unit)return <Empty>{t('No unit linked to this account')}</Empty>
  const ready=unit.onDuty
  return <main className={'crew touch'+(current?' on-call':'')}>
    <div className="crew-head">
      <i className="unit-face"><UnitIcon kind={unit.kind}/></i><div className="grow"><b dir="auto">{unit.label}</b><small>{current?t('On a call'):ready?t('Ready for requests'):t('Off duty')}</small></div>
      <button className="switch" role="switch" aria-checked={ready} disabled={busy||!!current} onClick={()=>send('/unit',{onDuty:!ready})}>{t('On duty')} <i/></button>
    </div>
    {current?<Patient e={current} unit={unit} key={current.id}/>:first?<div className={'requests'+(offers.length>1?'':' one')}>
        <Offer key={first.id} e={first} unit={unit}/>
        <nav className="card request-list" aria-label={t('Requests')}><h2>{t('Requests')} <span className="count">{offers.length}</span></h2>
          <div>{offers.slice(0,30).map(e=><button key={e.id} aria-current={e===first} onClick={()=>{pick(e.id);scrollTo({top:0,behavior:'smooth'})}}><Shape status={e.status} kind={e.kind} size={26}/><span dir="auto"><b>{placeName(e.place)??t(kinds[e.kind])}</b><small>{t(kinds[e.kind])}{e.sim?' · '+t('Simulation'):''}</small></span><em>{estimate(km(unit,e))} {t('min')}</em></button>)}</div></nav>
      </div>:<section className="card idle">
        <i className="disc"><UnitIcon kind={unit.kind}/></i>
        <h1>{ready?t('Ready'):t('Off duty')}</h1>
        <p>{transport?t('Transport vehicles are not asked to emergencies'):ready?t('No requests right now'):t('Go on duty to receive requests')}</p>
        {!ready&&<button className="primary" disabled={busy} onClick={()=>send('/unit',{onDuty:true})}>{t('Go on duty')}</button>}
      </section>}
  </main>
}
