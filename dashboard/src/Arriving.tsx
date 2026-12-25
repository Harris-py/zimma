import {useEffect,useRef,useState,type FormEvent} from 'react'
import {Check,Lightbulb,X,Printer,Undo2,ShieldAlert,MapPinCheck,Ticket,TriangleAlert,Ambulance,Clock,HeartHandshake,ArrowLeft} from 'lucide-react'
import type {Nearby as Near,Need,Point,Referral,Spot} from '../../shared/types'
import {accepted,escorts,gates} from './rules'
import {estimate,hm,km,demoName,kinds,placeName,words} from './model'
import {useDesk,Needs,NeedIcon,Shape} from './ui'
import {spots,spotNames} from './next'
import {brief} from './brief'
import {AllergyBand,Condition,MiniMap} from './marks'
import {Photos} from './media'
import {onSvg} from './visual'
import {Prep,Outcome} from './AfterYes'
import {RecordDetails,Summary,useSeen} from './Record'
import {AgeChip,BringBig,Departure,Replies,Services,Urgency} from './Referral'
import {t} from './strings'

// One patient is open, the others are tiles. The open one never changes by itself, so a tap cannot land on another patient.
export function usePicked(ids:string[],wanted:string){
  const [,draw]=useState(0),at=useRef(''),asked=useRef('')
  if(wanted!==asked.current){asked.current=wanted;if(ids.includes(wanted))at.current=wanted}
  if(!ids.includes(at.current))at.current=ids[0]??''
  return [at.current,(id:string)=>{at.current=id;draw(n=>n+1)}] as const
}
const Wants=({list}:{list:Need[]})=><div className="wants">{list.map(n=><span key={n}><NeedIcon need={n}/>{words(n)}</span>)}</div>
const Minutes=({n,name}:{n?:number|null;name:string})=><div className="minutes"><strong>{n??'·'}</strong><span>{name}</span></div>
export function Tiles({list,at,pick,eta}:{list:Referral[];at:string;pick:(id:string)=>void;eta:(r:Referral)=>number|undefined}){
  return list.length<2?null:<div className="tiles" role="group" aria-label={t('Patients')}>{list.map(r=>{const n=eta(r);return <button key={r.id} aria-pressed={r.id===at} className={['','help','warn','safe'][r.urgency]} onClick={()=>pick(r.id)}>
    <span className="mins">{n==null?<Clock/>:<strong>{n}</strong>}<small>{n==null?t('Not left yet'):t('min')}</small></span>
    <span className="grow"><b><NeedIcon need={r.needs[0]}/><span>{words(r.needs[0])}{r.needs.length>1&&<>{' '}<bdi dir="ltr">+{r.needs.length-1}</bdi></>}</span></b><small><i className="lamp"/>{t(['','Now','Soon','Can wait'][r.urgency])}{r.bringTo&&<> · {t(spotNames[r.bringTo.spot])}</>}</small></span></button>})}</div>
}

const noReasons=['No ventilator','No ICU bed','No specialist','Equipment is down','No space']
function Answer({r}:{r:Referral}){
  const {s,send,busy}=useDesk()
  const names=[...new Set([s.own?.dutyDoctor,...(s.own?.onCall?.cmo??[]),...(s.own?.roster??[]).filter(p=>p.onDuty).map(p=>p.name)].filter((v):v is string=>!!v))]
  const [doctor,sign]=useState(names[0]??'')
  const [mode,open]=useState<'no'|'advise'>()
  const [better,choose]=useState<Need[]>([])
  // A second tap of a fast double tap must not answer the next patient.
  const [calm,settle]=useState(false)
  useEffect(()=>{const id=setTimeout(()=>settle(true),600);return ()=>clearTimeout(id)},[])
  const off=busy||!calm
  const act=(body:Record<string,unknown>)=>send('/referrals/'+r.id+'/answer',body)
  const back=<button type="button" className="quiet" onClick={()=>open(undefined)}><ArrowLeft className="flip"/>{t('Go back')}</button>
  if(mode==='no')return <div className="decide"><b className="ask-line">{t('Why not? One tap sends it.')}</b><div className="reasons">{noReasons.map(v=><button key={v} className="big" disabled={off} onClick={()=>act({yes:false,reason:v})}>{t(v)}</button>)}</div>{back}</div>
  if(mode==='advise')return <form className="decide" onSubmit={async(e:FormEvent<HTMLFormElement>)=>{
      e.preventDefault()
      const text=String(new FormData(e.currentTarget).get('text')).trim()
      await act({advise:{needs:better.slice(0,5),...(text?{text}:{})}})
    }}><b className="ask-line">{t('What does this patient need?')}</b><Services selected={better} change={choose}/><label>{t('Short note (not needed)')}<input name="text" maxLength={200}/></label>
      <button className="primary big" disabled={off||!better.length}>{t('Send advice to the crew')}</button>{back}</form>
  return <div className="decide">
    <button className="go huge" disabled={off||!doctor.trim()} onClick={()=>act({yes:true,confirmedBy:doctor.trim()})}><Check/><span>{t('Yes, bring them')}<small>{t('Holds one bed')}</small></span></button>
    <div className="two"><button className="big" onClick={()=>open('no')}><X/>{t('No')}</button><button className="big" onClick={()=>open('advise')}><Lightbulb/>{t('Needs something else')}</button></div>
    <label className="signed"><span>{t('Doctor answering')}</span><input list={'doctors-'+r.id} value={doctor} onChange={e=>sign(e.target.value)} maxLength={120} placeholder={t('Name of duty doctor')}/><datalist id={'doctors-'+r.id}>{names.map(n=><option key={n} value={n}/>)}</datalist></label>
  </div>
}

