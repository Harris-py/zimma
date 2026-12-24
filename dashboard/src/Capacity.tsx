import {useState,type ReactNode} from 'react'
import {Eye,Lock,Minus,Plus,Pencil,Droplets,Droplet,Check,X,Ban,Users,Activity,Wrench,DoorOpen,Hourglass,LogOut,BedSingle,ScanLine,Magnet,Bone,Waves,HeartPulse,FlaskConical,Flame,Baby,Cylinder,EyeOff,type LucideIcon} from 'lucide-react'
import type {Flow,Kit,KitItem,Need,OwnBeds,OwnRule,Team} from '../../shared/types'
import {beds,needs,since,words} from './model'
import {redCells,teams,type Group} from './rules'
import {useDesk,Empty,Choice,NeedIcon} from './ui'
import {arrivals,bedParts,old,othersSee,type Own,type Take} from './next'
import {takes} from './ServiceState'
import {t} from './strings'

export function Step({value,label,save,max,min=0}:{value:number;label:string;save:(n:number)=>void;min?:number;max?:number}){
  const {busy}=useDesk()
  return <div className="step">
    <button type="button" aria-label={t('One less')+': '+label} disabled={busy||value<=min} onClick={()=>save(value-1)}><Minus/></button>
    <strong>{value}</strong>
    <button type="button" aria-label={t('One more')+': '+label} disabled={busy||value>=(max??9999)} onClick={()=>save(value+1)}><Plus/></button>
  </div>
}
// The icon says who can see it: a lock for us only, an eye for others.
function Head({icon,title,note,edit,set,stale}:{icon:ReactNode;title:string;note?:string;edit?:boolean;set?:(v:boolean)=>void;stale?:boolean}){
  return <div className="panel-head"><div><h2>{title}</h2>{note&&<p>{icon}{note}</p>}</div>{stale&&<span className="badge warn">{t('Old. Check it.')}</span>}{set&&<button aria-pressed={edit} onClick={()=>set(!edit)}>{edit?<Check/>:<Pencil/>}{edit?t('Done'):t('Change')}</button>}</div>
}

const looks=[['occupied','In use'],['held','Kept for a patient on the way'],['down','Broken'],['reserve','Kept private'],['free','Free']] as const
function BedRow({b,edit}:{b:OwnBeds;edit:boolean}){
  const {send}=useDesk()
  const p=bedParts(b),free=p.free+p.reserve
  const {bed,total,occupied,reserve,down=0,held}=b
  const save=(field:string)=>(value:number)=>send('/hospital/beds',{bed,total,occupied,reserve,...(b.down==null?{}:{down}),[field]:value},'PUT')
  const says=looks.filter(([k])=>p[k]).map(([k,name])=>t(name)+' '+p[k]).join(', ')
  return <div className="bed-row">
    <div className="bed-top"><b>{t(beds[bed])}</b><span className="bed-free"><strong>{free}</strong> {t('free of {n}',{n:total})}</span></div>
    {total<=40?<div className="bed-cells" role="img" aria-label={says}>{looks.flatMap(([k])=>Array.from({length:p[k]},(_,i)=><i key={k+i} className={k} title={t(looks.find(l=>l[0]===k)![1])}>{k==='reserve'?<Lock/>:k==='down'?<X/>:k==='held'?<Hourglass/>:null}</i>))}</div>
      :<div className="bed-bar" role="img" aria-label={says}>{looks.map(([k,name])=>p[k]>0&&<i key={k} className={k} style={{flex:p[k]}} title={t(name)+' '+p[k]}/>)}</div>}
    {edit&&<div className="edit-row">{([['occupied','In use',occupied,0,total-held-down],['down','Broken',down,0,total-held-occupied],['reserve','Kept private',reserve,0,total],['total','All places',total,Math.max(occupied+held+down,reserve),undefined]] as const).filter(([k])=>k!=='down'||b.down!=null).map(([k,name,v,min,max])=><label key={k}><small>{t(name)}</small><Step label={t(beds[bed])+' '+t(name)} value={v} min={min} max={max} save={save(k)}/></label>)}</div>}
    <div className="outside"><span><Eye/>{t('Others see')}: <b>{words(b.status)}</b></span>{b.old||old(b.updatedAt,Date.now())?<span className="badge warn">{t('Old. Check it.')}</span>:<small>{since(b.updatedAt)}</small>}</div>
  </div>
}
export function Beds({own}:{own:Own}){
  const [edit,set]=useState(false)
  return <section className="part-body"><Head icon={<Lock/>} title={t('Beds')} note={t('Only your hospital can see these numbers.')} edit={edit} set={set}/>
    {own.beds.length?<div className="bed-rows">{own.beds.map(b=><BedRow key={b.bed} b={b} edit={edit}/>)}</div>:<Empty>{t('No bed data')}</Empty>}
    <ul className="keys">{looks.map(([k,name])=><li key={k}><i className={'cell '+k}>{k==='reserve'?<Lock/>:k==='down'?<X/>:k==='held'?<Hourglass/>:null}</i>{t(name)}</li>)}</ul>
  </section>
}

