import {Suspense,useRef,useState} from 'react'
import {again} from './again'
import {Check,Plus,X,MapPinCheck,UserX,Building2,Camera,Contact} from 'lucide-react'
import type {Emergency,Route,Unit} from '../../shared/types'
import {km,estimate,demoName,done,queue,placeName,kinds,hm} from './model'
import {useDesk,Empty,UnitIcon,Shape,Signal} from './ui'
import {bringOf} from './next'
import {Dangers,RecordDetails,Summary,MapsLink,Reach,useSeen,useOpened} from './Record'
import {MiniMap,Condition,AllergyBand} from './marks'
import {Ask,Departure,Replies,BringBig} from './Referral'
import {InjuryCamera,Photos} from './media'
import {useRoute} from './useRoute'
import {t,lang} from './strings'

const Lahore=again(()=>import('./Lahore'))
const LiveMap=(p:{e:Emergency;unit:Unit;route?:Route})=>{
  const {s}=useDesk()
  return <div className="crew-map"><Suspense fallback={<div className="empty">{t('Loading Lahore map…')}</div>}><Lahore lang={lang()} locked legend={false} emergencies={s.emergencies.filter(x=>x.id===p.e.id)} units={s.units.filter(u=>u.id===p.unit.id)} hospitals={s.hospitals} selected={p.e} route={p.route} select={()=>{}} picking={false} pick={()=>{}}/></Suspense></div>
}
function Offer({e,unit,more}:{e:Emergency;unit:Unit;more:number}){
  const {send,busy}=useDesk()
  const seen=useSeen(),d=km(unit,e)*1.35,name=placeName(e.place)
  const respond=async(yes:boolean)=>{const r=await send('/emergencies/'+e.id+'/respond',{yes}) as {result?:string}|undefined;if(yes&&r&&(!r.result||r.result==='accepted'))seen(e.id)}
  return <section className="offer" id={'card-'+e.id}>
    <MiniMap patient={e} unit={unit} exact={e.exact} height={190}/>
    <div className="sheet">
      <div className="eta"><strong>{estimate(km(unit,e))}</strong><span>{t('min')}<small>{t('{n} km',{n:d.toFixed(1)})}</small></span>{more>0&&<a className="chip" href="#others">{t('+{n} more',{n:more})}</a>}</div>
      <div className="where"><Shape status={e.status} kind={e.kind} size={52}/><div><h1 dir="auto">{name??t(kinds[e.kind])}</h1><p>{[name&&t(kinds[e.kind]),e.people>1&&t('{n} people',{n:e.people}),e.sim&&t('Simulation')].filter(Boolean).join(' · ')}</p></div></div>
      <Dangers e={e}/>{e.profile&&<AllergyBand p={e.profile}/>}
      {e.answers&&<Condition a={e.answers}/>}
    </div>
    <div className="action-bar pair-bar"><button className="huge" disabled={busy} onClick={()=>respond(false)}><X/><span>{t("Can't go")}</span></button>
      <button className="primary huge" disabled={busy} onClick={()=>respond(true)}><Check/>{t('Accept')}</button></div>
  </section>
}

function NextStep({e,route}:{e:Emergency;route?:Route}){
  const {s,send,busy,now}=useDesk()
  const r=s.referrals?.find(r=>r.id===e.requestId)??s.referrals?.find(r=>r.emergencyId===e.id)
  const sig=e.nextSignal,bring=bringOf(e,r),going=e.status==='assigned'
  const min=going?e.unit?.etaMin:e.status==='to_hospital'&&route?Math.round(route.min):undefined
  const dest=s.hospitals.find(h=>h.id===e.hospital?.id)
  const title=going?placeName(e.place)??t(kinds[e.kind]):e.status==='on_scene'?r?.status==='accepted'?t('A hospital said yes'):r?.status==='open'?t('Waiting for hospitals'):t('Choose a hospital'):dest?demoName(dest.name):t('Take the patient to hospital')
  return <section className="next-card">
    {min!=null&&<div className="eta"><strong>{min}</strong><span>{t('min')}<small>{hm(now+min*60000)}</small></span></div>}
    <div className="where"><Shape status={e.status} kind={e.kind} size={52}/><div><p>{going?t('Go to'):e.status==='on_scene'?t('Now'):t('Going to hospital')}</p><h1 dir="auto">{title}</h1></div></div>
    <BringBig b={bring}/>
    {sig&&<div className="next-signal"><Signal state={sig.state}/><span><b>{sig.name??t('Next signal')}</b><small>{sig.state==='clearing'?t('Being cleared. Look before you cross.'):t('Not cleared')} · {t('Simulation')}</small></span></div>}
    <div className="action-bar">{going?<><button className="primary huge" disabled={busy} onClick={()=>send('/emergencies/'+e.id+'/arrived')}><MapPinCheck/>{t("I've arrived")}</button><MapsLink point={e}/></>
      :<>{e.status==='on_scene'&&!r&&<a className="button primary huge" href="#ask"><Building2/>{t('Ask hospitals')}</a>}<Departure e={e} origin={e} r={r}/></>}</div>
  </section>
}