// The crew has not left yet, so this is our own guess from the straight distance.
export const useEta=(origin:Point)=>{const {s}=useDesk();return (r:Referral)=>{const e=s.emergencies.find(e=>e.id===r.emergencyId)??s.hospitals.find(h=>demoName(h.name)===demoName(r.from));return r.etaMin??(e?estimate(km(e,origin)):undefined)}}
export function Waiting({r,origin}:{r:Referral;origin:Point}){
  const {s}=useDesk(),eta=useEta(origin)(r)
  const e=s.emergencies.find(e=>e.id===r.emergencyId),photos=r.injuries??[]
  const picture=photos.length>0||!!e&&onSvg(e)
  return <article className={'patient-card waiting-card'+(picture?'':' plain')} id={'card-'+r.id}>
    <div className="facts-side">
      <div className="labels"><Urgency n={r.urgency}/><AgeChip age={r.age}/>{r.blood&&r.blood!=='unknown'&&<span className="chip"><bdi>{r.blood}</bdi></span>}</div>
      <div className="lead">{eta!=null&&<Minutes n={eta} name={r.etaMin!=null?t('min away'):t('min away (our guess)')}/>}<Wants list={r.needs}/></div>
      {e?.profile?<AllergyBand p={e.profile}/>:<p className="hush"><TriangleAlert/>{r.emergencyId?t('Allergies: the medical card opens after your yes. Ask the crew.'):t('Allergies: not told. Ask the sender.')}</p>}
      {r.note&&<p className="said" dir="auto">{r.note}</p>}
      <p className="from"><Ambulance/><span><b dir="auto">{r.fromKind==='hospital'?demoName(r.from):r.from}</b>{e?.place&&<> · <span dir="auto">{placeName(e.place)}</span></>} · {hm(r.at)}</span></p>
      <More r={r}/>
    </div>
    {picture&&<div className="picture">{photos.length>0?<Photos list={photos}/>:<MiniMap patient={e!} hospital={origin} unit={e!.unit} exact={e!.exact} fill/>}</div>}
    <div className="do-side"><Answer r={r}/></div>
  </article>
}
const More=({r}:{r:Referral})=>{
  const rows=([['Treatment given',r.treatment],['Reason',r.fromKind==='hospital'?r.reason:''],['Condition on leaving',r.condition],['Tests',r.tests],['Can be moved because',r.gate&&t(gates[r.gate])],['Family told and agrees',r.familyAgrees===undefined?'':r.familyAgrees?t('Yes'):t('No')],['Escort',r.escort&&t(escorts[r.escort])]] as const).filter(([,v])=>v)
  return rows.length?<dl className="plain-facts">{rows.map(([k,v])=><div key={k}><dt>{t(k)}</dt><dd dir="auto">{v}</dd></div>)}</dl>:null
}

