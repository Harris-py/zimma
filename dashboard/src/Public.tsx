// Pages opened from a link, with no sign in.
import {t,lang,useLang} from './strings'
import {Suspense,useEffect,useState} from 'react'
import {again} from './again'
import {Ambulance,Building2,Check,MapPin,MapPinCheck,Navigation,Download,Link2,RotateCw,Send,Smartphone,Unlink,WifiOff} from 'lucide-react'
import type {Emergency,Hospital,Point,Status,Unit} from '../../shared/types'
import {api,ApiError,errorText} from './api'
import {Brand,Demo,Empty,Shape,LangButton} from './ui'
import Qr from './Qr'
import {useGet} from './useGet'
import {center,demoName,kinds,since,statuses} from './model'

const Lahore=again(()=>import('./Lahore'))
const PinMap=again(()=>import('./PinMap'))
const ended=(status?:number)=>status===404||status===410||status===401
function useNow(){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{const t=setInterval(()=>tick(Date.now()),1000);return ()=>clearInterval(t)},[])
  return now
}

type Shared={now:string;emergencies:Pick<Emergency,'code'|'kind'|'status'|'lat'|'lng'>[];units:Pick<Unit,'label'|'service'|'lat'|'lng'|'busy'>[];hospitals:Hospital[]}
export function SharedMap({token}:{token:string}){
  const {data,at,error,status,reload}=useGet<Shared>('/share/'+encodeURIComponent(token))
  useLang()
  const now=useNow()
  const [chosen,select]=useState('')
  if(ended(status))return <main className="public stack"><Brand/><Empty>{t('This shared link has ended. Ask the control room for a new one.')}</Empty><Demo/></main>
  const calls:Emergency[]=(data?.emergencies??[]).map(e=>({...e,id:e.code,at:data!.now,locationAt:data!.now,exact:false,sim:true,demo:true,source:'app',people:1,reports:1,suspect:false,needsHuman:false,media:[],log:[],volunteers:0}))
  const units:Unit[]=(data?.units??[]).map(u=>({...u,id:u.label,kind:'ambulance',onDuty:true,sim:true,seenAt:data!.now}))
  return <div className="workspace shared">
    <header><Brand/><span className="account">{t('Shared live map · view only')}</span><div className="grow"/><LangButton/><Demo/><span className={'badge live '+(error||!data?'warn':'safe')}>{!error&&data&&<i/>}<span>{error?t('Reconnecting'):data?t('Live'):t('Loading…')}</span></span></header>
    {error&&<div className="strip" role="status"><WifiOff/>{error} {at?t('Data from {x}.',{x:since(new Date(at).toISOString(),now)}):t('Waiting for data.')}<button onClick={reload}>{t('Retry')}</button></div>}
    {data?<div className="ops shared-ops show-queue">
      <Suspense fallback={<Empty>{t('Loading Lahore map…')}</Empty>}><Lahore lang={lang()} emergencies={calls} units={units} hospitals={data.hospitals} selected={calls.find(e=>e.id===chosen)} select={select} picking={false} pick={()=>{}} padLeft={innerWidth>880&&lang()!=='ur'?384:0} padRight={innerWidth>880&&lang()==='ur'?384:0}/></Suspense>
      <aside className="panel queue" aria-label={t('Emergencies')}>
        <div className="pane-top"><h2>{t('Emergencies')} <span className="count">{calls.length}</span></h2><small>{t('Places are approximate.')} · {t('Units free')}: {data.units.filter(u=>!u.busy).length}</small></div>
        <div className="scroll">{calls.length?calls.map(e=><button key={e.id} className="ticket" aria-current={chosen===e.id} onClick={()=>select(e.id)}><Shape status={e.status} kind={e.kind} size={38}/>
          <span className="grow"><b>{t(kinds[e.kind])}</b><span className="says"><span>{t(statuses[e.status])}</span><bdi>{e.code}</bdi></span></span></button>):<div className="calm"><i className="disc"><Check/></i><b>{t('No emergencies right now')}</b></div>}</div>
      </aside>
    </div>:<Empty>{error?t('Waiting for the server…'):t('Loading Lahore map…')}</Empty>}
  </div>
}

