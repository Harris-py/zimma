import {useState,type FormEvent} from 'react'
import {ArrowRight,Check,Hospital as Clinic,Sparkle,Baby,User,Accessibility,Siren,Clock,Coffee,Lightbulb,X,Hourglass,CircleSlash,Phone,TriangleAlert,Droplet,DoorOpen} from 'lucide-react'
import type {Point,Referral,Emergency,Need,Team,Hospital,BringTo} from '../../shared/types'
import {blood,needs,words,km,estimate,demoName,finished,hm} from './model'
import {useDesk,Availability,Empty,Choice,NeedIcon,Needs} from './ui'
import {askFirst,referralProblem,rankHospitals,leaveOrder,gates,escorts,teams} from './rules'
import {spotNames} from './next'
import {MapsLink} from './Record'
import {Photos} from './media'
import {t} from './strings'

export function Services({selected,change}:{selected:Need[];change:(v:Need[])=>void}){
  return <div className="need-grid">{needs.map(n=><button type="button" key={n} aria-pressed={selected.includes(n)} onClick={()=>change(selected.includes(n)?selected.filter(k=>k!==n):[...selected,n])}>
    <NeedIcon need={n}/><span>{words(n)}</span></button>)}</div>
}
const urgent=[{v:'1',text:'Now',icon:<Siren/>,tone:'help'},{v:'2',text:'Soon',icon:<Clock/>,tone:'warn'},{v:'3',text:'Can wait',icon:<Coffee/>,tone:'safe'}] as const
const ages=[{v:'child',text:'Child',icon:<Baby/>},{v:'adult',text:'Adult',icon:<User/>},{v:'elderly',text:'Elderly',icon:<Accessibility/>}] as const
export function Urgency({n}:{n:number}){const u=urgent[n-1]??urgent[0];return <span className={'badge '+u.tone}>{u.icon}{t(u.text)}</span>}
export function AgeChip({age}:{age:Referral['age']}){const a=ages.find(a=>a.v===age)??ages[1];return <span className="chip">{a.icon}{t(a.text)}</span>}

export const spotName=(s:BringTo['spot'])=>t(spotNames[s]??s)
export function BringBig({b}:{b?:BringTo}){
  return b?<div className="bring" role="status"><DoorOpen/><span><small>{t('Bring to')}</small><strong>{spotName(b.spot)}</strong></span>{b.gate&&<b dir="auto">{b.gate}</b>}</div>:null
}