export function FlowToday({flow}:{flow:Flow}){
  const {s,soft,has,now}=useDesk()
  const [edit,set]=useState(false)
  const hours=arrivals(s.referrals??[],now),hour=new Date(now+5*3600000).getUTCHours()
  const top=Math.max(4,...hours),total=hours.reduce((a,b)=>a+b,0)
  const items=[['inEr','In emergency now',Activity],['waiting','Waiting',Hourglass],['waitingIcu','Waiting for an ICU bed',BedSingle],['arrivedToday','Came today',DoorOpen],['sentToday','Sent away today',LogOut]] as const
  return <section className="part-body"><Head icon={<Lock/>} title={t('Patients today')} note={t('Only your hospital can see these numbers.')} edit={edit} set={has('flow')?set:undefined} stale={flow.old||old(flow.updatedAt,now)}/>
    <div className="flow-numbers">{items.map(([k,name,Icon])=><div key={k} className={k==='waitingIcu'&&flow[k]>0?'warn':''}><Icon/><strong>{flow[k]}</strong><small>{t(name)}</small>{edit&&<Step label={t(name)} value={flow[k]} save={v=>void soft('/hospital/flow',{[k]:v},'PUT')}/>}</div>)}</div>
    <figure className="hours"><figcaption><b>{t('Arrivals by hour, through Zimma')}</b><small>{t('{n} today',{n:total})}{flow.longestWaitMin!=null&&' · '+t('Longest wait {n} min',{n:flow.longestWaitMin})}</small></figcaption>
      <svg viewBox="0 0 480 116" role="img" aria-label={t('Arrivals by hour, through Zimma')+': '+hours.map((n,i)=>n?i+':00 '+n:'').filter(Boolean).join(', ')}>
        <text x="0" y="14">{top}</text><path className="grid" d="M22 10H480M22 92H480"/>
        {hours.map((n,i)=>{const h=n/top*82,x=26+i*19;return <g key={i} className={i===hour?'now':''}><rect className="hit" x={x-2} y="4" width="19" height="90"><title>{i}:00 · {n}</title></rect>{n>0&&<path d={`M${x} 92v${-Math.max(0,h-4)}q0-4 4-4h7q4 0 4 4v${Math.max(0,h-4)}z`}/>}{n>0&&n===Math.max(...hours)&&hours.indexOf(n)===i&&<text x={x+7.5} y={88-h} textAnchor="middle">{n}</text>}</g>})}
        {[0,6,12,18].map(i=><text key={i} x={26+i*19} y="110">{String(i).padStart(2,'0')}:00</text>)}
      </svg></figure>
  </section>
}

export const kitLook:Record<KitItem,[string,LucideIcon]>={ct:['CT scan',ScanLine],mri:['MRI',Magnet],xray:['X-ray',Bone],ultrasound:['Ultrasound',Waves],cath_lab:['Heart lab',HeartPulse],lab_24h:['Lab, day and night',FlaskConical],blood_bank:['Blood bank',Droplet],burns_unit:['Burns unit',Flame],neonatal:['Newborn care',Baby],dialysis:['Dialysis',Droplets],oxygen:['Oxygen',Cylinder]}
const kitStates=[{v:'working',text:'Working',icon:<Check/>,tone:'safe'},{v:'down',text:'Not working',icon:<X/>,tone:'help'},{v:'none',text:"We don't have it",icon:<Ban/>,tone:''}] as const
export function Kits({kit}:{kit:Kit[]}){
  const {soft,has,busy,now}=useDesk()
  const [open,set]=useState<KitItem>()
  return <section className="part-body"><Head icon={<Lock/>} title={t('Machines')} note={has('kit')?t('Only we see this. Tap one to change it.'):undefined}/>
    <div className="kit">{kit.map(k=>{const [name,Icon]=kitLook[k.item]??[k.item,Wrench],st=kitStates.find(x=>x.v===k.state)!;return <button key={k.item} className={k.state} aria-expanded={open===k.item} disabled={!has('kit')} onClick={()=>set(open===k.item?undefined:k.item)}>
      <Icon/><b>{t(name)}</b><span>{st.icon}{t(st.text)}</span>{k.state!=='none'&&(k.old||old(k.updatedAt,now))&&<small className="badge warn">{t('Old. Check it.')}</small>}</button>})}</div>
    {open&&<div className="box stack tight"><b>{t(kitLook[open][0])}</b><Choice label={t(kitLook[open][0])} disabled={busy} value={kit.find(k=>k.item===open)?.state} options={kitStates.map(o=>({...o,text:t(o.text)}))} change={state=>void soft('/hospital/kit',{item:open,state},'PUT').then(()=>set(undefined))}/></div>}
  </section>
}

