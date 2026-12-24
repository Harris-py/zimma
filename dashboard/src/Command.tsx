// The DMS on shift: who is on call, and the major incident switch.
import {useState,type FormEvent} from 'react'
import {CalendarClock,TriangleAlert,Siren,ShieldAlert,Check,Plus,ArrowRightLeft,Sun,Sunset,Moon} from 'lucide-react'
import type {Casualty,OnCall,Shift,Spot} from '../../shared/types'
import {hm,since} from './model'
import {useDesk,Choice} from './ui'
import {spots,spotNames,type Own} from './next'
import {t} from './strings'

const shifts=[{v:'morning',text:'Morning',icon:<Sun/>},{v:'evening',text:'Evening',icon:<Sunset/>},{v:'night',text:'Night',icon:<Moon/>}] as const
const nextShift:Record<Shift['shift'],Shift['shift']>={morning:'evening',evening:'night',night:'morning'}
export function OnCallStrip({oncall}:{oncall:OnCall}){
  const {soft,has,busy,now}=useDesk()
  const [open,set]=useState(false)
  const [shift,choose]=useState<Shift['shift']>(nextShift[oncall.shift]??'morning')
  const look=shifts.find(x=>x.v===oncall.shift)??shifts[0]
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const f=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v])=>[k,String(v).trim()]))
    if(await soft('/hospital/on-call',{shift,dms:f.dms,cmo:f.cmo.split(',').map(v=>v.trim()).filter(Boolean),unitMedical:f.unitMedical,unitSurgical:f.unitSurgical,handOver:true},'PUT'))set(false)
  }
  return <section className="card oncall"><div className="row wrap"><span className="chip on">{look.icon}{t(look.text)}</span><b><CalendarClock size={16}/> {t('On call today')}</b>
    {([['DMS on shift',oncall.dms],['At the door',oncall.cmo.join(', ')],['Medical unit',oncall.unitMedical],['Surgical unit',oncall.unitSurgical]] as const).map(([k,v])=><span key={k} className="who"><small>{t(k)}</small><b dir="auto">{v||'·'}</b></span>)}
    <span className="grow"/>{has('on-call')&&<button aria-expanded={open} onClick={()=>set(!open)}><ArrowRightLeft/>{t('Hand over')}</button>}</div>
    <small>{t('Since')} {since(oncall.since,now)}{oncall.previous&&<> · {t('Before this')}: <span dir="auto">{oncall.previous.dms}</span></>} · {t('Never leaves this hospital.')}</small>
    {open&&<form className="stack tight" onSubmit={submit}><Choice label={t('Shift')} value={shift} options={shifts.map(x=>({...x,text:t(x.text)}))} change={choose}/>
      <div className="pair"><label>{t('DMS on shift')}<input name="dms" required maxLength={120}/></label><label>{t('At the door (names, with commas)')}<input name="cmo" required maxLength={240}/></label>
        <label>{t('Medical unit')}<input name="unitMedical" required defaultValue={oncall.unitMedical} maxLength={120}/></label><label>{t('Surgical unit')}<input name="unitSurgical" required defaultValue={oncall.unitSurgical} maxLength={120}/></label></div>
      <button className="primary" disabled={busy}><Check/>{t('Hand over the shift')}</button></form>}
  </section>
}

const levels:{v:Casualty['severity'];text:string;tone:string}[]=[{v:'red',text:'Now',tone:'help'},{v:'yellow',text:'Soon',tone:'warn'},{v:'green',text:'Can wait',tone:'safe'},{v:'dead',text:'Died',tone:'none'}]
export function DisasterPanel({own}:{own:Own}){
  const {soft,has,busy,now}=useDesk()
  const [sure,ask]=useState(false)
  const [area,place]=useState<Spot>('resus')
  const d=own.disaster
  if(!has('disaster'))return null
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    if(await soft('/hospital/disaster',{on:!d,confirmedBy:String(f.get('name')).trim(),reason:String(f.get('reason')??d?.reason??'').trim()}))ask(false)
  }
  const list=d?.casualties??[]
  return <section className={'card stack disaster'+(d?' on':'')}><div className="row between wrap"><h2><Siren/>{t('Major incident')}</h2>{d&&<small>{since(d.since,now)} · <span dir="auto">{d.confirmedBy}</span></small>}</div>
    {d?<><div className="levels">{levels.map(l=><div key={l.v} className={l.tone}><strong>{list.filter(c=>c.severity===l.v).length}</strong><small>{t(l.text)}</small>{has('casualties')&&<button disabled={busy} aria-label={t('Add one')+': '+t(l.text)} onClick={()=>soft('/hospital/casualties',{severity:l.v,area,police:false})}><Plus/></button>}</div>)}</div>
        <div className="needs"><span className="chip"><ShieldAlert/>{t('Police cases')} {list.filter(c=>c.police).length}</span><span className="chip"><Check/>{t('Handed over')} {list.filter(c=>c.handedOver).length}</span></div>
        {has('casualties')&&<label>{t('Add to this area')}<select value={area} onChange={e=>place(e.target.value as Spot)}>{spots.map(v=><option key={v} value={v}>{t(spotNames[v])} · {list.filter(c=>c.area===v).length}</option>)}</select></label>}
        {list.length>0&&<div className="divide">{list.slice(0,12).map(c=>{const l=levels.find(l=>l.v===c.severity)!;return <div key={c.id} className="row between wrap"><span className={'badge '+l.tone}>{t(l.text)}</span><span className="grow">{t(spotNames[c.area])} · {hm(c.at)}</span>
          <button aria-pressed={c.police} disabled={busy} onClick={()=>soft('/hospital/casualties/'+c.id,{police:!c.police},'PUT')}><ShieldAlert/>{t('Police')}</button><button aria-pressed={c.handedOver} disabled={busy} onClick={()=>soft('/hospital/casualties/'+c.id,{handedOver:!c.handedOver},'PUT')}><Check/>{t('Handed over')}</button></div>})}</div>}
        <small>{t('Numbers only. No names are kept or shown.')}</small></>
      :<p>{t('Everybody sees "Major incident at this hospital", so patients go elsewhere. Crews can still ask.')}</p>}
    {sure?<form className="box stack tight" onSubmit={submit}>{!d&&<label>{t('What happened?')}<input name="reason" required maxLength={200}/></label>}
        <label>{d?t('Name of the person who started it'):t('Your name')}<input name="name" required maxLength={120}/></label>
        <div className="pair"><button type="button" onClick={()=>ask(false)}>{t('Cancel')}</button><button className={d?'primary':'danger'} disabled={busy}>{d?t('End the major incident'):t('Yes, start it')}</button></div></form>
      :<button className={d?'':'danger'} onClick={()=>ask(true)}><TriangleAlert/>{d?t('End it'):t('Start a major incident')}</button>}
  </section>
}
