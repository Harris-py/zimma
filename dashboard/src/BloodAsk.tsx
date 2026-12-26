import {useState} from 'react'
import {Droplet,Check,X,Truck,PackageCheck,HandHeart,Phone,Hourglass,Clock} from 'lucide-react'
import type {BloodRequest,OwnBlood,Point} from '../../shared/types'
import {demoName,hm,km,blood,center,words} from './model'
import {useDesk,Choice,Empty} from './ui'
import {Bag,Step} from './Capacity'
import {useGet} from './useGet'
import type {BloodPlace,Own} from './next'
import {Urgency} from './Referral'
import {t} from './strings'
// A cancelled request keeps the old "pending" reply, so look at the request too.
export const waits=(b:BloodRequest)=>b.direction==='in'&&b.mine?.reply==='pending'&&['open','promised'].includes(b.state)&&b.left>0

const kinds=[{v:'red_cells',text:'Red cells',icon:<Droplet/>},{v:'plasma',text:'Plasma',icon:<Droplet/>},{v:'platelets',text:'Platelets',icon:<Droplet/>}] as const
const order=['open','promised','sent','received'] as const
const looks={open:Hourglass,promised:HandHeart,sent:Truck,received:PackageCheck}
function Track({b}:{b:BloodRequest}){
  if(b.state==='cancelled')return <span className="badge">{t('Cancelled')}</span>
  const at=order.indexOf(b.state)
  return <ol className="journey small">{order.map((k,i)=>{const Icon=looks[k];return <li key={k} className={i<at?'done':i===at?'now':'next'}><i><Icon/></i><b>{t({open:'Asked',promised:'Promised',sent:'Sent',received:'Received'}[k])}</b></li>})}</ol>
}
function One({b,own}:{b:BloodRequest;own:Own}){
  const {soft,busy}=useDesk()
  // Only red cells are counted here, so the count must not block plasma or platelets.
  const stock=b.component==='red_cells'?own.blood.find(x=>x.group===b.group)?.bags??0:b.left
  const [bags,set]=useState(Math.max(1,Math.min(b.left,stock)))
  const path='/blood-requests/'+b.id+'/'
  const mine=b.mine
  return <article className="blood-one"><Bag group={b.group} bags={b.bags} full={Math.max(4,b.bags)}/>
    <div className="stack tight grow"><div className="row between wrap"><b>{t('{n} bags',{n:b.bags})} · {t(kinds.find(k=>k.v===b.component)!.text)}</b><Urgency n={b.urgency}/></div>
      <small><Clock size={12}/> {t('Needed by')} {hm(b.neededBy)} · <span dir="auto">{b.direction==='in'?demoName(b.from):b.code}</span></small>
      <Track b={b}/>
      {b.state!=='cancelled'&&b.targets?.map(x=><div key={x.id} className="row between wrap"><span dir="auto">{demoName(x.name)}</span><span className={'badge '+(x.reply==='yes'?'safe':x.reply==='no'?'help':'warn')}>{x.reply==='yes'?<Check/>:x.reply==='no'?<X/>:x.reply==='phone'?<Phone/>:<Hourglass/>}{x.reply==='phone'?t('Phone them'):words(x.step??x.reply)}{x.bags!=null&&' · '+x.bags}</span>{x.step==='sent'&&<button className="primary" disabled={busy} onClick={()=>soft(path+'received',{from:x.id})}><PackageCheck/>{t('Blood has arrived')}</button>}</div>)}
      {waits(b)&&<div className="row wrap"><Step label={t('bags')} value={bags} min={1} max={Math.max(1,Math.min(b.left,stock))} save={set}/><button className="primary" disabled={busy||!stock} onClick={()=>soft(path+'answer',{yes:true,bags})}><Check/>{t('Yes, we can give {n}',{n:bags})}</button><button disabled={busy} onClick={()=>soft(path+'answer',{yes:false,reason:'Cannot give it now'})}><X/>{t('No')}</button></div>}
      {b.direction==='in'&&mine?.step==='promised'&&<button className="primary" disabled={busy} onClick={()=>soft(path+'sent')}><Truck/>{t('Blood has left')}</button>}
      {b.direction==='out'&&['open','promised'].includes(b.state)&&<button disabled={busy} onClick={()=>soft(path+'cancel')}>{t('Cancel')}</button>}
    </div></article>
}
export function BloodAsk({own}:{own:Own}){
  const {s,soft,has,busy,now,token}=useDesk()
  const {data}=useGet<{bloodBanks?:BloodPlace[]}>('/places',token,3600000)
  const [open,show]=useState(false)
  const [group,pick]=useState<OwnBlood['group']>()
  const [part,choose]=useState<BloodRequest['component']>('red_cells')
  const [bags,count]=useState(2)
  const [targets,target]=useState<string[]>([])
  const here:Point=s.hospitals.find(h=>h.id===s.me.hospitalId)??center
  const list=[...(s.bloodRequests??[])].sort((a,b)=>Number(waits(b))-Number(waits(a))||b.at.localeCompare(a.at))
  const places=[...s.hospitals.filter(h=>h.id!==s.me.hospitalId).map(h=>({id:h.id,name:demoName(h.name),d:km(here,h),status:group&&h.blood?.[group],bank:false}))]
    .sort((a,b)=>Number(b.status==='can_be_asked')-Number(a.status==='can_be_asked')||a.d-b.d).slice(0,7).concat((data?.bloodBanks??[]).slice(0,3).map(b=>({id:b.id,name:b.name,d:km(here,b),status:undefined,bank:true})))
  if(!has('blood-requests'))return null
  return <section className="part-body" id="card-blood"><div className="panel-head"><h2>{t('Blood from others')}</h2><button className={open?'':'primary'} aria-expanded={open} onClick={()=>show(!open)}>{open?t('Close form'):t('Ask for blood')}</button></div>
    {open&&<div className="box stack"><div className="groups">{blood.map(g=><button key={g} aria-pressed={group===g} onClick={()=>pick(g as OwnBlood['group'])}><bdi>{g}</bdi></button>)}</div>
      <Choice label={t('What kind?')} value={part} options={kinds.map(k=>({...k,text:t(k.text)}))} change={choose}/>
      <div className="row between"><b>{t('How many bags?')}</b><Step label={t('bags')} value={bags} min={1} max={20} save={count}/></div>
      <div className="stack tight">{places.map(p=>{const on=targets.includes(p.id);return <button key={p.id} className="hospital-card slim" aria-pressed={on} disabled={targets.length===5&&!on} onClick={()=>target(on?targets.filter(x=>x!==p.id):[...targets,p.id])}><span className="grow"><b dir="auto">{p.name}</b><small>{t('{n} km',{n:p.d.toFixed(1)})}{p.bank&&' · '+t('Blood bank')}</small></span>{group&&(p.bank?<span className="badge"><Phone/>{t('Phone them')}</span>:p.status&&<span className={'badge '+(p.status==='can_be_asked'?'safe':'warn')}>{p.status==='can_be_asked'?t('May have it'):t('Call first')}</span>)}<i className="tick">{on&&<Check/>}</i></button>})}</div>
      <button className="primary big" disabled={busy||!group||!targets.length} onClick={async()=>{if(await soft('/blood-requests',{group,component:part,bags,urgency:1,neededBy:new Date(now+3600000).toISOString(),targets})){show(false);target([])}}}>{t('Ask {n} places, needed in 1 hour',{n:targets.length})}</button></div>}
    {list.length?<div className="divide">{list.map(b=><One key={b.id} b={b} own={own}/>)}</div>:!open&&<Empty>{t('No blood requests')}</Empty>}
    <small>{t('Cross-match before use.')} {t('Do not write a patient name.')}</small>
  </section>
}
