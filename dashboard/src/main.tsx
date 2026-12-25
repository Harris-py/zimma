// First, so the css of each screen comes after the shared base.
import './styles.css'
import './visual.css'
import './theme.css'
import './shell.css'
import './control.css'
import './crew.css'
import './connect.css'
import {Suspense,useEffect,useState,useRef} from 'react'
import {again} from './again'
import {createRoot} from 'react-dom/client'
import {Brain, Cable, LogOut, Map as MapIcon, WifiOff, X, Ambulance, Hospital as Clinic, Headset} from 'lucide-react'
import type {State} from '../../shared/types'
import {api, Expired, ApiError, key, errorText, type Session,type Body} from './api'
import {Brand,Demo,Context,LangButton,Signal} from './ui'
import {useNotices,Toasts,BellMenu} from './notify'
import {news} from './visual'
import {t,tServer,useLang} from './strings'
import {hm,since,demoName,words} from './model'
import Login from './Login'
import {SharedMap,Family,Locate,Join} from './Public'
import Control from './Control'
import Crew from './Crew'

// Loaded only for the role that needs it, so a phone page stays small.
const Hospital=again(()=>import('./Hospital')),Signals=again(()=>import('./Signals')),Overseer=again(()=>import('./Overseer'))
function Workspace({session,logout}:{session:Session;logout:(reason?:string)=>void}){
  const {token,me}=session
  const [s,setState]=useState<State>()
  const [last,setLast]=useState<number>()
  const [offline,disconnect]=useState(false)
  const [streamDown,setStreamDown]=useState(false)
  const [now,tick]=useState(Date.now)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [view,show]=useState<'desk'|'connections'|'ai'>('desk')
  const {recent,toasts,unread,add,close,read}=useNotices()
  const before=useRef<State>(undefined)
  const [open,aim]=useState<{id:string;n:number}>()
  const [missing,miss]=useState<string[]>([])
  const refresh=useRef(async()=>{})
  const sending=useRef(false)
  useEffect(()=>{
    let active=true,running=false,again=false,asked=0,shown=0
    // Numbered requests, so a slow old reply never replaces a newer one.
    async function fetchState(){
      const n=++asked
      try{
        const data=await api.call<State>('/state',token)
        if(active&&n>shown){shown=n;add(news(before.current,data));before.current=data;setState(data);setLast(Date.now());disconnect(false)}
      }catch(e){if(active&&n>shown){if(e instanceof Expired)logout(errorText(e));else disconnect(true)}}
    }
    async function load(){
      if(!active)return
      if(running){again=true;return}
      running=true
      do{again=false;await fetchState()}while(again&&active)
      running=false
    }
    refresh.current=fetchState
    const lost=()=>disconnect(true)
    const stop=api.listen(token,load,()=>setStreamDown(true),()=>{setStreamDown(false);void load()})
    void load()
    const poll=setInterval(load,10000),timer=setInterval(()=>tick(Date.now()),1000)
    window.addEventListener('offline',lost);window.addEventListener('online',load)
    return ()=>{active=false;stop();clearInterval(poll);clearInterval(timer);window.removeEventListener('offline',lost);window.removeEventListener('online',load)}
  },[token,logout,add])
  async function send(path:string,body:Body={},method='POST'){
    if(sending.current)return
    sending.current=true;setBusy(true);setError('')
    try{
      const result=await api.call<{result?:string}>(path,token,method==='GET'?undefined:body,method)
      if(result.result&&['busy','closed','taken','unavailable'].includes(result.result))setError(t('Server reply: {x}. Check the latest record.',{x:words(result.result)}))
      return result
    }catch(e){if(e instanceof Expired)logout(errorText(e));else setError(errorText(e))}
    // Buttons stay disabled until the screen shows what the server now says.
    finally{await refresh.current();sending.current=false;setBusy(false)}
  }
  // Newer calls. An older server answers 404 "Not found.": hide that part and stay quiet.
  async function soft(path:string,body:Body|FormData={},method='POST'){
    const feature=path.split('/').at(-1)!,quiet=feature==='seen'
    if(!quiet){if(sending.current)return;sending.current=true;setBusy(true);setError('')}
    try{return await(body instanceof FormData?api.upload(path,token,body):api.call(path,token,body,method))??{}}
    catch(e){
      if(e instanceof Expired)logout(errorText(e))
      else if(e instanceof ApiError&&e.status===404&&e.message==='Not found.')miss(old=>[...old,...(quiet?['seen','ring','prompts','answers']:[feature])])
      else if(!quiet)setError(errorText(e))
    }finally{if(!quiet){await refresh.current();sending.current=false;setBusy(false)}}
  }
  const go=(id:string)=>{show('desk');aim(old=>({id,n:(old?.n??0)+1}))}
  const role=me.role
  const RoleIcon=role==='ambulance'?Ambulance:role==='hospital'?Clinic:role==='signals'?Signal:Headset
  const stale=!!last&&now-last>25000
  const warning=offline||streamDown||stale
  return <div className={'workspace '+me.role}>
    <header>
      <Brand/><span className="account"><RoleIcon/><span>{me.role==='hospital'?demoName(me.label):t(me.label)}</span></span>
      {me.role==='control'&&<nav className="views" aria-label={t('Control room pages')}>{(['desk','connections','ai'] as const).map(v=><button key={v} aria-current={view===v?'page':undefined} aria-pressed={view===v} onClick={()=>show(v)}>{v==='desk'?<MapIcon/>:v==='connections'?<Cable/>:<Brain/>}{v==='desk'?t('Live desk'):v==='connections'?t('Connections'):t('AI')}</button>)}</nav>}
      <div className="grow"/><Demo/>
      <span className={'badge live '+(warning?'warn':'safe')}>{warning?<WifiOff/>:<i/>}<span>{warning?t('Reconnecting'):t('Live')}</span></span>
      <time>{hm(now)}</time>
      <LangButton/><BellMenu recent={recent} unread={unread} read={read} open={go}/>
      <button className="quiet" title={t('Sign out')} aria-label={t('Sign out')} onClick={()=>logout()}><LogOut className="flip"/></button>
    </header>
    {warning&&<div className="strip" role="status"><WifiOff/>{offline?t('Connection lost.'):stale?t('No new data.'):t('Live updates interrupted.')} {last?t('Data from {x}.',{x:since(new Date(last).toISOString(),now)}):t('Waiting for data.')}<button onClick={()=>refresh.current()}>{t('Retry')}</button></div>}
    {error&&<div className="strip alert" role="alert">{tServer(error)}<button onClick={()=>setError('')} aria-label={t('Close')}><X/></button></div>}
    {s?<Context.Provider value={{s,send,soft,has:f=>!missing.includes(f),open,busy,token,now:Date.parse(s.now)+Math.max(0,now-(last??now))}}>
      <Suspense fallback={<div className="empty">{t('Loading records…')}</div>}>{role==='control'?<Control view={view}/>:role==='ambulance'?<Crew/>:role==='signals'?<Signals/>:role==='overseer'?<Overseer/>:<Hospital/>}</Suspense>
    </Context.Provider>:<div className="empty">{offline?t('Waiting for the server…'):t('Loading records…')}</div>}
    <Toasts toasts={toasts} close={close} open={go}/>
  </div>
}

function App(){
  useLang()
  const [session,set]=useState<Session|null>(()=>JSON.parse(sessionStorage.getItem(key)??'null'))
  const [message,setMessage]=useState('')
  const [logout]=useState(()=>(reason='')=>{sessionStorage.removeItem(key);set(null);setMessage(reason)})
  return session?<Workspace session={session} logout={logout}/>:<Login message={message} onLogin={v=>{sessionStorage.setItem(key,JSON.stringify(v));set(v)}}/>
}
const query=new URLSearchParams(location.search),share=query.get('share'),family=query.get('family'),locate=query.get('locate'),join=query.has('join')
createRoot(document.getElementById('root')!).render(share!==null?<SharedMap token={share}/>:family!==null?<Family token={family}/>:locate!==null?<Locate token={locate}/>:join?<Join/>:<App/>)