type FamilyData={status:Status;handedOver?:boolean;updatedAt:string;code:string;unit?:{label:string;etaMin:number};hospital?:{name:string;lat:number;lng:number}}
const words:Record<Status,[string,string]>={
  checking:['Checking if help is needed','پتا کیا جا رہا ہے کہ مدد چاہیے یا نہیں'],
  open:['Waiting for an ambulance','ایمبولینس کا انتظار ہے'],
  assigned:['An ambulance is on the way','ایمبولینس راستے میں ہے'],
  on_scene:['The ambulance has arrived','ایمبولینس پہنچ گئی ہے'],
  to_hospital:['On the way to hospital','ہسپتال لے جایا جا رہا ہے'],
  closed:['This request is closed','یہ درخواست بند ہو چکی ہے'],
  false_alarm:['Closed as a false alarm','غلط الارم کے طور پر بند کیا گیا']
}
const Both=({en,ur}:{en:string;ur:string})=><span className="both"><span lang="en" dir="ltr">{en}</span><span lang="ur" dir="rtl">{ur}</span></span>

export function Family({token}:{token:string}){
  const path='/family/'+encodeURIComponent(token)
  const {data,at,error,status,reload}=useGet<FamilyData>(path,undefined,7000)
  const now=useNow()
  const memory='zimma.safe.'+token
  const [step,set]=useState<'idle'|'confirm'|'sending'|'sent'>(()=>sessionStorage.getItem(memory)?'sent':'idle')
  const [failed,fail]=useState('')
  async function safe(){
    set('sending');fail('')
    try{await api.call(path+'/safe',undefined,{});sessionStorage.setItem(memory,'1');set('sent');void reload()}
    catch(e){fail(errorText(e));set('confirm')}
  }
  if(ended(status))return <Ended/>
  const over=data&&['closed','false_alarm'].includes(data.status)
  const at2=data?{checking:0,open:0,assigned:1,on_scene:2,to_hospital:3,closed:4,false_alarm:4}[data.status]:0
  return <main className="public">
    <div className="public-head"><Brand/><small>{data?.code}</small></div>
    {error&&<div className="strip" role="status"><WifiOff/><Both en={'Connection lost.'+(at?' This is from '+since(new Date(at).toISOString(),now)+'.':'')} ur="رابطہ نہیں ہو رہا۔ یہ خبر پرانی ہو سکتی ہے۔"/><button onClick={reload}><Both en="Retry" ur="دوبارہ کوشش"/></button></div>}
    {!data?<div className="public-main"><p><Both en="Loading…" ur="انتظار کریں…"/></p></div>:<>
      <section className="public-main" aria-live="polite">
        <h1>{data.status==='closed'&&data.handedOver?<Both en="They are at the hospital" ur="وہ ہسپتال پہنچ گئے ہیں"/>:<Both en={words[data.status][0]} ur={words[data.status][1]}/>}</h1>
        {data.unit&&data.status==='assigned'&&<div className="eta"><strong>{data.unit.etaMin}</strong><Both en="minutes (estimate)" ur="منٹ (اندازہ)"/></div>}
        {data.status!=='false_alarm'&&<ol className="journey" aria-label="Journey">{([[Send,'Sent','بھیج دیا'],[Ambulance,'Ambulance','ایمبولینس'],[MapPinCheck,'Arrived','پہنچ گئی'],[Building2,'Hospital','ہسپتال']] as const).map(([Icon,en,ur],n)=>
          <li key={en} className={at2>n||at2===n&&n===0?'done':at2===n?'now':'next'}><i><Icon/></i><b>{en}</b><b lang="ur" dir="rtl">{ur}</b></li>)}</ol>}
      </section>
      {(data.unit&&!over||data.hospital)&&<section className="going">
        {data.unit&&!over&&<div><i className="disc"><Ambulance/></i><span><b dir="auto">{data.unit.label}</b><small><Both en="Ambulance" ur="ایمبولینس"/></small></span></div>}
        {data.hospital&&<div><i className="disc yes"><Building2/></i><span><b dir="auto">{demoName(data.hospital.name)}</b><small><Both en="Hospital" ur="ہسپتال"/></small></span></div>}
      </section>}
      {data.hospital&&<a className="button big" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/dir/?api=1&destination='+(data.hospital.lat??center.lat)+','+(data.hospital.lng??center.lng)}><Navigation/><Both en="Directions" ur="راستہ دیکھیں"/></a>}
      {at2<2&&<section className="public-foot">
        {step==='sent'?<p className="notice safe" role="status"><Check/><Both en="Sent. The control room will phone to confirm." ur="پیغام بھیج دیا گیا۔ کنٹرول روم تصدیق کے لیے فون کرے گا۔"/></p>:<>
          {step==='idle'?<button className="go huge" onClick={()=>set('confirm')}><Both en="They are safe" ur="وہ خیریت سے ہیں"/></button>:<>
            <button className="go huge" disabled={step==='sending'} onClick={safe}><Both en={step==='sending'?'Sending…':'Yes, tell the control room'} ur="جی ہاں، کنٹرول روم کو بتائیں"/></button>
            <button disabled={step==='sending'} onClick={()=>set('idle')}><Both en="Go back" ur="واپس"/></button>
          </>}
          <p><Both en="The control room will phone first. Help is not cancelled until then." ur="کنٹرول روم پہلے فون کرے گا۔ تب تک مدد منسوخ نہیں ہوگی۔"/></p>
        </>}
        {failed&&<p className="alert" role="alert">{failed} <span lang="ur" dir="rtl">پیغام نہیں گیا۔ دوبارہ کوشش کریں۔</span></p>}
      </section>}
    </>}
    <Foot/>
  </main>
}
const Foot=()=><small className="public-demo"><Both en="Demo data. Not real availability." ur="یہ نمائشی ڈیٹا ہے۔"/></small>
const Ended=()=><main className="public"><div className="public-head"><Brand/></div><div className="public-main"><i className="disc"><Unlink/></i><h1><Both en="This link has ended." ur="یہ لنک ختم ہو چکا ہے۔"/></h1></div><Foot/></main>

// The caller opens this from a text message or a QR code. One tap sends the place, and nothing else.
export function Locate({token}:{token:string}){
  const path='/locate/'+encodeURIComponent(token)
  const {data,error,status,reload}=useGet<{code:string;expiresAt:string}>(path,undefined,20000)
  // Browsers give the location only on https or on this computer.
  const [auto,setAuto]=useState(()=>isSecureContext&&'geolocation' in navigator)
  const [point,move]=useState<Point>()
  const [step,set]=useState<'idle'|'finding'|'sending'|'sent'>('idle')
  const [failed,fail]=useState<[string,string]>()
  const [gone,end]=useState(false)
  async function send(p:Point&{accuracyM?:number}){
    set('sending');fail(undefined)
    try{await api.call(path,undefined,{lat:p.lat,lng:p.lng,...(p.accuracyM?{accuracyM:p.accuracyM}:{}),at:new Date().toISOString()});set('sent')}
    catch(e){if(e instanceof ApiError&&ended(e.status))end(true);else fail(['Not sent. Try again.','نہیں گئی۔ دوبارہ کوشش کریں۔']);set('idle')}
  }
  function find(){
    set('finding');fail(undefined)
    navigator.geolocation.getCurrentPosition(p=>void send({lat:p.coords.latitude,lng:p.coords.longitude,accuracyM:p.coords.accuracy}),()=>{
      fail(['Your phone did not give the location. Put the pin where you are.','فون نے لوکیشن نہیں دی۔ پِن وہاں رکھیں جہاں آپ ہیں۔']);setAuto(false);set('idle')
    },{enableHighAccuracy:true,timeout:15000,maximumAge:0})
  }
  if(ended(status)||gone)return <Ended/>
  const busy=step==='finding'||step==='sending'
  return <main className={'public locate'+(auto||step==='sent'?'':' with-map')}>
    <div className="public-head"><Brand/><small>{data?.code}</small></div>
    {step==='sent'?<div className="public-main" role="status"><i className="disc yes"><Check/></i><h1><Both en="Location sent" ur="لوکیشن چلی گئی"/></h1>
        <p><Both en="The control room can see it now. Keep your phone near you." ur="کنٹرول روم اب دیکھ سکتا ہے۔ فون اپنے پاس رکھیں۔"/></p>
        <button className="big" onClick={()=>set('idle')}><RotateCw/><Both en="I moved. Send again" ur="جگہ بدل گئی۔ دوبارہ بھیجیں"/></button></div>
      :<>{auto?<div className="public-main"><i className="disc"><MapPin/></i><h1><Both en="Where are you?" ur="آپ کہاں ہیں؟"/></h1></div>
          :<><h1><Both en="Put the pin where you are" ur="پِن وہاں رکھیں جہاں آپ ہیں"/></h1><Suspense fallback={<div className="pin-map"/>}><PinMap change={move}/></Suspense></>}
        {error&&!data&&<p className="notice warn" role="status"><WifiOff/><Both en="No connection. Try again." ur="رابطہ نہیں ہے۔ دوبارہ کوشش کریں۔"/><button onClick={reload}><RotateCw/><span className="sr">Retry</span></button></p>}
        {failed&&<p className="notice warn" role="alert"><Both en={failed[0]} ur={failed[1]}/></p>}
        <button className="primary huge" disabled={busy||!auto&&!point} onClick={()=>auto?find():point&&void send(point)}><Navigation/><Both en={busy?'Sending…':'Send my location'} ur={busy?'جا رہی ہے…':'میری لوکیشن بھیجیں'}/></button>
        {auto&&<button onClick={()=>setAuto(false)} disabled={busy}><MapPin/><Both en="Choose on the map" ur="نقشے پر چنیں"/></button>}</>}
    <small className="public-note"><Both en="This only sends your place to the control room." ur="اس سے صرف آپ کی جگہ کنٹرول روم کو جاتی ہے۔"/></small>
    <Foot/>
  </main>
}

// On the laptop: a code to scan. On the phone: get the app, then connect it to this demo. Nothing has to be typed.
export function Join(){
  const {data,error,reload}=useGet<{url?:string;apk?:number}>('/join',undefined,10000)
  const agent=navigator.userAgent,android=/Android/i.test(agent),iphone=/iPhone|iPad/i.test(agent)
  const link='zimma://connect?server='+encodeURIComponent(android||iphone?location.origin:data?.url??'')
  return <main className="public join">
    <div className="public-head"><Brand/></div>
    <div className="public-main">
      <h1><Both en="Add a phone" ur="فون شامل کریں"/></h1>
      {error&&!data?<p className="notice warn" role="status"><WifiOff/><Both en="No connection. Try again." ur="رابطہ نہیں ہے۔ دوبارہ کوشش کریں۔"/><button onClick={reload}><RotateCw/><span className="sr">Retry</span></button></p>
      :android?<>
        {data?.apk?<a className="button huge" href="/zimma.apk" download><Download/><Both en={'1. Get Zimma ('+Math.round(data.apk/1e6)+' MB)'} ur="1۔ ذمہ ڈاؤن لوڈ کریں"/></a>:data&&<p className="notice warn"><Both en="The app file is not on this computer. Ask the team." ur="ایپ کی فائل اس کمپیوٹر پر نہیں ہے۔ ٹیم سے پوچھیں۔"/></p>}
        <p><Both en="Open the file and allow the install. Android warns you because it is not from the Play Store." ur="فائل کھولیں اور انسٹال کی اجازت دیں۔ یہ Play Store سے نہیں، اس لیے اینڈرائیڈ خبردار کرتا ہے۔"/></p>
        <a className="button primary huge" href={link}><Link2/><Both en="2. Connect this phone" ur="2۔ یہ فون جوڑیں"/></a></>
      :iphone?<p className="notice"><Smartphone/><Both en="The iPhone app cannot be installed from here yet. Ask the team to show it on their phone." ur="آئی فون ایپ ابھی یہاں سے انسٹال نہیں ہوتی۔ ٹیم سے کہیں کہ اپنے فون پر دکھائے۔"/></p>
      :data&&(data.url?<><div className="join-code"><Qr text={data.url+'/?join'}/></div>
        <p><Both en="Put the phone on the same Wi-Fi or hotspot as this computer. Then scan this with its camera." ur="فون کو اسی وائی فائی یا ہاٹ سپاٹ پر لائیں۔ پھر کیمرے سے یہ کوڈ سکین کریں۔"/></p><small dir="ltr">{data.url}/?join</small></>
        :<p className="notice warn"><WifiOff/><Both en="This computer is not on Wi-Fi. Join a Wi-Fi or a phone hotspot first." ur="یہ کمپیوٹر وائی فائی پر نہیں ہے۔ پہلے وائی فائی یا ہاٹ سپاٹ سے جوڑیں۔"/></p>)}
    </div>
    <Foot/>
  </main>
}