// Sent by us, or finished.
export function Request({r,origin,history=false,print}:{r:Referral;origin:Point;history?:boolean;print:(id:string)=>void}){
  const {s,send,busy}=useDesk()
  const [cancel,ask]=useState(false)
  const seen=useSeen()
  const e=s.emergencies.find(e=>e.id===r.emergencyId),outgoing=r.direction==='out'
  return <article className="card stack snug sent-card" id={'card-'+r.id}>
    <div className="row">{e?<Shape status={e.status} kind={e.kind} size={44}/>:<i className="disc"><Ticket/></i>}
      <div className="grow"><h3 dir="auto">{outgoing?t('Sent by us'):r.fromKind==='hospital'?demoName(r.from):r.from}</h3>{e&&<small dir="auto">{t(kinds[e.kind])}{e.place&&' · '+placeName(e.place)}</small>}</div>
      {r.etaMin!=null&&!history&&<span className="drive"><strong>{r.etaMin}</strong><small>{t('min')}</small></span>}</div>
    {!!r.injuries?.length&&<Photos list={r.injuries}/>}
    <Replies r={r}/>
    {history&&r.myReply&&<p>{t('Our reply')}: {words(r.myReply)}</p>}
    {accepted(r)&&r.status==='arrived'&&<Outcome r={r}/>}
    {e&&<details onToggle={ev=>{if(ev.currentTarget.open)seen(e.id)}}><summary>{t('Full record')}</summary><Summary e={e}/><RecordDetails e={e}/></details>}
    {!!(r.confirmedBy||r.answeredAt)&&(outgoing||accepted(r))&&<button onClick={()=>print(r.id)}><Printer/>{t('Print record')}</button>}
    {!history&&outgoing&&<><Departure origin={origin} r={r}/>
      {r.status!=='departed'&&(cancel?<div className="two"><button onClick={()=>ask(false)}>{t('Keep it')}</button><button className="danger" disabled={busy} onClick={()=>send('/referrals/'+r.id+'/cancel')}>{t('Yes, cancel it')}</button></div>:<button className="quiet" onClick={()=>ask(true)}>{t('Cancel referral')}</button>)}</>}
  </article>
}

const withdrawReasons=['No bed now','Specialist not available','Major incident at this hospital'] as const
// The doctor at the door has two or three minutes for each patient. This must be read in three seconds.
export function Coming({r,origin,slip}:{r:Referral;origin:Point;slip:(id:string)=>void}){
  const {s,send,soft,has,busy,now}=useDesk()
  const [place,choose]=useState(false)
  const [withdraw,setWithdraw]=useState(false)
  const seen=useSeen()
  const e=s.emergencies.find(e=>e.id===r.emergencyId),p=e?.profile,photo=[...(r.injuries??e?.injuries??[]),...(e?.media.filter(m=>m.kind!=='voice')??[])]
  const blood=p?.blood&&p.blood!=='unknown'?p.blood:r.blood,left=r.status==='departed',canWithdraw=r.status==='accepted'&&has('withdraw')
  const spot=(v:Spot,gate?:string)=>soft('/referrals/'+r.id+'/bring-to',{spot:v,...(gate?{gate}:{})}).then(()=>choose(false))
  const picture=photo.length>0||!!e&&onSvg(e),b=e&&brief(e,now)
  return <article className={'patient-card'+(picture?'':' plain')} id={'card-'+r.id}>
    <div className="facts-side">
      <div className="labels"><Urgency n={r.urgency}/><AgeChip age={r.age}/></div>
      {b&&<div className="brief"><p>{b.what}</p>{b.help.length>0&&<p>{t('How to help them')}: {b.help.map(h=><span key={h.name}><b>{h.name}</b> · {h.how} </span>)}</p>}</div>}
      <div className="lead">{left?<Minutes n={r.etaMin??null} name={t('min away')}/>:<div className="minutes not-left"><Clock/><span>{t('Not left yet')}</span></div>}<Wants list={r.needs}/></div>
      {p?<AllergyBand p={p}/>:<div className="allergy empty"><small><TriangleAlert/>{t('Allergies')}</small><strong>{t('Card not known')}</strong></div>}
      <div className="group"><strong><bdi>{blood&&blood!=='unknown'?blood:'?'}</bdi></strong><span>{t('Blood group')}<small>{!blood||blood==='unknown'?t('Not known'):p?.bloodFrom==='report'?t('From a report'):t('Person said so. Cross-match.')}</small></span></div>
      <Condition a={e?.answers}/>
      {r.note&&<p className="said" dir="auto">{r.note}</p>}
      <More r={r}/>
    </div>
    {picture&&<div className="picture">{photo.length>0?<Photos list={photo.slice(0,4)}/>:<MiniMap patient={e!} hospital={origin} unit={e!.unit} exact={e!.exact} fill/>}</div>}
    <div className="do-side">
      {has('bring-to')&&(r.bringTo&&!place?<button className="bring-button" onClick={()=>choose(true)}><BringBig b={r.bringTo}/><span className="sr">{t('Change')}</span></button>:<form className="bring-form" onSubmit={ev=>{
        ev.preventDefault()
        const d=new FormData(ev.currentTarget),v=(ev.nativeEvent as SubmitEvent).submitter?.getAttribute('value') as Spot
        void spot(v,String(d.get('gate')).trim())
      }}><b className="ask-line">{t('Where should they bring the patient?')}</b>
        {/* A press on Enter in this field must not pick a room. */}
        <input name="gate" aria-label={t('Gate')} placeholder={t('Gate (not needed)')} maxLength={40} defaultValue={r.bringTo?.gate} onKeyDown={ev=>{if(ev.key==='Enter')ev.preventDefault()}}/>
        <div className="spots">{spots.map(v=><button key={v} value={v} disabled={busy} aria-pressed={r.bringTo?.spot===v}>{t(spotNames[v])}</button>)}</div></form>)}
      {accepted(r)&&<Prep r={r}/>}
      {r.policeCase&&<p className="notice warn"><ShieldAlert/><span>{t('Tell the police. Treat first.')}</span></p>}
      {left&&<button className="primary huge" disabled={busy} onClick={()=>send('/referrals/'+r.id+'/arrived')}><MapPinCheck/>{t('Patient has arrived')}</button>}
      <div className="two">{has('police')&&<button aria-pressed={!!r.policeCase} disabled={busy} onClick={()=>soft('/referrals/'+r.id+'/police',{yes:!r.policeCase})}><ShieldAlert/>{t('Police case')}</button>}
        <button onClick={()=>slip(r.id)}><Printer/>{t('Print slip')}</button></div>
      {canWithdraw&&(withdraw?<div className="reasons">
        {withdrawReasons.map(reason=><button type="button" key={reason} className="big" disabled={busy} onClick={async()=>{if(await soft('/referrals/'+r.id+'/withdraw',{reason}))setWithdraw(false)}}>{t(reason)}</button>)}
        <button type="button" className="quiet big" disabled={busy} onClick={()=>setWithdraw(false)}><ArrowLeft className="flip"/>{t('Back')}</button>
      </div>:<button type="button" className="quiet big" disabled={busy} onClick={()=>setWithdraw(true)}><Undo2/>{t("We can't take this patient now")}</button>)}
    </div>
    {e&&<details className="whole" onToggle={ev=>{if(ev.currentTarget.open)seen(e.id)}}><summary>{t('Full record')} · {hm(r.at)}</summary><div className="record-wide">{photo.length>0&&<MiniMap patient={e} hospital={origin} unit={e.unit} exact={e.exact}/>}<RecordDetails e={e}/></div></details>}
  </article>
}

