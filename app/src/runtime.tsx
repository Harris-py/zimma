import {createContext,useContext,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {AppState,Alert,Vibration} from 'react-native'
import * as Location from 'expo-location'
import * as Secure from 'expo-secure-store'
import {randomUUID} from 'expo-crypto'
import {Accelerometer,Gyroscope} from 'expo-sensors'
import {activateKeepAwakeAsync,deactivateKeepAwake} from 'expo-keep-awake'
import {fetch as streamFetch} from 'expo/fetch'
import {createReport,distance,fromGuard,validFix,type Fix,closed} from './domain'
import {fixOf,locationKey,notify} from './device'
import {detect,motionAllowed,type Motion,type Mode,type Sample} from './motion'
import type {Session} from './session'
import {battery} from './signals'
import {configure,guard,take} from './guard'
import {say,type Lang} from './words'
import {getBatteryLevelAsync} from 'expo-battery'

// Sensor readings change many times a second. Only the screen that draws them listens, so the rest of the app stays fast.
type Live={graph:Sample[];motion:Motion}
let live:Live={graph:[],motion:{}}
const listeners=new Set<()=>void>()
const listen=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f)}}
const put=(v:Live)=>{live=v;listeners.forEach(f=>f())}
export const useReadings=()=>useSyncExternalStore(listen,()=>live)

function useConnection(s:Session,active:boolean){
 const token=s.api.token,base=s.data.base
 useEffect(()=>{
   if(!active)return
   s.refresh();s.flush()
   const timer=setInterval(()=>s.refresh(),10000)
   return ()=>clearInterval(timer)
 },[active,s,base])
 useEffect(()=>{
  if(!token||!active)return
  let done=false,retry:ReturnType<typeof setTimeout>,controller:AbortController,due:ReturnType<typeof setTimeout>|undefined
  // The server tells every phone about every change. With an open emergency, read only that one. Otherwise every 5 seconds is enough.
  const changed=()=>{
   if(s.data.pending?.id)s.poll()
   else if(s.data.pending)s.refresh()
   else due??=setTimeout(()=>{due=undefined;s.refresh()},5000)
  }
  async function connect(){
   controller=new AbortController()
   let buffer=''
   try{
    const r=await streamFetch(base+'/api/stream?token='+encodeURIComponent(token),{signal:controller.signal,headers:{Accept:'text/event-stream'}})
    if(!r.ok||!r.body)return
    const reader=r.body.getReader(),decoder=new TextDecoder()
    while(!done){
     const chunk=await reader.read()
     if(chunk.done)break
     buffer+=decoder.decode(chunk.value,{stream:true})
     const lines=buffer.split('\n')
     buffer=lines.pop()??''
     if(lines.some(l=>l.startsWith('data:')))changed()
    }
   }catch{/* polling continues */}finally{if(!done)retry=setTimeout(connect,3500)}
  }
  connect()
  return ()=>{done=true;controller.abort();clearTimeout(retry);clearTimeout(due)}
 },[token,base,s,active])
 // Rings and question cards must show within seconds, so ask more often while help is on its way.
 const id=s.data.pending?.id,over=!!s.data.last&&closed(s.data.last)
 useEffect(()=>{
  if(!active||!id||over)return
  const timer=setInterval(()=>s.poll(),3000)
  return ()=>clearInterval(timer)
 },[active,id,over,s])
 const status=s.data.last?.status
 const prev=useRef(status)
 useEffect(()=>{
   if(s.data.access?.[1]&&prev.current!==status&&status&&['assigned','on_scene','to_hospital','closed'].includes(status)){
    notify(say(s.data.lang)(({assigned:'Ambulance assigned',on_scene:'Crew arrived',to_hospital:'On the way to hospital',closed:'Emergency closed'} as const)[status as 'closed'])).catch(()=>{})
   }
   prev.current=status
 },[status])
}

// A new emergency in the family: a buzz and a note, once, whatever screen is open.
function useFamily(s:Session){
 const told=useRef(new Set<string>()),open=(s.state?.family??[]).filter(e=>e.status!=='closed'),key=open.map(e=>e.id).join()
 useEffect(()=>{for(const e of open)if(!told.current.has(e.id)){
  told.current.add(e.id);Vibration.vibrate([0,500,200,500])
  const t=say(s.data.lang);notify(t('{name} needs help',{name:e.name||t('Someone in your family')})).catch(()=>{})
 }},[key])
}

