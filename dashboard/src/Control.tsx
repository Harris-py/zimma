import {memo,Suspense,useEffect,useRef,useState} from 'react'
import {Ambulance,ArrowLeft,Check,CircleX,Headset,Link2,ListOrdered,Map as MapIcon,MapPinned,MessageSquareText,Phone,Plus,Search,SlidersHorizontal,UserPlus,Volume2,VolumeX,X,MapPin,StickyNote,ListFilter,Timer} from 'lucide-react'
import type {Emergency,Point,Sim,Sms,Stats} from '../../shared/types'
import {age,attention,done,duration,estimate,hm,kinds,km,noPlace,placeName,queue,since,statuses,words} from './model'
import {danger} from './visual'
import {again} from './again'
import {t,lang} from './strings'
import {useGet} from './useGet'
import {useRoute} from './useRoute'
import type {BloodPlace} from './next'
import {Empty,Shape,UnitIcon,useDesk} from './ui'
import {canSend,unitText} from './rules'
import Connections,{CopyLine} from './Connections'
import {Journey} from './marks'
import Qr from './Qr'
import {Flags,Going,Head,Messages,RecordDetails,Reach,useSeen,useOpened} from './Record'

const Lahore=again(()=>import('./Lahore')),Ai=again(()=>import('./Ai'))
// Three numbers only, on the map: who is waiting, how long, and who can go.
function Numbers({a,oldest}:{a:Stats;oldest?:number}){
  const late=(oldest??0)>=180
  return <div className="numbers-bar">
    <div className={a.waiting?'help':''} title={t('Waiting')}><Shape status="open" size={16}/><strong>{a.waiting}</strong><span>{t('Waiting')}</span></div>
    <div className={late?'help':''} title={t('Longest wait')}><Timer/><strong>{oldest==null?'0':oldest<3600?<bdi>{Math.floor(oldest/60)}:{String(Math.floor(oldest%60)).padStart(2,'0')}</bdi>:duration(oldest)}</strong><span>{t('Longest wait')}</span></div>
    <div title={t('units free of {n}',{n:a.unitsFree+a.unitsBusy})}><Ambulance/><strong>{a.unitsFree}</strong><span>{t('units free of {n}',{n:a.unitsFree+a.unitsBusy})}</span></div>
  </div>
}

function Simulation({sim}:{sim:Sim}){
  const {send,busy}=useDesk()
  const [confirm,set]=useState(false)
  return <div className="stack">
    <div className="row between"><span className={'badge '+(sim.running?'safe':'')}>{sim.running?t('Running'):t('Stopped')}</span>
      <button className="primary" disabled={busy} onClick={()=>send('/sim',{running:!sim.running})}>{sim.running?t('Stop'):t('Start')}</button></div>
    <div className="box muted">{t('{a} made, {b} active, {c} closed',{a:sim.created,b:sim.active,c:sim.closed})}</div>
    <div className="pair">{(['perMinute','speed'] as const).map(key=><label key={key}>{key==='speed'?t('Speed'):t('Per minute')}
      <select value={sim[key]} disabled={busy} onChange={ev=>send('/sim',{[key]:Number(ev.target.value)})}>
        {Array.from({length:key==='speed'?20:31},(_,i)=>key==='speed'?i+1:i).map(n=><option key={n} value={n}>{n}{key==='speed'?'×':''}</option>)}
      </select>
    </label>)}</div>
    <label className="row"><input type="checkbox" checked={sim.auto} disabled={busy} onChange={()=>send('/sim',{auto:!sim.auto})}/>{t('Auto dispatch and replies')}</label>
    <div className="pair">{[5,20].map(count=><button key={count} disabled={busy} onClick={async()=>{if(await send('/sim/burst',{count})&&!sim.running)await send('/sim',{running:true})}}>{t('Add {n} at once',{n:count})}</button>)}</div>
    {confirm?<><p>{t('Remove all simulated records?')}</p><div className="pair"><button onClick={()=>set(false)}>{t('Cancel')}</button><button disabled={busy} onClick={async()=>{if(await send('/sim/reset'))set(false)}}>{t('Confirm reset')}</button></div></>:<button disabled={busy} onClick={()=>set(true)}>{t('Reset simulation')}</button>}
  </div>
}