export function Bag({group,bags,full=12}:{group:string;bags:number;full?:number}){
  const h=Math.min(1,bags/full)*40
  return <svg viewBox="0 0 52 72" className={'bag '+(bags===0?'help':bags<3?'warn':'')} aria-hidden>
    <path className="skin" d="M22 3h8v5h9q6 0 6 6v38q0 8-8 8H15q-8 0-8-8V14q0-6 6-6h9z"/><path className="tube" d="M20 60v8M32 60v8"/>
    <clipPath id={'bag'+group}><path d="M10 14q0-3 3-3h26q3 0 3 3v38q0 5-5 5H15q-5 0-5-5z"/></clipPath><rect className="fill" clipPath={`url(#bag${group})`} x="8" y={57-h} width="36" height={h}/>
    <rect className="label" x="12" y="24" width="28" height="17" rx="3"/><text x="26" y="36.5" textAnchor="middle" direction="ltr">{group}</text></svg>
}
export function Stock({own}:{own:Own}){
  const {send}=useDesk()
  const [patient,choose]=useState<Group>()
  const [edit,set]=useState(false)
  const can=patient?redCells[patient]:[]
  return <section className="part-body"><Head icon={<Lock/>} title={t('Blood')} note={t('Only your hospital can see these numbers.')} edit={edit} set={set}/>
    {own.blood.length?<div className="blood">{own.blood.map(({group,bags})=>{const ok=can.includes(group);return <div key={group} className={patient?ok?'match':'fade':''}>
      <Bag group={group} bags={bags}/><strong>{bags}</strong><small>{bags===0?t('None left'):bags<3?t('Low'):t('bags')}</small>{ok&&<span className="badge safe"><Check/>{t('Can give')}</span>}
      {edit&&<Step value={bags} label={group} save={n=>send('/hospital/blood',{group,bags:n},'PUT')}/>}</div>})}</div>:<Empty>{t('No stock data')}</Empty>}
    <div className="stack tight"><b>{t('Which bags can this patient get? Tap the patient’s group.')}</b><div className="groups">{(Object.keys(redCells) as Group[]).map(g=><button key={g} aria-pressed={patient===g} onClick={()=>choose(patient===g?undefined:g)}><bdi>{g}</bdi></button>)}</div>
      {patient&&<div role="status"><b>{t('Red cells')}: <bdi>{can.join(', ')}</bdi></b></div>}<small>{t('Cross-match before use. This is a guide.')}</small></div>
  </section>
}

export function Rules({own}:{own:Own}){
  const {s,soft,has,busy,now}=useDesk()
  const [open,set]=useState<Need>()
  const me=s.hospitals.find(h=>h.id===s.me.hospitalId)
  if(!has('rules'))return null
  const save=(r:Partial<OwnRule>&{need:Need})=>{const {need,take='yes',keep=0,until,reason}={...own.rules!.find(x=>x.need===r.need),...r};void soft('/hospital/rules',{need,take,keep,...(until?{until}:{}),...(reason?{reason}:{})},'PUT')}
  return <section className="part-body"><Head icon={<Lock/>} title={t('What others see')} note={t('Only your hospital sees this. Others never see the rule, the number or the reason.')}/>
    <div className="rules"><div className="rule-names" aria-hidden><span/><span><Lock/>{t('Only us')}</span><span><Eye/>{t('Others see')}</span></div>{needs.filter(n=>own.services.includes(n)).map(n=>{
      const r=own.rules!.find(r=>r.need===n),sees=othersSee(r,!!me?.safetyNet,now,r?.old),on=open===n,state=takes.find(x=>x.v===r?.take)
      return <div key={n} className="rule-row"><button className="rule-line" aria-expanded={on} onClick={()=>set(on?undefined:n)}><NeedIcon need={n}/><b>{words(n)}</b>
          <span className={'ours '+(state?.v==='yes'?'':state?.tone??'')}>{state?.icon}{state?t(state.text):t('Not set yet')}{!!r?.keep&&<small>{t('{n} kept private',{n:r.keep})}</small>}</span>
          <span className={'sees '+(sees==='can_be_asked'?'':'warn')}>{sees==='hidden'?<EyeOff/>:<Eye/>}{sees==='hidden'?t('Hidden from crews'):words(sees)}</span></button>
        {on&&<div className="stack tight box"><Choice label={words(n)} disabled={busy} value={r?.take} options={takes.map(o=>({...o,text:t(o.text)}))} change={(take:Take)=>save({need:n,take})}/>
          <div className="row between wrap"><span>{t('Places to keep private')}</span><Step label={t('Places to keep private')} value={r?.keep??0} max={99} save={keep=>save({need:n,keep})}/></div>
          <div className="row wrap"><span>{t('Until')}</span>{[1,2,4].map(h=><button key={h} disabled={busy} onClick={()=>save({need:n,until:new Date(now+h*3600000).toISOString()})}>{t('{n} hours',{n:h})}</button>)}<small>{r?.until?new Date(r.until).toLocaleTimeString('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit'}):t('Until I change it')}</small></div>
          <form className="row" onSubmit={e=>{e.preventDefault();save({need:n,reason:String(new FormData(e.currentTarget).get('reason')).trim()})}}><input name="reason" aria-label={t('Reason, only for us')} placeholder={t('Reason, only for us')} defaultValue={r?.reason} maxLength={200}/><button disabled={busy}>{t('Save')}</button></form>
          {me?.safetyNet&&<small>{t('Your hospital is always open for emergencies, so it can never be hidden.')}</small>}</div>}
      </div>})}</div>
    {own.reserveLimit!=null&&<small>{t('The government lets a hospital keep at most {n}% private.',{n:own.reserveLimit})}</small>}
  </section>
}