export function useRuntime(s:Session,erase:()=>Promise<void>){
 useSyncExternalStore(s.subscribe,s.snapshot)
 const [active,setActive]=useState(AppState.currentState==='active')
 const [fix,setFix]=useState<Fix>()
 const [location,setLocation]=useState('Finding location')
 const [cycle,recheck]=useState(0)
 const mode:Mode=s.data.mode??'vehicle',choose=(m:Mode)=>{s.save({mode:m})}
 // Kept on the phone, so protection that was on is on again after an emergency or a restart.
 const armed=!!s.data.protect,arm=(on:boolean)=>{s.save({protect:on})},idle=s.idle
 const [recording,record]=useState(false)
 const [watch,setWatch]=useState('Off')
 const latest=useRef<{fix?:Fix;speed?:number}>({})
 const p=s.data.pending,{base,deviceId}=s.data
 useConnection(s,active)
 useFamily(s)
 useEffect(()=>{
  const sub=AppState.addEventListener('change',v=>setActive(v==='active'))
  return ()=>sub.remove()
 },[])
 useEffect(()=>{
  if(!active)return
  let dead=false,sub:Location.LocationSubscription|undefined,stored=0,shown:Fix|undefined,shownAt=0,again:ReturnType<typeof setInterval>|undefined
  async function locate(){
   if(!s.data.access?.[0]||!(await Location.getForegroundPermissionsAsync()).granted){
    if(!dead){setLocation('Location off');setFix(undefined);latest.current={}}
    return
   }
   const point=await Secure.getItemAsync(locationKey).then(v=>v?JSON.parse(v) as Fix:null).catch(()=>null)
   if(dead)return
   if(point&&validFix(point)){setFix(point);latest.current={fix:point};setLocation('Last location')}
   function receive(value:Location.LocationObject){
    if(dead||s.stopped)return
    const point=validFix(fixOf(value))
    if(!point)return
    const speed=value.coords.speed
    latest.current={fix:point,speed:speed!=null&&speed>=0?speed*3.6:undefined}
    setLocation('Location on')
    // Updates to control use the newest reading. The screens follow only a real move, or every 5 seconds.
    if(!shown||Date.now()-shownAt>5000||distance(shown,point)>.003){shown=point;shownAt=Date.now();setFix(point)}
    if(Date.now()-stored>5000){
      stored=Date.now()
      Secure.setItemAsync(locationKey,JSON.stringify(point)).catch(()=>setLocation('Location not saved'))
    }
   }
   const last=await Location.getLastKnownPositionAsync().catch(()=>null)
   if(last&&last.timestamp>Date.parse(latest.current.fix?.locationAt??'1970-01-01')){receive(last);setLocation('Last location')}
   if(dead)return
   sub=await Location.watchPositionAsync({accuracy:Location.Accuracy.High,timeInterval:1000,distanceInterval:0},receive,()=>setLocation('No GPS signal'))
   if(dead)sub.remove()
  }
  locate().catch(()=>{
   if(dead)return
   setLocation('No GPS signal')
   // GPS may be switched on later from the phone's own menu.
   again=setInterval(()=>{Location.hasServicesEnabledAsync().then(on=>{if(on&&!dead){clearInterval(again);recheck(x=>x+1)}}).catch(()=>{})},5000)
  })
  return ()=>{dead=true;clearInterval(again);sub?.remove()}
 },[active,cycle,s.data.access?.[0]])
 const id=p?.id
 useEffect(()=>{
  if(!id||!active||p?.body.kind==='other_person'||!s.data.last||closed(s.data.last))return
  let sent=''
  async function send(){
   const point=latest.current.fix,last=s.data.last
   if(!point||!last||last.id!==id||sent===point.locationAt||Date.parse(point.locationAt)+(s.offset??0)<Date.parse(last.locationAt)-1000)return
   try{
    const level=battery(await getBatteryLevelAsync().catch(()=>-1))
    if(s.data.pending?.id!==id||!s.data.access?.[0])return
    await s.locate({...point,locationAt:new Date(Date.parse(point.locationAt)+(s.offset??0)).toISOString()},level)
    sent=point.locationAt
   }catch{/* tried again with the next reading */}
  }
  send()
  const t=setInterval(send,12000)
  return ()=>clearInterval(t)
 },[id,active,s,s.data.last?.status])
 // The service watches while the app is away. When the app comes back it takes over a question that is still open.
 const near=!!s.data.near,relayKey=s.data.config?.relayKey
 useEffect(()=>{configure({on:armed,busy:!idle,base,deviceId,lang:s.data.lang,near,relayKey})},[armed,idle,base,deviceId,s.data.lang,near,relayKey])
 useEffect(()=>{
  if(!active||!idle)return
  const look=()=>{const q=take();if(q)s.start(fromGuard(q))}
  look()
  if(!guard)return
  const id=setInterval(look,1500)
  return ()=>clearInterval(id)
 },[active,idle,s])
 // Without the service, a locked screen stops motion checks, so keep it on while protection is on.
 const guarding=armed&&active&&idle&&!guard
 useEffect(()=>{
  if(!guarding)return
  activateKeepAwakeAsync('protection').catch(()=>{})
  return ()=>{deactivateKeepAwake('protection').catch(()=>{})}
 },[guarding])
 useEffect(()=>{
  if(!armed||!active||!idle){setWatch(!armed?'Off':'Paused');return}
  let dead=false,m:Motion={},spin=0,last=0,lastSample=0
  const subs:{remove():void}[]=[]
  const rest=s.guard()??0
  setWatch(rest?'Paused':'Starting');put({graph:[],motion:{}})
  async function start(){
   if(!await motionAllowed(Accelerometer))throw Error()
   let gyro=false
   if(dead)return
   if(await motionAllowed(Gyroscope)&&!dead)try{
    Gyroscope.setUpdateInterval(20)
    subs.push(Gyroscope.addListener(v=>{spin=Math.hypot(v.x,v.y,v.z)||0}))
    gyro=true
   }catch{/* drop detection still works without spin */}
   if(dead)return
   Accelerometer.setUpdateInterval(20)
   subs.push(Accelerometer.addListener(v=>{
    if(dead||s.guard()!==0||AppState.currentState!=='active')return
    const {fix:point,speed}=latest.current
    const fresh=point&&Math.abs(Date.now()-Date.parse(point.locationAt))<3500
    const sample={ms:v.timestamp*1000,g:Math.hypot(v.x,v.y,v.z),spin,speed:fresh?speed:undefined}
    lastSample=Date.now()
    m=detect(m,sample,mode)
    if(m.event){
     s.start(createReport(randomUUID(),m.event.kind,point,{sensor:m.event.sensor}))
    }
    if(lastSample-last>=85||m.event){
     put({motion:m,graph:[...live.graph.slice(-89),sample]});last=lastSample
     setWatch(mode==='vehicle'&&sample.speed===undefined?'Waiting for speed':gyro?'On':'On, no gyroscope')
    }
   }))
  }
  let timer:ReturnType<typeof setInterval>|undefined
  const wait=setTimeout(()=>{
  setWatch('Starting')
  start().catch(()=>{if(!dead){arm(false);{const t=say(s.data.lang);Alert.alert(t('Motion unavailable'),t('Check motion access on this phone.'))}}})
  timer=setInterval(()=>{if(Date.now()-lastSample>2500)setWatch('No readings')},3000)
  },rest)
  return ()=>{dead=true;clearTimeout(wait);clearInterval(timer);subs.forEach(x=>x.remove())}
 },[armed,active,mode,idle,s])
 const lang:Lang=s.data.lang??'en'
 const t=useMemo(()=>say(lang),[lang])
 return {s,t,lang,active,fix,location,mode,choose,armed,arm,watch,recording,record,erase,recheck:()=>recheck(x=>x+1)}
}
export const Context=createContext<ReturnType<typeof useRuntime>|null>(null)
export const useApp=()=>useContext(Context)!
