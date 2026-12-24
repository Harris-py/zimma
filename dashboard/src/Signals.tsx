import {lazy,Suspense,useMemo,useRef,useState} from 'react'
import {Ambulance,TriangleAlert,Undo2} from 'lucide-react'
import type {Junction,SignalRun,Unit} from '../../shared/types'
import {useDesk,Empty,Signal} from './ui'
import {sameJunction} from './next'
import {t,lang} from './strings'
import './hospital.css'

const Lahore=lazy(()=>import('./Lahore'))
const left=(sec:number)=>sec<60?t('{n}s',{n:Math.max(0,Math.round(sec))}):Math.floor(sec/60)+':'+String(Math.round(sec%60)).padStart(2,'0')
function Run({r,chosen}:{r:SignalRun;chosen:string}){
  const {send,busy}=useDesk()
  const ahead=r.junctions.filter(j=>j.state!=='passed').sort((a,b)=>a.etaSec-b.etaSec),passed=r.junctions.filter(j=>j.state==='passed')
  const [first,...rest]=ahead
  const set=(j:Junction,state:'clearing'|'normal')=>send('/signals/'+encodeURIComponent(j.id),{emergencyId:r.emergencyId,state})
  const button=(j:Junction,big=false)=>j.state==='clearing'?<button className={"on"+(big?" big":"")} disabled={busy} onClick={()=>set(j,'normal')}><Undo2/>{t('Back to normal')}</button>:<button className={big?'primary big':''} disabled={busy} onClick={()=>set(j,'clearing')}><Signal state="clearing"/>{t('Clear')}</button>
  return <article className="run" id={'card-'+r.emergencyId}>
    <div className="row between"><b className="row" dir="auto"><Ambulance/>{r.unit.label}</b><small>{t(r.leg==='to_hospital'?'To hospital':'To the patient')} · {t('{n} min',{n:Math.round(r.route.min)})}</small></div>
    {first?<div className={'first '+first.state+(chosen===first.id?' chosen':'')}><Signal state={first.state}/><div className="grow"><b dir="auto">{first.name??t('Signal without a name')}</b><small>{first.state==='clearing'?t('Being cleared'):t('Normal')}</small></div><strong>{left(first.etaSec)}</strong>{button(first,true)}</div>:<p>{t('No more signals on this road')}</p>}
    {rest.slice(0,2).map(j=><div key={j.id} className={'later '+j.state+(chosen===j.id?' chosen':'')}><Signal state={j.state}/><span className="grow" dir="auto">{j.name??t('Signal without a name')}</span><b>{left(j.etaSec)}</b>{button(j)}</div>)}
    {(rest.length>2||passed.length>0)&&<small>{rest.length>2&&t('{n} more ahead',{n:rest.length-2})}{rest.length>2&&passed.length>0&&' · '}{passed.length>0&&t('{n} passed',{n:passed.length})}</small>}
  </article>
}
export default function Signals(){
  const {s}=useDesk()
  const [chosen,pick]=useState('')
  const runs=s.signalRuns??[]
  const view=useMemo(()=>({
    units:runs.map((r):Unit=>({...r.unit,kind:'ambulance',onDuty:true,busy:true,sim:true,seenAt:s.now})),
    lines:runs.map(r=>r.route.line),junctions:[...new Map(runs.flatMap(r=>r.junctions).map(j=>[j.id,j])).values()],none:[]
  }),[s.signalRuns])
  const both=sameJunction(runs)
  // A card keeps its place while its unit is on the road, so a tap can never land on another unit.
  const order=useRef<string[]>([]),soonest=(r:SignalRun)=>r.junctions.find(j=>j.state!=='passed')?.etaSec??1e9
  const live=new Set(runs.map(r=>r.emergencyId))
  order.current=[...order.current.filter(id=>live.has(id)),...runs.filter(r=>!order.current.includes(r.emergencyId)).sort((a,b)=>soonest(a)-soonest(b)).map(r=>r.emergencyId)]
  const steady=order.current.map(id=>runs.find(r=>r.emergencyId===id)!)
  return <main className="signal-desk">
    <div className="signal-map"><Suspense fallback={<div className="empty">{t('Loading Lahore map…')}</div>}><Lahore lang={lang()} legend={false} emergencies={view.none} units={view.units} hospitals={view.none} lines={view.lines} junctions={view.junctions} select={pick} picking={false} pick={()=>{}}/></Suspense></div>
    <aside className="stack">
      <div className="simulation" role="note"><TriangleAlert/><div><b>{t('Simulation. No real signal is changed.')}</b><small>{t('"Clear" does not mean the road is safe. The driver must still look.')}</small></div></div>
      {both.map(({id,runs:pair})=>{const j=pair[0].junctions.find(j=>j.id===id);return <div key={id} className="notice warn"><TriangleAlert/><span><b dir="auto">{j?.name??t('Signal without a name')}</b> {t('Two units are coming here. You choose.')}<span className="row wrap">{pair.map(r=><span className="chip" key={r.unit.id} dir="auto">{r.unit.label} · {left(r.junctions.find(j=>j.id===id)!.etaSec)}</span>)}</span></span></div>})}
      {runs.length?steady.map(r=><Run key={r.emergencyId} r={r} chosen={chosen}/>):<div className="card"><Empty>{t('No ambulance is on the road now')}</Empty></div>}
      <small>{t('Times are a guess without live traffic.')}</small>
    </aside>
  </main>
}