function Inbox({select}:{select:(id:string)=>void}){
  const {s,send,busy}=useDesk()
  return <div className="stack">
    <form className="stack" onSubmit={async ev=>{
      ev.preventDefault()
      const form=ev.currentTarget
      if(await send('/sms/simulate',Object.fromEntries(new FormData(form))))form.reset()
    }}>
      <label>{t('Sender number')}<input type="tel" required name="number" placeholder={t('Demo number')}/></label>
      <label>{t('Message')}<textarea name="text" rows={3} required defaultValue="ZIMMA HELP ill 31.5497,74.3436 0 Ali"/></label>
      <button disabled={busy} className="primary">{t('Simulate an SMS')}</button>
    </form>
    <Messages list={s.sms??[]} select={select}/>
  </div>
}

function NewCall({point,select}:{point?:Point;select:(id:string)=>void}){
  const {send,busy}=useDesk()
  return <form className="stack" onSubmit={async ev=>{
    ev.preventDefault()
    const {lat,lng,people,...rest}=Object.fromEntries(new FormData(ev.currentTarget))
    const e=await send('/control/emergency',{...rest,people:Number(people),lat:Number(lat),lng:Number(lng),locationAt:new Date().toISOString()}) as Emergency|undefined
    if(e)select(e.id)
  }}>
    <label>{t('What happened?')}<select name="kind">{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select></label>
    <label>{t('People needing help')}<input type="number" min="1" max="1000" name="people" defaultValue="1" required/></label>
    <label>{t('Caller details and note')}<textarea name="note" rows={3} maxLength={1500}/></label>
    <p className="row"><MapPin/>{t('Tap the map to place the caller')}</p>
    <div className="pair" key={JSON.stringify(point)}>
      <label>{t('Latitude')}<input name="lat" type="number" step="any" min="-90" max="90" required defaultValue={point?.lat.toFixed(6)}/></label>
      <label>{t('Longitude')}<input name="lng" type="number" step="any" min="-180" max="180" required defaultValue={point?.lng.toFixed(6)}/></label>
    </div>
    <button disabled={busy} className="primary"><Phone/>{t('Open emergency')}</button>
  </form>
}

// The caller opens this link and taps one button. It only sends a place, nothing else.
function LocationLink({e,close}:{e:Emergency;close:()=>void}){
  const {soft,busy,now}=useDesk()
  const [made,set]=useState<{url:string;expiresAt:string;sms:Sms['status']}>()
  const url=made&&new URL(made.url,location.origin).href
  return <div className="box stack tight">
    <div className="row between"><b>{t('Ask for their location')}</b><button type="button" className="tiny" aria-label={t('Close')} onClick={close}><X/></button></div>
    {e.locate?.sharedAt?<p className="row safe-text" role="status"><Check/>{t('They sent their location')} · {since(e.locate.sharedAt,now)}</p>:e.locate&&<p className="row" role="status"><Link2/>{t('Link made. Waiting for them to tap it.')}</p>}
    {url?<><div className="link-out"><Qr text={url}/><div className="stack tight"><CopyLine label={t('Link')} value={url}/>
        <small>{made.sms==='not_configured'?t('No SMS was sent. Read out or copy the link.'):made.sms==='failed'?t('The SMS did not go. Copy the link.'):t('SMS')+' · '+words(made.sms)} · {t('Ends')} {hm(made.expiresAt)}</small></div></div></>
      :<form className="stack tight" onSubmit={async ev=>{
        ev.preventDefault()
        const number=String(new FormData(ev.currentTarget).get('number')).trim()
        const r=await soft('/emergencies/'+e.id+'/locate-link',number?{number}:{}) as typeof made
        if(r?.url)set(r)
      }}><label>{t('Their phone number (for an SMS)')}<input name="number" type="tel" dir="ltr" maxLength={40} defaultValue={e.profile?.phone??''}/></label>
        <button className="primary" disabled={busy}><Link2/>{t('Make the link')}</button></form>}
  </div>
}

const replaceReasons=['Vehicle broke down','Crew needs help','Road is blocked'] as const
function Actions({e}:{e:Emergency}){
  const {s,send,soft,busy,has}=useDesk()
  const [choice,set]=useState('')
  const [action,act]=useState('')
  const units=s.units.filter(canSend).sort((a,b)=>km(e,a)-km(e,b))
  const near=units.slice(0,3),path='/emergencies/'+e.id+'/',chosen=units.find(u=>u.id===choice)
  // The nearest free unit is ready to send, so it takes one press. If it is taken meanwhile, a person picks again: the button never changes under a finger.
  const nearest=units[0]?.id
  // When the place itself changes, minutes and order change too, so the nearest is chosen again.
  const lost=noPlace(e),from=useRef(e)
  useEffect(()=>{
    if(e.status!=='open'||lost)return
    const moved=km(from.current,e)>1
    if(moved)from.current=e
    set(old=>!moved&&old||(nearest??''))
  },[e.status,!nearest,e.lat,e.lng,lost])
  const canReplace=(e.status==='assigned'||e.status==='on_scene')&&has('replace')
  if(done(e))return null
  const more=([['locate','Location',MapPinned,has('locate-link')&&['open','assigned','on_scene'].includes(e.status)],['note','Note',StickyNote,true],['add-patient','Add patient',UserPlus,e.status!=='checking'],
    ['close','Close it',CircleX,['open','assigned','on_scene'].includes(e.status)]] as const).filter(x=>x[3])
  return <div className="stack tight">
    {action==='locate'?<LocationLink e={e} close={()=>act('')}/>:action==='replace'?canReplace&&<div className="box stack tight">
      {replaceReasons.map(reason=><button type="button" key={reason} className="big" disabled={busy} onClick={async()=>{if(await soft(path+'replace',{reason}))act('')}}>{t(reason)}</button>)}
      <button type="button" className="quiet big" disabled={busy} onClick={()=>act('')}><ArrowLeft className="flip"/>{t('Back')}</button>
    </div>:action?<form key={action} className="box stack tight" onSubmit={async ev=>{
      ev.preventDefault()
      const data=Object.fromEntries(new FormData(ev.currentTarget))
      const ok=action==='safe'?await send(path+'close',{reason:'Confirmed safe by phone'}):await send(path+action,data)
      if(ok)act('')
    }}>
      {action==='note'?<label>{t('New note')}<textarea required maxLength={1000} name="text"/></label>:
        action==='close'?<label>{t('Reason for closing')}<input required name="reason" maxLength={160}/></label>:
        action==='safe'?<label className="row"><input type="checkbox" required/>{t('I phoned and confirmed they are safe.')}</label>:<p>{t('Open a separate record for another patient here?')}</p>}
      <div className="pair"><button type="button" onClick={()=>act('')}>{t('Cancel')}</button><button disabled={busy} className="primary">{action==='note'?t('Save note'):action==='add-patient'?t('Add patient'):t('Confirm close')}</button></div>
    </form>:<>
    {e.saysSafe&&<button className="go big" onClick={()=>act('safe')}><Phone/>{t('Confirm safe')}</button>}
    {e.status==='open'&&(units.length?<div className="stack tight">
      {lost&&<p className="notice warn"><MapPinned/>{t('Place not known yet. Ask the caller.')}</p>}
      <div className="near-units" role="group" aria-label={t('Nearest units')}>{near.map(u=>{const d=km(e,u);return <button key={u.id} aria-pressed={choice===u.id} title={unitText(u)} onClick={()=>set(choice===u.id?'':u.id)}><b>{lost?'?':t('{n} min',{n:estimate(d)})}</b><small dir="auto"><UnitIcon kind={u.kind}/>{u.label.replace(' (demo)','')}</small></button>})}</div>
      {units.length>3&&<select aria-label={t('Other units')} value={near.some(u=>u.id===choice)?'':choice} onChange={ev=>set(ev.target.value)}>
        <option value="">{t('Other units')} ({units.length-3})</option>
        {units.slice(3).map(u=><option key={u.id} value={u.id}>{u.label} · {unitText(u)}{lost?'':' · '+t('{n} km',{n:km(e,u).toFixed(1)})}</option>)}
      </select>}
      <button className="primary big" disabled={busy||!chosen} onClick={()=>send(path+'assign',{unitId:choice})}><Ambulance/>{chosen?t('Send {x}',{x:chosen.label.replace(' (demo)','')})+(lost?'':' · '+t('{n} min',{n:estimate(km(e,chosen))})):t('Choose who goes')}</button>
    </div>:<p className="notice warn"><Ambulance/>{t('No units free.')}</p>)}
    {canReplace&&<button type="button" className="quiet big" disabled={busy} onClick={()=>act('replace')}><Ambulance/>{t('Send another ambulance')}</button>}
    </>}
    <div className="more-actions">{more.map(([k,label,Icon])=><button key={k} aria-pressed={action===k} onClick={()=>act(action===k?'':k)}><Icon/><span>{t(label)}</span></button>)}</div>
  </div>
}

// Real people before simulated ones, then the danger they told us, then the longest wait. It only sorts the list: a person decides who goes.
const firstHelp=(a:Emergency,b:Emergency)=>Number(a.sim)-Number(b.sim)||danger(a.answers)-danger(b.answers)||Number(attention(b))-Number(attention(a))||Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id)
const risks=['Not breathing','Not awake','Bleeding']
// The clock ticks every second and units move all the time. A row is drawn again only when its own words change.
const Ticket=memo(function Ticket({e,top,late,chosen,old,view}:{e:Emergency;top:boolean;late:boolean;chosen:boolean;old:string;lang:string;view:(id:string)=>void}){
  const risk=danger(e.answers),place=placeName(e.place),ask=attention(e),coming=['assigned','on_scene','to_hospital'].includes(e.status)
  return <button className={'ticket'+(top?' top':'')+(late?' late':'')} aria-current={chosen} onClick={()=>view(e.id)}>
    <Shape status={e.status} kind={e.kind} size={26}/>
    <span className="grow"><b dir="auto">{place??t(kinds[e.kind])}</b>
      <span className="says">{risk<3&&!done(e)&&<em className="help">{t(risks[risk])}</em>}<span>{t(place?kinds[e.kind]:statuses[e.status])}</span>
        {coming&&e.unit&&<span dir="auto">{e.unit.label.replace(' (demo)','')}</span>}
        {ask&&e.saysSafe&&<em className="warn">{t('Phone to confirm')}</em>}</span></span>
    {ask&&!e.saysSafe&&<i className="ask-person" title={t('Needs a person')}><Headset/><span className="sr">{t('Needs a person')}</span></i>}
    <time className="age">{e.status==='assigned'&&e.unit?t('{n} min',{n:e.unit.etaMin}):old}</time>
  </button>
},(a,b)=>a.top===b.top&&a.late===b.late&&a.chosen===b.chosen&&a.old===b.old&&a.lang===b.lang&&a.e.status===b.e.status&&a.e.kind===b.e.kind&&a.e.unit?.id===b.e.unit?.id&&a.e.unit?.etaMin===b.e.unit?.etaMin&&a.e.place?.en===b.e.place?.en&&attention(a.e)===attention(b.e)&&!!a.e.saysSafe===!!b.e.saysSafe&&danger(a.e.answers)===danger(b.e.answers))

