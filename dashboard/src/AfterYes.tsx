// What the receiving hospital does after saying yes, and the one-page record.
import {t,tServer} from './strings'
import {useState} from 'react'
import {BedDouble,Check,Droplet,Phone,Scissors} from 'lucide-react'
import {createPortal} from 'react-dom'
import type {Referral,Slip} from '../../shared/types'
import {useDesk} from './ui'
import {prepSteps,gates,escorts} from './rules'
import {clock,demoName,urgency,words} from './model'

const looks:Record<string,typeof Check>={resus_bay:BedDouble,blood:Droplet,theatre:Scissors,specialist:Phone}
export function Prep({r}:{r:Referral}){
  const {send,busy}=useDesk()
  const done=r.prep??[]
  const ready=Object.keys(prepSteps).filter(k=>done.includes(k)).length
  return <div className="prep" role="group" aria-label={t('Get ready')}><b className="ask-line">{t('Get ready')} <bdi>{ready} / {Object.keys(prepSteps).length}</bdi></b>
    <div>{Object.entries(prepSteps).map(([k,v])=>{const on=done.includes(k),Icon=looks[k]??Check;return <button key={k} aria-pressed={on} disabled={busy} onClick={()=>send('/referrals/'+r.id+'/prep',{done:on?done.filter(x=>x!==k):[...done,k]})}>{on?<Check/>:<Icon/>}<span>{t(v)}</span></button>})}</div>
  </div>
}

export function Outcome({r}:{r:Referral}){
  const {send,busy}=useDesk()
  const [text,set]=useState('')
  if(r.outcome)return <div className="box">{t('Outcome note sent ·')}{' '}{r.outcome}</div>
  return <form className="stack tight" onSubmit={async e=>{e.preventDefault();if(await send('/referrals/'+r.id+'/outcome',{text:text.trim()}))set('')}}>
    <label>{t('Outcome note for the sender')}<textarea required maxLength={500} rows={2} value={text} onChange={e=>set(e.target.value)}/></label>
    <button disabled={busy||!text.trim()}>{t('Send outcome note')}</button>
  </form>
}

// Small paper for the hospital's own ticket. No name on it.
export function SlipSheet({v}:{v:Slip}){
  const rows:[string,string][]=[['Code',v.code],['Age',words(v.age)],['Allergies',v.allergies.length?v.allergies.join(', '):v.allergiesNoneKnown?t('None known (person said)'):t('NOT FILLED')],['Blood group',v.blood&&v.blood!=='unknown'?v.blood:t('Not known')],['Treatment on the way',v.treatment||t('Not recorded')],['Time',new Date(v.at).toLocaleDateString('en-GB',{timeZone:'Asia/Karachi'})+' '+clock(v.at)+' PKT']]
  return createPortal(<div id="print-sheet"><h1>{t('Zimma arrival slip')}</h1><table><tbody>{rows.map(([k,x])=><tr key={k}><th>{t(k)}</th><td dir="auto">{x}</td></tr>)}</tbody></table><p>{tServer(v.text)}</p><p>{t('Demo data. Not real availability.')}</p></div>,document.body)
}

export function PrintSheet({r}:{r:Referral}){
  const {s}=useDesk()
  const mine=demoName(s.me.label)
  const taker=r.targets?.find(t=>t.reply==='accepted')?.name??(r.direction==='in'?s.me.label:r.goingTo)
  const at=(v?:string)=>v?new Date(v).toLocaleDateString('en-GB',{timeZone:'Asia/Karachi'})+' '+clock(v)+' PKT':t('Not recorded')
  const rows:[string,string|undefined][]=[
    ['Referral',r.code],['From',r.direction==='out'?mine:r.fromKind==='hospital'?demoName(r.from):r.from],['To',taker?demoName(taker):undefined],
    ['Needs',r.needs.map(words).join(', ')],['Urgency',t(urgency[r.urgency])],['Patient',words(r.age)+(r.blood&&r.blood!=='unknown'?', '+r.blood:'')],
    ['Why moved',r.gate&&t(gates[r.gate])],['Reason',r.reason],['Condition on leaving',r.condition],['Tests and results',r.tests],['Treatment given',r.treatment],['Note',r.note],
    ['Family told and agrees',r.familyAgrees===undefined?undefined:r.familyAgrees?t('Yes'):t('No')],['Escort',r.escort&&t(escorts[r.escort])],
    ['Sent',at(r.at)],['Accepted',at(r.answeredAt)],['Accepted by',r.confirmedBy],['Arrived',at(r.arrivedAt)],['Outcome',r.outcome]]
  return createPortal(<div id="print-sheet">
    <h1>{t('Zimma referral record')}</h1>
    <p>{t('Demo data. Not real availability. Emergency care comes before payment.')}</p>
    <table><tbody>{rows.map(([k,v])=><tr key={k}><th>{t(k)}</th><td dir="auto">{v||t('Not recorded')}</td></tr>)}</tbody></table>
    <p className="sign">{t('Sending doctor')}: ____________________</p><p className="sign">{t('Receiving doctor')}: __________________</p>
  </div>,document.body)
}
