import {useState} from 'react'
import {Check,ChevronDown,TriangleAlert,X} from 'lucide-react'
import type {Need} from '../../shared/types'
import {needs,since,words} from './model'
import {useDesk,Choice,NeedIcon} from './ui'
import {old,type Own,type Take} from './next'
import {t} from './strings'

export const takes=[{v:'yes',text:'Can take',icon:<Check/>,tone:'safe'},{v:'call_first',text:'Crowded',icon:<TriangleAlert/>,tone:'warn'},{v:'not_now',text:'Cannot take',icon:<X/>,tone:'help'}] as const
// The normal state is quiet: one line and grey pictures. Only a service with a problem gets a colour and a word.
export function ServiceState({own}:{own:Own}){
  const {soft,has,busy,now}=useDesk()
  const [open,pick]=useState<Need>()
  const [all,show]=useState(false)
  if(!own.rules||!has('rules'))return null
  const rows=needs.filter(n=>own.services.includes(n)).map(n=>{
    const r=own.rules!.find(r=>r.need===n),ended=!!r?.until&&Date.parse(r.until)<now
    return {n,r,take:r&&!ended?r.take:undefined,stale:!!r&&(r.old||old(r.updatedAt,now))}
  })
  const limited=rows.filter(x=>x.take==='call_first'||x.take==='not_now').length,stale=rows.some(x=>x.stale)
  const set=(need:Need,take:Take)=>{const r=own.rules!.find(r=>r.need===need);void soft('/hospital/rules',{need,take,keep:r?.keep??0},'PUT').then(()=>pick(undefined))}
  const now1=rows.find(x=>x.n===open)
  return <section className={'takes'+(all?' all':'')} aria-label={t('What we can take')}>
    <header><i className={'lamp '+(limited?'warn':'safe')}/><b>{limited?t('{n} crowded or cannot take',{n:limited}):t('We can take everyone')}</b>{stale&&<span className="badge warn">{t('Old. Check it.')}</span>}
      <button className="quiet more" aria-expanded={all} onClick={()=>show(!all)}>{t('Change')}<ChevronDown/></button></header>
    <div className="take-row">{rows.map(({n,take})=>{const look=takes.find(x=>x.v===take),bad=look&&look.v!=='yes'
      return <button key={n} className={'take '+(bad?look.tone:'fine')} aria-expanded={open===n} onClick={()=>pick(open===n?undefined:n)}><NeedIcon need={n}/><b>{words(n)}</b><span className={bad?'':'sr'}>{bad&&look.icon}{look?t(look.text):t('Not set yet')}</span></button>})}</div>
    {now1&&<div className="take-set"><b><NeedIcon need={now1.n}/>{words(now1.n)}</b>
      <Choice label={words(now1.n)} disabled={busy} value={now1.take} options={takes.map(o=>({...o,text:t(o.text)}))} change={v=>set(now1.n,v)}/>
      <small>{now1.r?<><span dir="auto">{now1.r.by}</span> · {since(now1.r.updatedAt,now)}</>:t('Not set yet')}</small></div>}
  </section>
}