function Patient({e,unit}:{e:Emergency;unit:Unit}){
  const {s,token,send,has,busy}=useDesk()
  const [confirm,set]=useState('')
  const route=useRoute(e,token)
  const r=s.referrals?.find(r=>r.id===e.requestId)??s.referrals?.find(r=>r.emergencyId===e.id)
  const advice=r?r.targets?.flatMap(x=>x.advice?.needs??[])??[]:[]
  // Everybody answered and nobody took the patient, or somebody sent advice: the crew may ask again.
  const again=!!r&&r.status!=='accepted'&&(advice.length>0||!!r.targets?.length&&r.targets.every(x=>x.reply!=='pending'))
  const photos=e.injuries??[]
  const action=(op:string)=>send('/emergencies/'+e.id+'/'+op)
  return <div className="crew-grid">
    <div className="stack">
      <LiveMap e={e} unit={unit} route={route}/>
      <NextStep e={e} route={route}/>
      {e.profile&&<section className="card strip-card"><AllergyBand p={e.profile}/><div className="group"><strong><bdi>{e.profile.blood==='unknown'?'?':e.profile.blood}</bdi></strong><span>{t('Blood group')}</span></div></section>}
      {e.status!=='assigned'&&r&&<section className="card" id={'card-'+r.id}><h2>{t('Hospital answers')}</h2><Replies r={r}/></section>}
      {e.status==='on_scene'&&has('media')&&<section className="card stack tight"><h2><Camera/>{t('Injury photos')}</h2><Photos list={photos}/><InjuryCamera id={e.id} count={photos.length}/></section>}
      {e.status==='on_scene'&&(!r||again)&&<section className="card"><Ask key={r?.id??''+advice.length} origin={e} e={e} advised={advice} complete={()=>scrollTo({top:0,behavior:'smooth'})}/></section>}
    </div>
    <div className="stack">
      <section className="card"><Summary e={e} map={false} vital={false}/></section>
      {e.status==='assigned'&&<section className="card"><h2><Contact/>{t('Find them')}</h2><Reach e={e}/></section>}
      <section className="card"><RecordDetails e={e} answer/></section>
      {e.status!=='to_hospital'&&<section className="card stack tight"><div className="row wrap">
        {e.status==='on_scene'&&<button disabled={busy} onClick={()=>set('nobody-there')}><UserX/>{t('Nobody there')}</button>}
        <button disabled={busy} onClick={()=>set('add-patient')}><Plus/>{t('Add patient')}</button></div>
        {confirm&&<div className="stack tight"><b>{confirm==='add-patient'?t('Ask for another ambulance for a second patient?'):t('Are you sure nobody was here?')}</b>
          <div className="pair"><button onClick={()=>set('')}>{t('Cancel')}</button><button disabled={busy} className="primary" onClick={async()=>{if(await action(confirm))set('')}}>{t('Yes')}</button></div></div>}
      </section>}
    </div>
  </div>
}

export default function Crew(){
  const {s,send,busy}=useDesk()
  useOpened(()=>{})
  const unit=s.units.find(u=>u.id===s.me.unitId)
  const current=s.emergencies.find(e=>e.unit?.id===unit?.id&&e.unit&&!done(e))
  const transport=unit?.kind==='transport'
  const [picked,pick]=useState('')
  // Real people before simulated ones, then the nearest. One request fills the screen, the rest are short rows.
  const offers=transport||!unit?[]:queue(s.emergencies.filter(e=>e.offered&&e.status==='open')).sort((a,b)=>Number(a.sim)-Number(b.sim)||km(unit,a)-km(unit,b))
  // The big card never swaps under a finger. Only a real person may replace a simulated one.
  const held=useRef(''),kept=offers.find(e=>e.id===(picked||held.current))
  const first=kept&&(picked||!kept.sim||offers[0].sim)?kept:offers[0]
  held.current=first?.id??''
  const rest=offers.filter(e=>e!==first)
  if(!unit)return <Empty>{t('No unit linked to this account')}</Empty>
  const ready=unit.onDuty
  return <main className={'crew touch'+(current?' on-call':'')}>
    <div className="crew-head">
      <i className="unit-face"><UnitIcon kind={unit.kind}/></i><div className="grow"><b dir="auto">{unit.label}</b><small>{current?t('On a call'):ready?t('Ready for requests'):t('Off duty')}</small></div>
      <button className="switch" role="switch" aria-checked={ready} disabled={busy||!!current} onClick={()=>send('/unit',{onDuty:!ready})}>{t('On duty')} <i/></button>
    </div>
    {current?<Patient e={current} unit={unit} key={current.id}/>:first?<>
        <Offer key={first.id} e={first} unit={unit} more={rest.length}/>
        {rest.length>0&&<section className="other-offers" id="others"><h2>{t('Other requests')} <span className="count">{rest.length}</span></h2>
          {rest.slice(0,5).map(e=><button key={e.id} className="offer-row" onClick={()=>{pick(e.id);scrollTo({top:0,behavior:'smooth'})}}><Shape status={e.status} kind={e.kind} size={40}/><span dir="auto"><b>{placeName(e.place)??t(kinds[e.kind])}</b><small>{t(kinds[e.kind])}{e.sim?' · '+t('Simulation'):''}</small></span><em>{estimate(km(unit,e))} {t('min')}</em></button>)}
          {rest.length>5&&<small>{t('+{n} more',{n:rest.length-5})}</small>}</section>}
      </>:<div className="idle">
        <i className={'idle-face'+(ready?' ready':'')}><UnitIcon kind={unit.kind}/></i>
        <h1>{ready?t('Ready'):t('Off duty')}</h1>
        <p>{transport?t('Transport vehicles are not asked to emergencies'):ready?t('No requests right now'):t('Go on duty to receive requests')}</p>
        {!ready&&<button className="primary huge" disabled={busy} onClick={()=>send('/unit',{onDuty:true})}>{t('Go on duty')}</button>}
      </div>}
  </main>
}