// Until you change something the form follows the server. After that your draft stays put.
function useDraft<T>(server:T){
  const [draft,set]=useState<T>()
  return {value:draft??server,dirty:draft!==undefined&&JSON.stringify(draft)!==JSON.stringify(server),set,clear:()=>set(undefined)}
}
export function Roster({own}:{own:Own}){
  const {send,busy}=useDesk()
  const d=useDraft({services:own.services,dutyDoctor:own.dutyDoctor,roster:own.roster??[]})
  const change=(i:number,part:Partial<Own['roster'][number]>)=>d.set({...d.value,roster:d.value.roster.map((p,n)=>n===i?{...p,...part}:p)})
  return <section className="part-body"><Head icon={<Lock/>} title={t('Services and people')} note={t('Others only see "team available", never names.')}/>
    <div className="needs">{own.roster?.filter(p=>p.onDuty).map((p,i)=><span className="chip" key={i} dir="auto"><Users/>{t(teams[p.team])} · {p.name}</span>)}</div>
    <details><summary>{t('Change services and people')}</summary><form className="stack" onSubmit={async ev=>{
      ev.preventDefault()
      if(await send('/hospital/info',d.value,'PUT'))d.clear()
    }}>
    <div className="need-grid">{needs.map(n=>{const on=d.value.services.includes(n);return <button type="button" key={n} aria-pressed={on} onClick={()=>d.set({...d.value,services:on?d.value.services.filter(k=>k!==n):[...d.value.services,n]})}><NeedIcon need={n}/><span>{words(n)}</span></button>})}</div>
    <label>{t('Duty doctor')}<input value={d.value.dutyDoctor} onChange={e=>d.set({...d.value,dutyDoctor:e.target.value})} maxLength={120}/></label>
    {!d.value.roster.length&&<Empty>{t('Nobody on the list yet')}</Empty>}
    {d.value.roster.map((p,i)=><div className="person" key={i}>
      <select aria-label={t('Team')} value={p.team} onChange={e=>change(i,{team:e.target.value as Team})}>{Object.entries(teams).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select>
      <input aria-label={t('Name')} placeholder={t('Name')} required pattern=".*\S.*" maxLength={120} value={p.name} onChange={e=>change(i,{name:e.target.value})}/>
      <label className="row"><input type="checkbox" checked={p.onDuty} onChange={e=>change(i,{onDuty:e.target.checked})}/>{t('On duty')}</label>
      <button type="button" aria-label={t('Remove')+' '+p.name} onClick={()=>d.set({...d.value,roster:d.value.roster.filter((_,n)=>n!==i)})}><X/></button>
    </div>)}
    <div className="row wrap"><button type="button" onClick={()=>d.set({...d.value,roster:[...d.value.roster,{team:'emergency',name:'',onDuty:true}]})}><Plus/>{t('Add person')}</button>
      <button className="primary" disabled={busy||!d.dirty}>{t('Save')}</button><small>{d.dirty?t('Not saved yet.'):t('Saved.')}</small></div></form></details>
  </section>
}
