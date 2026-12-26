// The pictures of one emergency: place, journey, sensor, medical card, condition, timeline.
import {useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {Accessibility,Siren,Eye,Ambulance,MapPinCheck,Hospital,HeartHandshake,Copy,Check,Headset,User,Zap,ArrowDownToLine,TriangleAlert,Phone,MessageCircle,Pill,ClipboardList,Building2,Wind,Droplet,Droplets,Smile} from 'lucide-react'
import type {Answers,Emergency,Point,Profile,YesNo} from '../../shared/types'
import {clock,done,hm,kinds,placeName,position,since,demoName} from './model'
import {toSvg,onSvg,frame,kmToSvg,journey,sensorWords,fallMetres,actor,bad,type Actor,type Ask} from './visual'
import {helpWith,support} from './brief'
import {useDesk,Shape,UnitIcon,yesNoIcon,Choice} from './ui'
import {t,tServer} from './strings'

// Drawn from the local street picture, so it needs no network and no second map engine.
export function MiniMap({patient,unit,hospital,exact=true,line,height=132,fill=false}:{patient:Point&Pick<Emergency,'status'|'kind'>;unit?:Point;hospital?:Point;exact?:boolean;line?:[number,number][];height?:number;fill?:boolean}){
  const box=useRef<HTMLDivElement>(null),[shape,measure]=useState(340/height)
  useLayoutEffect(()=>{
    const el=box.current
    if(!fill||!el)return
    const look=new ResizeObserver(()=>{if(el.clientHeight)measure(el.clientWidth/el.clientHeight)})
    look.observe(el);return ()=>look.disconnect()
  },[fill])
  if(!onSvg(patient))return null
  const ends=[unit,hospital].filter((p):p is Point=>!!p&&onSvg(p,20))
  const f=frame([patient,...ends],shape),k=f.w/340,inside=(v:number,size:number)=>size<1500?Math.max(0,Math.min(1500-size,v)):v
  // Stay on the drawn city: no blank strip at its edge.
  f.x=inside(f.x,f.w);f.y=inside(f.y,f.h)
  const at=(p:Point)=>{const q=toSvg(p);return {left:(q.x-f.x)/f.w*100+'%',top:(q.y-f.y)/f.h*100+'%'}}
  const p=toSvg(patient)
  const path=(line??[...(unit&&onSvg(unit,20)?[[unit.lng,unit.lat]]:[]),[patient.lng,patient.lat],...(hospital&&onSvg(hospital,20)?[[hospital.lng,hospital.lat]]:[])]).map(([lng,lat])=>{const q=toSvg({lng,lat});return q.x.toFixed(1)+','+q.y.toFixed(1)}).join(' ')
  return <div ref={box} className={'mini'+(fill?' fill':'')} dir="ltr" style={fill?undefined:{aspectRatio:340+'/'+height}} role="img" aria-label={exact?t('Small map of the place'):t('Small map. The place is approximate.')}>
    <svg viewBox={[f.x,f.y,f.w,f.h].join(' ')} preserveAspectRatio="none"><image href="/lahore.svg" width="1500" height="1500"/>
      {ends.length>0&&<polyline points={path} fill="none" stroke="#6ea8dc" strokeWidth={3*k} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={line?undefined:6*k+' '+6*k}/>}
      {!exact&&<circle cx={p.x} cy={p.y} r={kmToSvg(.6)} fill="#f5f2f11a" stroke="#f5f2f166" strokeWidth={1.5*k}/>}
    </svg>
    {hospital&&onSvg(hospital,20)&&<i className="dot place" style={at(hospital)}><Hospital/></i>}
    {unit&&onSvg(unit,20)&&<i className="dot unit" style={at(unit)}><UnitIcon/></i>}
    <i className="dot" style={at(patient)}><Shape status={patient.status} kind={patient.kind} size={30}/></i>
    <small>© OpenStreetMap</small>
  </div>
}

export function CopyPlace({p,exact}:{p:Point;exact:boolean}){
  const [note,set]=useState('')
  return <span className="coords"><bdi>{position(p)}</bdi>{!exact&&<span>· {t('Approximate')}</span>}
    <button type="button" className="tiny" aria-label={t('Copy coordinates')} title={t('Copy coordinates')} onClick={async()=>{
      try{await navigator.clipboard.writeText(position(p));set(t('Copied'))}catch{set(t('Select the text and copy it'))}
      setTimeout(()=>set(''),2500)
    }}>{note===t('Copied')?<Check/>:<Copy/>}</button><span role="status">{note}</span></span>
}
export function Place({e,big=false}:{e:Emergency;big?:boolean}){
  const name=placeName(e.place)
  return <div className={'place-name'+(big?' big':'')}>
    <h2 dir="auto">{name??t(kinds[e.kind])}</h2>
    {name&&<b className="muted">{t(kinds[e.kind])}</b>}
    <CopyPlace p={e} exact={e.exact}/>
  </div>
}

const stepIcons={alert:Siren,seen:Eye,ambulance:Ambulance,arrived:MapPinCheck,hospital:Hospital,handed:HeartHandshake}
const stepNames={alert:'Alert',seen:'Seen',ambulance:'Ambulance',arrived:'Arrived',hospital:'Hospital',handed:'Handed over'}
export function Journey({e}:{e:Emergency}){
  return <ol className="journey" aria-label={t('Journey')}>{journey(e).map(s=>{const Icon=stepIcons[s.key];return <li key={s.key} className={s.state} aria-current={s.state==='now'?'step':undefined}>
    <i><Icon/></i><b>{t(stepNames[s.key])}</b><time>{s.at?hm(s.at):s.state==='next'?'':<Check size={13}/>}</time></li>})}</ol>
}

export function Sensor({e}:{e:Emergency}){
  const r=e.sensor
  if(!r)return null
  const level=r.peakG>=6?2:r.peakG>=3?1:0,m=fallMetres(r.freeFallMs)
  return <section className="sensor">
    <svg viewBox="0 0 76 64" aria-hidden><path d="M12 8 Q40 6 46 40" className="arc"/><circle cx="12" cy="8" r="4"/><path className="ground" d="M4 55h68"/>
      {[0,1,2].slice(0,level+1).map(i=><path key={i} className="burst" d={['M46 46v-9','M36 47l-7-6','M56 47l7-6'][i]}/>)}<circle cx="46" cy="50" r="5" className="hit"/></svg>
    <div><b>{t(sensorWords(e))}</b>
      <div className="meter" role="img" aria-label={t(['Light hit','Hard hit','Very hard hit'][level])}>{['Light','Hard','Very hard'].map((w,i)=><span key={w} className={i<=level?'on':''}><i/>{t(w)}</span>)}</div>
      <small className="row wrap"><span><Zap/>{t('{n} times gravity',{n:Math.round(r.peakG*10)/10})}</span>{m>=.1&&<span><ArrowDownToLine/>{t('Fell about {n} m',{n:m.toFixed(1)})}</span>}{r.speedKmh!=null&&<span>{t('{n} km/h',{n:Math.round(r.speedKmh)})}</span>}</small>
    </div>
  </section>
}

const watchNames={blood_thinner:'Blood thinner',insulin:'Takes insulin',heart_device:'Heart device',pregnant:'Pregnant'}
// Nothing written is not the same as "none". Say which one it is.
export function filled(p:Profile,k:'allergies'|'conditions'|'medicines'){return p[k].length?'names':p.noneKnown?.includes(k)?'none':'empty'}
function Lines({p,k,icon,name}:{p:Profile;k:'conditions'|'medicines';icon:ReactNode;name:string}){
  const f=filled(p,k)
  return <div className="med-list"><small>{icon}{name}</small>{f==='names'?<span className="needs">{p[k].map(v=><span className="chip" key={v} dir="auto">{v}</span>)}</span>:<span className={f}>{f==='none'?t('None known (person said)'):t('Not filled')}</span>}</div>
}
export function AllergyBand({p}:{p:Pick<Profile,'allergies'|'noneKnown'>}){
  const f=filled(p as Profile,'allergies')
  return <div className={'allergy '+f}><small><TriangleAlert/>{t('Allergies')}</small><strong dir="auto">{f==='names'?p.allergies.join(', '):f==='none'?t('None known (person said)'):t('NOT FILLED')}</strong></div>
}
// Works without any paid service: it opens WhatsApp with the message written. A person must press send.
// Short service numbers can never pass: only a full mobile number is accepted.
export function whatsapp(phone:string,e:Pick<Emergency,'code'|'lat'|'lng'|'place'>,name:string){
  const d=phone.replace(/[^\d+]/g,'').replace(/^(?:\+|00)/,''),to=/^03\d{9}$/.test(d)?'92'+d.slice(1):d
  if(!/^[1-9]\d{10,14}$/.test(to))return null
  const place=e.place?`Location: https://maps.google.com/?q=${e.lat},${e.lng}`:'We do not know where they are.'
  return `https://wa.me/${to}?text=${encodeURIComponent(`Zimma demo: ${name||'Your contact'} needs help and may be hurt. Please call them now. ${place} Code ${e.code}.`)}`
}
// The order is fixed so staff always look in the same place.
export function MedicalCard({p,e}:{p?:Profile;e?:Emergency}){
  const {now,s}=useDesk()
  if(!p)return <div className="medical none"><User/><span>{t('Card not known')}</span></div>
  return <article className="medical" aria-label={t('Medical card')}>
    <header><i><User/></i><div><b dir="auto">{p.name}</b><small>{p.age!=null&&t('{n} years',{n:p.age})}{p.relation&&<> · <span dir="auto">{p.relation}</span></>}</small></div></header>
    <AllergyBand p={p}/>
    {!!p.watch?.length&&<div className="watch"><small><Eye/>{t('Watch out')}</small>{p.watch.map(w=><b key={w}><TriangleAlert/>{t(watchNames[w])}</b>)}</div>}
    {!!p.support?.length&&<div className="support"><small><Accessibility/>{t('How to help them')}</small><div>{p.support.map(k=><span key={k}><b>{t(support[k][0])}</b>{t(helpWith(k,s.me.role==='hospital'))}</span>)}</div></div>}
    <Lines p={p} k="conditions" icon={<ClipboardList/>} name={t('Illnesses')}/>
    <div className="group"><Droplet/><strong><bdi>{p.blood==='unknown'?'?':p.blood}</bdi></strong><span>{t('Blood group')}<small>{p.blood==='unknown'?t('Not known'):p.bloodFrom==='report'?t('From a report'):t('Person said so. Cross-match.')}</small></span></div>
    <Lines p={p} k="medicines" icon={<Pill/>} name={t('Medicines')}/>
    {(p.phone||p.contacts.length>0||p.myHospital)&&<div className="people">
      {p.contacts.map((c,i)=><a key={i} href={'tel:'+c.phone}><Phone/><span dir="auto">{t('Family')} · {c.name}</span><bdi>{c.phone}</bdi></a>)}
      {e&&s.me.role==='control'&&!done(e)&&p.contacts.map((c,i)=>{const to=whatsapp(c.phone,e,p.name);return to&&<a key={'w'+i} href={to} target="_blank" rel="noreferrer"><MessageCircle/><span dir="auto">{t('WhatsApp')} · {c.name}</span><bdi>{t('You press send')}</bdi></a>})}
      {p.phone&&<a href={'tel:'+p.phone}><Phone/><span>{t('Their phone')}</span><bdi>{p.phone}</bdi></a>}
      {p.myHospital&&<a href={'tel:'+p.myHospital.phone}><Building2/><span dir="auto">{p.myHospital.name}</span><bdi>{p.myHospital.phone}</bdi></a>}
      {p.hospitalFileNo&&<span className="file"><ClipboardList/><span>{t('File number')}</span><bdi>{p.hospitalFileNo}</bdi></span>}
    </div>}
    {p.notes&&<p dir="auto">{p.notes}</p>}
    <footer>{t('Written by the person. Check it.')} {p.checkedAt?t('Last checked')+' '+since(p.checkedAt,now):t('Date not known')}</footer>
  </article>
}

const asks:[Ask,string,typeof Smile][]=[['awake','Awake',Smile],['breathing','Breathing',Wind],['bleeding','Heavy bleeding',Droplets]]
const yes:{v:YesNo;text:string}[]=[{v:'yes',text:'Yes'},{v:'no',text:'No'},{v:'unsure',text:'Not sure'}]
export function Condition({a,change,disabled}:{a?:Answers;change?:(k:Ask,v:YesNo)=>void;disabled?:boolean}){
  const [edit,set]=useState<Ask>()
  if(!a&&!change)return null
  return <div className="condition">{asks.map(([k,name,Icon])=>{
    const v=a?.[k],state=!v?'':bad(k,v)?'help':v==='unsure'?'warn':'safe'
    const body=<><Icon/><b>{t(name)}</b><span>{v?yesNoIcon(v):null}{v?t(yes.find(y=>y.v===v)!.text):t('Not asked')}</span></>
    return change?<button key={k} type="button" className={'answer '+state} aria-expanded={edit===k} onClick={()=>set(edit===k?undefined:k)}>{body}</button>:<div key={k} className={'answer '+state}>{body}</div>
  })}
  {edit&&change&&<Choice label={t(asks.find(x=>x[0]===edit)![1])} disabled={disabled} value={a?.[edit]} options={yes.map(y=>({v:y.v,text:t(y.text),icon:yesNoIcon(y.v)}))} change={v=>{change(edit,v);set(undefined)}}/>}
  </div>
}

const actors:Record<Actor,[typeof User,string]>={zimma:[Siren,'Zimma'],control:[Headset,'Control room'],crew:[Ambulance,'Ambulance crew'],hospital:[Building2,'Hospital'],person:[User,'The person']}
export function Timeline({e}:{e:Emergency}){
  const [all,show]=useState(false)
  const list=[...e.log].sort((a,b)=>b.at.localeCompare(a.at))
  if(!list.length)return <p>{t('No updates yet.')}</p>
  return <><ol className="acts">{list.slice(0,all?undefined:3).map((l,i)=>{const [Icon,name]=actors[actor(l.who,l.text)];return <li key={l.at+i}>
    <i title={t(name)}><Icon/><span className="sr">{t(name)}</span></i><span dir="auto">{tServer(l.text)}<small>{l.who!=='Zimma'&&<bdi>{demoLike(l.who)}</bdi>}{l.who!=='Zimma'&&' · '}<bdi>{clock(l.at)}</bdi>{list[i+1]&&Date.parse(l.at)-Date.parse(list[i+1].at)>=60000&&<> · +{t('{n} min',{n:Math.round((Date.parse(l.at)-Date.parse(list[i+1].at))/60000)})}</>}</small></span></li>})}</ol>
    {list.length>3&&<button type="button" onClick={()=>show(!all)}>{all?t('Show less'):t('Show all {n}',{n:list.length})}</button>}</>
}
const demoLike=(who:string)=>/hospital/i.test(who)?demoName(who):who
