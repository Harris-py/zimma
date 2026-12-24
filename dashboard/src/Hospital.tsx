import {useEffect,useState,type ReactNode} from 'react'
import {Ambulance,Send,LayoutGrid,TriangleAlert,ArrowLeftRight,BellRing,BedDouble,Droplet,Wrench,Users,Eye,Siren,ChevronRight,ArrowLeft,Activity,Check} from 'lucide-react'
import type {Referral,Slip} from '../../shared/types'
import {beds,finished,incoming,demoName,center} from './model'
import {useDesk,Empty} from './ui'
import {ServiceState} from './ServiceState'
import {Request,Coming,Nearby,Tiles,Waiting,useEta,usePicked} from './Arriving'
import {Beds,Kits,FlowToday,Stock,Rules,Roster,kitLook} from './Capacity'
import {OnCallStrip,DisasterPanel} from './Command'
import {bedParts,old,type Own} from './next'
import {BloodAsk,waits} from './BloodAsk'
import {PrintSheet,SlipSheet} from './AfterYes'
import {Ask} from './Referral'
import {useOpened} from './Record'
import {t} from './strings'
import './hospital.css'

type View='arriving'|'capacity'
type Part='beds'|'flow'|'blood'|'kit'|'people'|'rules'|'sent'|'incident'
const parts:Record<Part,[string,typeof BedDouble]>={beds:['Beds',BedDouble],flow:['Patients today',Activity],blood:['Blood',Droplet],kit:['Machines',Wrench],people:['On call today',Users],rules:['What others see',Eye],sent:['Sent to other hospitals',ArrowLeftRight],incident:['Major incident',Siren]}
// One short line for each part, and a colour only when a person should look.
function lines(own:Own,out:number,asked:number,now:number):Record<Part,[string,''|'warn'|'help']>{
  const stale=(x:{old?:boolean;updatedAt:string})=>!!x.old||old(x.updatedAt,now),check=t('Old. Check it.')
  const down=own.kit?.filter(k=>k.state==='down')??[],low=own.blood.filter(b=>b.bags<3)
  const limited=own.rules?.filter(r=>own.services.includes(r.need)&&r.take!=='yes'&&!(r.until&&Date.parse(r.until)<now)).length??0
  const free=own.beds.map(b=>{const p=bedParts(b);return {b,n:p.free+p.reserve}}),full=free.filter(x=>x.n===0)
  return {
    beds:free.some(x=>stale(x.b))?[check,'warn']:full.length?[t('Full')+': '+full.map(x=>t(beds[x.b.bed])).join(', '),'help']:[t('Free')+': '+free.map(x=>t(beds[x.b.bed])+' '+x.n).join(' · '),''],
    flow:own.flow?stale(own.flow)?[check,'warn']:[t('In emergency now')+': '+own.flow.inEr,'']:['',''],
    blood:asked?[t('{n} waiting for your answer',{n:asked}),'help']:low.length?[t('Low')+': \u2066'+low.map(b=>b.group).join(', ')+'\u2069','warn']:[t('All groups have 3 bags or more'),''],
    kit:down.length?[t('Not working')+': '+down.map(k=>t(kitLook[k.item]?.[0]??k.item)).join(', '),'warn']:[t('All working'),''],
    people:[own.onCall?t({morning:'Morning',evening:'Evening',night:'Night'}[own.onCall.shift])+' · '+own.onCall.dms:own.dutyDoctor,''],
    rules:own.rules?.some(stale)?[check,'warn']:limited?[t('{n} crowded or cannot take',{n:limited}),'warn']:[t('We can take everyone'),''],
    sent:[out?t('{n} on the way',{n:out}):t('Nobody now'),''],
    incident:own.disaster?[own.disaster.reason,'help']:[t('Off'),'']
  }
}