export function Ask({origin,e,advised=[],complete}:{origin:Point;e?:Emergency;advised?:Need[];complete:()=>void}){
  const {s,send,busy}=useDesk()
  const ready=e?.ready?.map(o=>o.hospitalId)??[]
  const first=(want:Need[])=>e?askFirst(s.hospitals,origin,want,ready):[]
  const [selected,setNeeds]=useState<Need[]>([...new Set([...advised,...(e?.needs??[])])])
  const [targets,setTargets]=useState<string[]>(()=>first(selected)),[own,mine]=useState(false)
  // Ticked for the crew until it ticks or unticks one itself. Nothing is sent before a person presses the button.
  const choose=(want:Need[])=>{setNeeds(want);if(!own)setTargets(first(want))}
  const target=(ids:string[])=>{mine(true);setTargets(ids)}
   const [rush,setRush]=useState<string>('1')
  const [age,setAge]=useState<string>(()=>{const a=e?.profile?.age;return a==null?'adult':a<13?'child':a>=65?'elderly':'adult'})
  const photos=e?.injuries??[]
  const [skip,leaveOut]=useState<string[]>([])
  const [all,showAll]=useState(false),[search,look]=useState('')
  const [problem,complain]=useState('')
  const ranked=rankHospitals(s.hospitals.filter(h=>h.id!==s.me.hospitalId),origin,selected,ready)
  const find=search.trim().toLowerCase(),found=find?ranked.filter(h=>h.name.toLowerCase().includes(find)):ranked
  const visible=[...found.filter((h,i)=>all||i<5||targets.includes(h.id)),...ranked.filter(h=>targets.includes(h.id)&&!found.includes(h))]
  async function submit(ev:FormEvent<HTMLFormElement>){
    ev.preventDefault()
    const form=Object.fromEntries(new FormData(ev.currentTarget))
    const body:Record<string,unknown>={...form,age,urgency:Number(rush),needs:selected,targets}
    const sending=photos.filter(p=>!skip.includes(p.id)).map(p=>p.id)
    if(sending.length)body.mediaIds=sending
    // Hospital to hospital referrals must pass the legal gate. Crews asking do not.
    if(!e){
      body.familyAgrees=form.familyAgrees==='yes'?true:form.familyAgrees==='no'?false:undefined
      const missing=referralProblem(body,selected.length,targets.length)
      complain(missing)
      if(missing)return
    }
    const result=await send(e?'/emergencies/'+e.id+'/ask-hospitals':'/referrals',body)
    if(result)complete()
  }
  const medical=<><label>{t('Blood group')}<select name="blood" defaultValue={e?.profile?.blood??'unknown'}><option value="unknown">{t('Unknown')}</option>{blood.map(b=><option key={b}>{b}</option>)}</select></label>
    <label>{t('Note')}<textarea name="note" rows={2} maxLength={1000}/></label>
    <label>{t('Treatment given')}<input name="treatment" required={!e} maxLength={500}/></label></>
  return <form className="stack ask" id="ask" onSubmit={submit}>
    <h3><Clinic/>{e?t('Ask hospitals'):t('Refer a patient')}</h3>
    {!e&&<fieldset className="stack tight"><legend>{t('Why can the patient be moved? (required)')}</legend>
      {Object.entries(gates).map(([k,v])=><label className="row" key={k}><input type="radio" name="gate" value={k} required/>{t(v)}</label>)}
    </fieldset>}
    <fieldset><legend>{t('What does the patient need?')}</legend><Services selected={selected} change={choose}/></fieldset>
    <div className="pair"><fieldset><legend>{t('How soon?')}</legend><Choice label={t('How soon?')} options={urgent.map(u=>({...u,text:t(u.text)}))} value={rush as '1'} change={setRush}/></fieldset>
      <fieldset><legend>{t('Age')}</legend><Choice label={t('Age')} options={ages.map(a=>({...a,text:t(a.text)}))} value={age as 'adult'} change={setAge}/></fieldset></div>
    {photos.length>0&&<fieldset><legend>{t('Injury photos to send')}</legend><Photos list={photos} picked={photos.filter(p=>!skip.includes(p.id)).map(p=>p.id)} pick={id=>leaveOut(o=>o.includes(id)?o.filter(x=>x!==id):[...o,id])}/></fieldset>}
    <fieldset><legend>{t('Choose 1 to 5 hospitals')} <span className="count">{targets.length} / 5</span></legend>
      {!own&&targets.length>0&&<p className="row safe-text" role="status"><Check/>{t('Nearest that can treat this are ticked. Change them if you want.')}</p>}
      <small>{t('Distance is a straight line, not the road. Minutes are a guess.')}</small>
      {ranked.length>5&&<input type="search" value={search} onChange={ev=>look(ev.target.value)} onKeyDown={ev=>{if(ev.key==='Enter')ev.preventDefault()}} placeholder={t('Search a hospital')} aria-label={t('Search a hospital')}/>}
      <div className="hospital-cards">{visible.map(h=>{const on=targets.includes(h.id),d=km(origin,h);return <button type="button" key={h.id} className="hospital-card" aria-pressed={on} disabled={targets.length===5&&!on} onClick={()=>target(on?targets.filter(id=>id!==h.id):[...targets,h.id])}>
        <span className="drive"><strong>{estimate(d)}</strong><small>{t('min')}</small></span>
        <span className="grow"><b dir="auto">{demoName(h.name)}</b><small>{t('{n} km',{n:d.toFixed(1)})}{!!h.teams?.length&&' · '+h.teams.map(x=>t(teams[x as Team]??x)).join(', ')}</small>
          <span className="icons">{h.services.map(n=><i key={n} title={words(n)} className={selected.includes(n)?'on':''}><NeedIcon need={n}/><span className="sr">{words(n)}</span></i>)}</span></span>
        <span className="tail">{h.majorIncident?<span className="badge help"><TriangleAlert/>{t('Major incident')}</span>:ready.includes(h.id)?<span className="badge safe"><Sparkle/>{t('Ready for you')}</span>:<Availability status={h.status}/>}<i className="tick">{on&&<Check/>}</i></span>
      </button>})}{!found.length&&<Empty>{t('No matching hospitals')}</Empty>}</div>
      {found.length>5&&<button type="button" onClick={()=>showAll(!all)}>{all?t('Show less'):t('Show more')}</button>}
    </fieldset>
    {e?<details><summary>{t('Add details (not needed)')}</summary><div className="stack tight">{medical}</div></details>:<>
      <label>{t('Reason for referral')}<input required name="reason" maxLength={500}/></label>{medical}
      <label>{t('Condition on leaving')}<textarea name="condition" required rows={2} maxLength={500}/></label>
      <label>{t('Tests done and results (write None if none)')}<textarea name="tests" required rows={2} maxLength={500}/></label>
      <div className="pair">
        <label>{t('Family told and agrees')}<select name="familyAgrees" required defaultValue=""><option value="" disabled>{t('Choose')}</option><option value="yes">{t('Yes')}</option><option value="no">{t('No')}</option></select></label>
        <label>{t('Escort')}<select name="escort" required defaultValue=""><option value="" disabled>{t('Choose')}</option>{Object.entries(escorts).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
      </div></>}
    {problem&&<p className="alert" role="alert">{t(problem)}</p>}
    <button className="primary big" disabled={busy||!targets.length||!selected.length}>{targets.length?t('Ask {n} hospitals',{n:targets.length}):t('Send request')} <ArrowRight className="flip"/></button>
    {!selected.length&&<small>{t('First pick what the patient needs.')}</small>}
  </form>
}

const replyLook:Record<string,[typeof Check,string]>={accepted:[Check,'safe'],pending:[Hourglass,'warn'],declined:[X,'help'],advised:[Lightbulb,'moving'],no_answer:[CircleSlash,''],warned:[Phone,'moving']}
export function PatientLine({r}:{r:Referral}){
  return <div className="needs"><Urgency n={r.urgency}/><AgeChip age={r.age}/>{r.blood&&r.blood!=='unknown'&&<span className="chip"><Droplet/><bdi>{r.blood}</bdi></span>}</div>
}
export function Replies({r,brief=false}:{r:Referral;brief?:boolean}){
  const facts=([['Reason',r.reason],['Treatment given',r.treatment],['Can be moved because',r.gate&&t(gates[r.gate])],['Condition on leaving',r.condition],['Tests',r.tests],
    ['Family told and agrees',r.familyAgrees===undefined?undefined:r.familyAgrees?t('Yes'):t('No')],['Escort',r.escort&&t(escorts[r.escort])],['Outcome note',r.outcome]] as const).filter(([,v])=>v)
  return <div className="stack tight">
    <div className="row between"><small><bdi>{r.code}</bdi> · {hm(r.at)}</small><span className={'badge '+({open:'warn',accepted:'safe',departed:'moving',arrived:'safe',escalated:'help',cancelled:''})[r.status]}>{words(r.status)}</span></div>
    {!brief&&<div className="asked-for"><Needs list={r.needs}/><PatientLine r={r}/></div>}
    {r.note&&<p className="quote" dir="auto">{r.note}</p>}
    {r.confirmedBy&&<div className="row"><Check/>{t('Yes from {x}',{x:r.confirmedBy})}{r.etaMin!=null&&<b> · {t('about {n} min',{n:r.etaMin})}</b>}</div>}
    {r.direction==='out'&&<div className="replies">{r.targets?.length?r.targets.map(x=>{const [Icon,tone]=replyLook[x.reply]??replyLook.pending;return <div key={x.hospitalId} className={'reply '+tone}>
      <i><Icon/></i><span className="grow"><b dir="auto">{demoName(x.name)}</b><small dir="auto">{words(x.reply)}{x.reason&&' · '+t(x.reason)}</small>{x.advice&&<span className="advice"><Needs list={x.advice.needs}/>{x.advice.text&&<span dir="auto">{x.advice.text}</span>}</span>}</span></div>}):<p>{t('No replies yet.')}</p>}</div>}
    {facts.length>0&&<details className="facts-list"><summary>{t('More details')}</summary><dl>{facts.map(([k,v])=><div key={k}><dt>{t(k)}</dt><dd dir="auto">{v}</dd></div>)}</dl></details>}
  </div>
}

export function Departure({r,e,origin}:{r?:Referral;e?:Emergency;origin:Point}){
  const {s,send,busy}=useDesk()
  const [choice,set]=useState('')
  const accepted=r?.targets?.find(x=>x.reply==='accepted')?.hospitalId??e?.hospital?.id??r?.goingTo
  const options=leaveOrder(s.hospitals.filter(h=>h.safetyNet&&h.id!==s.me.hospitalId||h.id===accepted),origin,r?.needs??e?.needs)
  const dest=options.find(h=>h.id===choice)??options.find(h=>h.id===accepted)??options[0]
  const path=e?'/emergencies/'+e.id+'/leave':'/referrals/'+r?.id+'/depart'
  if(r&&finished(r))return null
  if(e?.status==='to_hospital'||r?.status==='departed'){
    const h=s.hospitals.find(h=>h.id===e?.hospital?.id||h.id===r?.goingTo||h.name===r?.goingTo)
    return h?<MapsLink primary={!!e} point={h}/>:<p>{t('On the way to hospital')}</p>
  }
  const yes=dest&&dest.id===accepted
  const said=(h:Hospital)=>demoName(h.name)+' · '+(h.id===accepted?t('Said yes'):t('Always open for emergencies'))+' · '+t('{n} km',{n:km(origin,h).toFixed(1)})
  return <div className="leave">
    {options.length>1?<label><span>{t('Go to')}</span><select value={dest?.id??''} onChange={ev=>set(ev.target.value)}>{options.map(h=><option key={h.id} value={h.id}>{said(h)}</option>)}</select></label>:<b dir="auto">{dest?said(dest):t('Nearest open hospital')}</b>}
    <button className={yes||!e?'primary':''} disabled={busy} onClick={()=>send(path,{hospitalId:dest?.id})}>{t('Leave now')}<ArrowRight className="flip"/></button>
    {!yes&&<small>{t('You can leave without an answer.')}</small>}
    {dest&&<small>{t('Straight line, not the road')}</small>}
  </div>
}
