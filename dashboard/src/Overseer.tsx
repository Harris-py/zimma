import {useState,type ReactNode} from 'react'
import {Lock} from 'lucide-react'
import {demoName,duration,words} from './model'
import {useDesk,Empty,NeedIcon} from './ui'
import {Step} from './Capacity'
import RealNumbers from './RealNumbers'
import {t} from './strings'
import './hospital.css'

const few=()=>t('Too few to show')
// A number that is hidden is a sentence, so it must not shout.
const Big=({value,name}:{value?:ReactNode;name:string})=><div><strong className={value==null?'hidden-number':''}>{value??few()}</strong><span>{name}</span></div>
export default function Overseer(){
  const {s,soft,has}=useDesk()
  const [span,set]=useState<'day'|'week'>('day')
  const o=s.oversight
  if(!o)return <Empty>{t('No totals yet')}</Empty>
  const d=o[span],most=Math.max(1,...d.byHospital.map(h=>h.asked)),slow=Math.max(1,...d.byService.map(x=>x.medianYesSec??0))
  const parts=[['yes','Yes'],['advised','Advice'],['no','No'],['noAnswer','No answer'],['rest','Not needed or still waiting']] as const
  // Asked, but another hospital said yes first, or it is still waiting. Without this the bars do not add up.
  const rows=d.byHospital.map(h=>({...h,rest:Math.max(0,h.asked-h.yes-h.no-h.advised-h.noAnswer)}))
  return <main className="page oversight">
    <div className="oversight-head"><div><h1>{t('How the network answered')}</h1><p>{t('A record for review. It is not a penalty.')}</p></div><div className="tabs" role="group" aria-label={t('Time')}>{(['day','week'] as const).map(k=><button key={k} aria-pressed={span===k} onClick={()=>set(k)}>{k==='day'?t('24 hours'):t('7 days')}</button>)}</div></div>
    <div className="facts-row"><Big value={d.nearestFirstPct==null?undefined:d.nearestFirstPct+'%'} name={t('Nearest able hospital was asked first')}/><Big value={d.medianYesSec==null?undefined:duration(d.medianYesSec)} name={t('Usual time to a yes')}/><Big value={d.requests??undefined} name={t('Requests')}/><Big value={d.unanswered??undefined} name={t('Ended without a yes')}/></div>
    <section className="answers"><header><h2>{t('How hospitals answered')}</h2><ul className="keys">{parts.map(([k,name])=><li key={k}><i className={'part '+k}/>{t(name)}</li>)}</ul></header>
      {rows.length?<div className="answer-rows">{rows.map(h=><div key={h.id}><div className="who-asked"><b dir="auto">{demoName(h.name)}</b>{h.reasons.length>0&&<small dir="auto">{t('Reasons for no')}: {h.reasons.map(r=>t(r.reason)+' '+r.count).join(', ')}</small>}</div>
        <div className="stack-bar" role="img" aria-label={parts.map(([k,n])=>t(n)+' '+h[k]).join(', ')}><div style={{width:Math.max(12,h.asked/most*100)+'%'}}>{parts.map(([k,n])=>h[k]>0&&<i key={k} className={'part '+k} style={{flexGrow:h[k]}} title={t(n)+' '+h[k]}>{h[k]}</i>)}</div></div>
        <span className="asked"><b>{t('{n} asked',{n:h.asked})}</b><small>{h.medianYesSec==null?few():t('Yes in {x}',{x:duration(h.medianYesSec)})}</small></span></div>)}</div>:<Empty>{few()}</Empty>}</section>
    <div className="oversight-pair"><section><h2>{t('Time to a yes, by service')}</h2>{d.byService.length?<div className="service-rows">{d.byService.map(x=><div key={x.need}><NeedIcon need={x.need}/><b>{words(x.need)}</b><div className="track">{x.medianYesSec!=null&&<i style={{width:x.medianYesSec/slow*100+'%'}}/>}</div><span>{x.medianYesSec==null?few():duration(x.medianYesSec)}</span></div>)}</div>:<Empty>{few()}</Empty>}</section>
      {has('reserve-limit')&&<section className="limit"><h2>{t('Most a hospital may keep private')}</h2><p><Lock/>{t('Percent of all its places')}</p><div className="limit-set" dir="ltr"><Step label={t('Most a hospital may keep private')} value={o.reserveLimit} max={100} save={v=>void soft('/oversight/reserve-limit',{percent:v},'PUT')}/></div></section>}</div>
    <p className="fine">{t('Totals only. No patient, bed or private rule is shown here. Groups under 5 are hidden.')} {d.simulated!=null&&t('{n} of these are simulated.',{n:d.simulated})}</p>
    <RealNumbers/>
  </main>
}