function Capacity({own,out,history,origin,cards,part,open}:{own:Own;out:Referral[];history:Referral[];origin:Parameters<typeof Ask>[0]['origin'];cards:(r:Referral[],past?:boolean)=>ReactNode;part?:Part;open:(p?:Part)=>void}){
  const {s,has,now}=useDesk()
  const [form,toggle]=useState(false)
  const [sent,clear]=useState(0)
  const asked=s.bloodRequests?.filter(b=>waits(b)).length??0
  const say=lines(own,out.length,asked,now)
  const shown=(Object.keys(parts) as Part[]).filter(k=>k==='flow'?own.flow:k==='kit'?own.kit:k==='rules'?own.rules&&has('rules'):k==='incident'?(own.rules||own.onCall)&&has('disaster'):true)
  const look=[...shown.filter(k=>say[k][1]==='help'),...shown.filter(k=>say[k][1]==='warn')],fine=shown.filter(k=>!say[k][1])
  // The first thing that needs a look is open. It stays open until a person picks another.
  const [first]=useState<Part>(()=>look[0]??'beds')
  const at=part&&shown.includes(part)?part:first
  const row=(k:Part)=>{const [name,Icon]=parts[k],[text,tone]=say[k];return <button key={k} className={tone} aria-current={at===k?'true':undefined} onClick={()=>{open(k);scrollTo({top:0})}}><i className="disc"><Icon/></i><span className="grow"><b>{t(name)}</b><small dir="auto">{text}</small></span><ChevronRight className="flip"/></button>}
  return <div className={'capacity'+(part?' inside':'')}>
    <nav aria-label={t('Capacity')}>
      {look.length>0?<><h3>{t('Look at this first')}</h3>{look.map(row)}</>:<p className="calm"><Check/>{t('Nothing needs a look')}</p>}
      {fine.length>0&&<>{look.length>0&&<h3>{t('Fine')}</h3>}{fine.map(row)}</>}
    </nav>
    <div className="capacity-part" key={at}>
      <button className="quiet back" onClick={()=>open(undefined)}><ArrowLeft className="flip"/>{t('Capacity')}</button>
      {at==='beds'&&<Beds own={own}/>}
      {at==='flow'&&own.flow&&<FlowToday flow={own.flow}/>}
      {at==='blood'&&<>{asked>0&&<BloodAsk own={own}/>}<Stock own={own}/>{asked===0&&s.bloodRequests&&<BloodAsk own={own}/>}</>}
      {at==='kit'&&own.kit&&<Kits kit={own.kit}/>}
      {at==='people'&&<>{own.onCall&&<OnCallStrip oncall={own.onCall}/>}<Roster own={own}/></>}
      {at==='rules'&&<Rules own={own}/>}
      {at==='incident'&&<DisasterPanel own={own}/>}
      {at==='sent'&&<section className="part-body"><div className="panel-head"><h2>{t('Sent to other hospitals')}</h2><button className={form?'':'primary'} aria-expanded={form} onClick={()=>toggle(!form)}>{!form&&<Send/>}{form?t('Close form'):t('Refer a patient')}</button></div>
        {/* Hidden, not removed, so typed text survives closing the form. */}
        <div hidden={!form} className="refer"><Ask key={sent} origin={origin} complete={()=>{toggle(false);clear(sent+1)}}/></div>
        {out.length?cards(out):!form&&<Empty>{t('No patients sent to other hospitals')}</Empty>}
        <details><summary>{t('Past')} · {history.length}</summary>{history.length?cards(history,true):<Empty>{t('No past referrals')}</Empty>}</details></section>}
    </div>
  </div>
}