const tools=[['call','New emergency',Plus],['sms','SMS',MessageSquareText],['sim','Simulation',SlidersHorizontal]] as const
type Panel=typeof tools[number][0]|'record'
export default function Control({view:page}:{view:'desk'|'connections'|'ai'}){
  const {s,now,token}=useDesk()
  const [filter,filterBy]=useState('active')
  const [query,search]=useState('')
  const [id,select]=useState('')
  const [panel,open]=useState<Panel>('record')
  const [point,pick]=useState<Point>()
  const [mobile,show]=useState('queue')
  const [sound,toggle]=useState(false)
  const [showMore,more]=useState(false)
  const seen1=useSeen()
  const {data:places}=useGet<{bloodBanks?:BloodPlace[]}>('/places',token,3600000)
  const audio=useRef<AudioContext|null>(null)
  const seen=useRef<Set<string>|undefined>(undefined)
  // Sound starts on. A browser that blocks it until a click keeps the button honest: it says off.
  useEffect(()=>{
    const a=new AudioContext(),check=()=>{if(a.state==='running')toggle(true)}
    audio.current=a;check();a.addEventListener('statechange',check,{once:true})
    if(navigator.userActivation?.hasBeenActive)void a.resume()
    // The sound button looks after itself.
    const wake=(ev:Event)=>{if(!(ev.target as Element).closest?.('.sound'))void a.resume().catch(()=>{})}
    window.addEventListener('pointerdown',wake,{once:true})
    return ()=>window.removeEventListener('pointerdown',wake)
  },[])
  useEffect(()=>{
    const live=s.emergencies.filter(e=>!done(e)&&e.status!=='checking').map(e=>e.id)
    const a=audio.current
    if(a&&sound&&seen.current&&live.some(k=>!seen.current!.has(k))){
      const osc=a.createOscillator(),gain=a.createGain()
      osc.frequency.value=830;gain.gain.setValueAtTime(.13,a.currentTime);gain.gain.exponentialRampToValueAtTime(.001,a.currentTime+.45)
      osc.connect(gain).connect(a.destination);osc.start();osc.stop(a.currentTime+.45)
    }
    seen.current=new Set(live)
  },[s.emergencies,sound])
  useEffect(()=>()=>{void audio.current?.close()},[])
  const list=queue(s.emergencies).filter(e=>{
    const match=filter==='active'?!done(e):filter==='review'?attention(e):filter==='all'||e.status===filter
    return match&&[e.code,kinds[e.kind],e.note,e.profile?.name,e.profile?.phone,e.unit?.label,e.place?.en,e.place?.ur,e.source,e.hospital?.name,e.partner?.name,e.partner?.theirId].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  })
  const selected=s.emergencies.find(e=>e.id===id)
  const waiting=s.emergencies.filter(e=>e.status==='open').map(e=>(now-Date.parse(e.at))/1000),oldest=waiting.length?Math.max(...waiting):undefined
  // Red is only on the danger words. The first of the people who wait has a light red row.
  const waitingList=list.filter(e=>e.status==='open').sort(firstHelp)
  const groups:[string,Emergency[]][]=filter==='active'?[['Waiting',waitingList],['Checking',list.filter(e=>e.status==='checking')],['Being helped',list.filter(e=>!done(e)&&!['open','checking'].includes(e.status))]]:[['',list]]
  const [visited,visit]=useState(false)
  const [visitedAi,visitAi]=useState(false)
  useEffect(()=>{if(page==='connections')visit(true);if(page==='ai')visitAi(true)},[page])
  function view(id:string){select(id);open('record');show('record');seen1(id)}
  const newest=useRef(view);newest.current=view
  const [pickOne]=useState(()=>(id:string)=>newest.current(id))
  useOpened(id=>{if(id==='sms'){open('sms');show('record')}else{filterBy('all');search('');view(id)}})
  const route=useRoute(panel==='call'?undefined:selected,token)
  const title=tools.find(([k])=>k===panel)?.[1]
  const wide=innerWidth>880,open2=panel!=='record'||!!selected,ur=lang()==='ur'
  const start=wide?innerWidth>1180?320:280:0,end=wide&&open2?innerWidth>1180?400:350:0
  const back=()=>{if(panel==='record')select('');else open('record');show('queue')}
  const row=(e:Emergency)=><Ticket key={e.id} e={e} top={filter==='active'&&e===waitingList[0]} late={e.status==='open'&&now-Date.parse(e.at)>180000} chosen={selected?.id===e.id} old={age(e.at,now)} lang={lang()} view={pickOne}/>
  return <div className="control-body">
    <div className="desk" inert={page!=='desk'}>
    <main className={'ops show-'+mobile+(open2?' with-record':'')}>
      <Suspense fallback={<div className="empty">{t('Loading Lahore map…')}</div>}>
        <Lahore emergencies={s.emergencies} units={s.units} hospitals={s.hospitals} selected={panel==='call'?undefined:selected} select={view} lang={lang()} route={route} banks={places?.bloodBanks} picking={panel==='call'} point={point} pick={p=>{pick(p);show('record')}} extras padLeft={ur?end:start} padRight={ur?start:end}/>
      </Suspense>
      {s.stats&&<Numbers a={s.stats} oldest={oldest}/>}
      <aside className="panel queue" aria-label={t('Queue')}>
        <div className="pane-top">
          <div className="row between"><h2>{t('Queue')}</h2>
            <div className="row icons-row">
              <button className="icon sound" aria-label={sound?t('Turn sound off'):t('Turn sound on')} title={sound?t('Sound on'):t('Sound off')} aria-pressed={sound} onClick={()=>{
                if(!sound){audio.current??=new AudioContext();void audio.current.resume()}toggle(!sound)
              }}>{sound?<Volume2/>:<VolumeX/>}</button>
              {tools.map(([v,name,Icon])=>v!=='call'&&<button key={v} className="icon" aria-pressed={panel===v} aria-label={t(name)} title={t(name)} onClick={()=>{if(panel===v)back();else{open(v);show('record')}}}><Icon/></button>)}</div>
          </div>
          <div className="row"><label className="search grow"><Search/><input aria-label={t('Search queue')} placeholder={t('Search')} value={query} onChange={ev=>{search(ev.target.value)}}/></label>
            <button className="icon" aria-label={t('More filters')} title={t('More filters')} aria-expanded={showMore} aria-pressed={showMore||filter!=='active'} onClick={()=>{more(!showMore);if(showMore)filterBy('active')}}><ListFilter/></button></div>
          {(showMore||filter!=='active')&&<div className="stack tight">
            <select aria-label={t('Filter queue')} value={filter} onChange={ev=>{filterBy(ev.target.value)}}>
              <option value="active">{t('All active')}</option><option value="review">{t('Needs a person')} ({s.emergencies.filter(attention).length})</option>
              {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{t(v)} ({s.emergencies.filter(e=>e.status===k).length})</option>)}
              <option value="all">{t('All records')}</option>
            </select>
            {showMore&&s.stats&&<dl className="today"><div><dt>{t('Usual time to a yes')}</dt><dd>{duration(s.stats.medianAcceptSec)}</dd></div><div><dt>{t('Closed today')}</dt><dd>{s.stats.closedToday}</dd></div><div><dt>{t('False alarms')}</dt><dd>{s.stats.falseAlarms}</dd></div></dl>}
          </div>}
        </div>
        <div className="scroll">
          {list.length?groups.map(([name,items])=>items.length>0&&<section key={name} className="group-list">{name&&<h3>{t(name)} <span>{items.length}</span></h3>}{items.map(row)}{name==='Waiting'&&items.length>1&&<small className="rule">{t('Order: real calls, not breathing, not awake, bleeding, needs a person, then longest wait. You decide who goes.')}</small>}</section>)
            :<div className="calm"><i className="disc"><Check/></i><b>{query||filter!=='active'?t('No matching records'):t('No emergencies right now')}</b></div>}
        </div>
        <div className="panel-foot"><button className="primary big" onClick={()=>{open('call');show('record');pick(undefined)}}><Plus/>{t('New emergency')}</button></div>
      </aside>
      {open2&&<aside className="panel record" aria-label={t(title??'Emergency record')}>
        <div className="pane-top row between">{panel==='record'&&selected?<Head e={selected}/>:<h2>{t(title??'Emergency record')}</h2>}<button className="icon" aria-label={t('Close')} onClick={back}><X/></button></div>
        <div className="scroll pad" key={panel==='record'?selected?.id:panel}>
          {panel==='call'?<><button className="pick big" onClick={()=>show('map')}><MapPin/>{t('Choose on map')}</button><NewCall point={point} select={view}/></>:panel==='sms'?<Inbox select={view}/>:panel==='sim'?s.sim?<Simulation sim={s.sim}/>:<Empty>{t('Simulation unavailable')}</Empty>:selected&&
            <div className="stack"><Journey e={selected}/><Going e={selected}/><Flags e={selected}/><RecordDetails e={selected} answer/><Reach e={selected}/></div>}
        </div>
        {panel==='record'&&selected&&!done(selected)&&<div className="panel-foot"><Actions key={selected.id} e={selected}/></div>}
      </aside>}
    </main>
    <nav className="mobilebar" aria-label={t('Control room pages')}>{([['queue','Queue',ListOrdered],['map','Map',MapIcon]] as const).map(([k,label,Icon])=><button key={k} aria-pressed={mobile===k} onClick={()=>show(k)}><Icon/>{t(label)}</button>)}</nav>
    </div>
    {/* The desk stays mounted underneath, so the map is never rebuilt. */}
    {visited&&<div className="over" hidden={page!=='connections'}><Connections/></div>}
    {visitedAi&&<div className="over" hidden={page!=='ai'}><Suspense fallback={<div className="empty">{t('Loading…')}</div>}><Ai/></Suspense></div>}
  </div>
}