export function Nearby({list}:{list:Near[]}){
  const {soft,has,busy,now}=useDesk()
  const [all,show]=useState(false)
  const sorted=[...list].sort((a,b)=>a.km-b.km),shown=sorted.filter((n,i)=>all||i<6||n.ready)
  return <section className="near-us"><header><h2>{t('Near us')} <span className="count">{list.length}</span></h2>{list.length>6&&<button className="quiet" onClick={()=>show(!all)}>{all?t('Show less'):t('Show all {n}',{n:list.length})}</button>}</header>
    {list.length?<div className="near-rows">{shown.map(n=><article key={n.id} className={n.ready?'offered':''}>
      <Shape status={n.status} kind={n.kind} size={40}/>
      <div className="grow"><b dir="auto">{placeName(n.place)??t(kinds[n.kind])}</b><small>{n.etaMin!=null?t('{n} min',{n:n.etaMin}):t('{n} km',{n:n.km.toFixed(1)})} · {t(kinds[n.kind])}{n.readyUntil&&n.ready&&<> · {t('Ends in {n} min',{n:Math.max(0,Math.ceil((Date.parse(n.readyUntil)-now)/60000))})}</>}</small>{!!n.needs?.length&&<Needs list={n.needs}/>}</div>
      {has('ready')&&(n.ready?<button className="taken" disabled={busy} aria-label={t('We offered. Take it back')} onClick={()=>soft('/emergencies/'+n.id+'/ready',{ready:false})}><Undo2/>{t('Take it back')}</button>
        :<button disabled={busy} aria-label={t('We can take this one')+': '+(placeName(n.place)??n.code)} onClick={()=>soft('/emergencies/'+n.id+'/ready',{ready:true})}><HeartHandshake/>{t('We can take')}</button>)}
    </article>)}</div>:<p>{t('No emergencies near us that we can help with')}</p>}
  </section>
}