export default function Hospital(){
  const {s,send}=useDesk()
  const [view,show]=useState<View>(()=>sessionStorage.getItem('zimma.view')==='capacity'?'capacity':'arriving')
  const [part,open]=useState<Part>()
  const [wanted,want]=useState('')
  const [printing,print]=useState('')
  const [slip,ready]=useState<Slip>()
  const go=(v:View)=>{open(undefined);sessionStorage.setItem('zimma.view',v);show(v)}
  useOpened(id=>{
    const mine=s.referrals?.find(r=>r.id===id||r.emergencyId===id),out=mine?.direction==='out'
    go(id==='blood'||out?'capacity':'arriving')
    if(id==='blood'||out)open(out?'sent':'blood')
    else want(mine?.id??id)
  })
  const sheet=s.referrals?.find(r=>r.id===printing)
  useEffect(()=>{
    if(!printing&&!slip)return
    const done=()=>{print('');ready(undefined)}
    window.addEventListener('afterprint',done)
    window.print()
    return ()=>window.removeEventListener('afterprint',done)
  },[printing,slip])
  const makeSlip=async(id:string)=>{const v=await send('/referrals/'+id+'/slip',undefined,'GET') as Slip|undefined;if(v)ready(v)}
  const origin=s.hospitals.find(h=>h.id===s.me.hospitalId)??center
  const list=s.referrals??[]
  const inbox=list.filter(incoming).sort((a,b)=>a.urgency-b.urgency||a.at.localeCompare(b.at))
  const coming=list.filter(r=>r.direction==='in'&&!finished(r)&&(r.myReply==='accepted'||r.myReply==='warned'&&r.status==='departed')&&(!r.goingTo||[s.me.label,s.me.hospitalId].includes(r.goingTo)))
    .sort((a,b)=>Number(b.status==='departed')-Number(a.status==='departed')||(a.etaMin??99)-(b.etaMin??99))
  const out=list.filter(r=>r.direction==='out'&&!finished(r))
  const history=list.filter(r=>![...inbox,...coming,...out].includes(r))
  const cards=(records:Referral[],past=false)=><div className="request-grid">{records.map(r=><Request key={r.id} r={r} origin={origin} print={print} history={past}/>)}</div>
  const own=s.own,eta=useEta(origin)
  // A request is waiting: show only that, and the answer buttons.
  const urgent=inbox.length>0
  const [ask,pickAsk]=usePicked(inbox.map(r=>r.id),wanted),[near,pickNear]=usePicked(coming.map(r=>r.id),wanted)
  const asking=inbox.find(r=>r.id===ask),arriving=coming.find(r=>r.id===near)
  return <main className={'page hospital-page'+(urgent&&view==='arriving'?' answering':'')}>
    <div className="hospital-head">
      <div className="tabs" role="tablist" aria-label={t('Hospital screens')}>{([['arriving','Arriving',Ambulance,inbox.length+coming.length],['capacity','Capacity',LayoutGrid,0]] as const).map(([k,name,Icon,n])=><button key={k} role="tab" aria-selected={view===k} onClick={()=>go(k)}><Icon/>{t(name)}{n>0&&<span className="count">{n}</span>}</button>)}</div>
      <p>{t('Emergency care comes before payment.')}</p>
    </div>
    {own?.disaster&&<div className="incident" role="status"><TriangleAlert/><span><b>{t('Major incident is on')}</b><small dir="auto">{own.disaster.reason}</small></span><button onClick={()=>{go('capacity');open('incident')}}>{t('Open')}</button></div>}
    {view==='arriving'?<>
      {asking?<section className="now-board"><h1>{t('Can you take this patient?')}{inbox.length>1&&<span className="count">{inbox.length}</span>}</h1>
          <Tiles list={inbox} at={ask} pick={pickAsk} eta={eta}/><Waiting key={asking.id} r={asking} origin={origin}/>
          {coming.length>0&&<p>{t('{n} more on the way. They show here after you answer.',{n:coming.length})}</p>}</section>
      :arriving?<section className="now-board"><h1>{t('On the way to us')}{coming.length>1&&<span className="count">{coming.length}</span>}</h1>
          <Tiles list={coming} at={near} pick={pickNear} eta={r=>r.status==='departed'?r.etaMin:undefined}/><Coming key={arriving.id} r={arriving} origin={origin} slip={makeSlip}/></section>
      :<section className="now-board nobody"><i className="disc"><Ambulance/></i><h1>{t('Nobody is on the way')}</h1><p>{t('A new request opens here by itself.')}</p></section>}
      {own&&<ServiceState own={own}/>}
      {!urgent&&s.nearby&&<Nearby list={s.nearby}/>}
    </>:own?<Capacity own={own} out={out} history={history} origin={origin} cards={cards} part={part} open={open}/>:<Empty>{t('Hospital records unavailable')}</Empty>}
    {urgent&&view==='capacity'&&<button className="answer-bar" onClick={()=>go('arriving')}><BellRing/>{t('{n} waiting for your answer',{n:inbox.length})}</button>}
    {sheet&&<PrintSheet r={sheet}/>}
    {slip&&<SlipSheet v={slip}/>}
    <small className="sr">{demoName(s.me.label)}</small>
  </main>
}
