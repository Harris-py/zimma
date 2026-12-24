import {useCallback,useEffect,useRef,useState} from 'react'
import {Bell,MessageSquareText,Building2,Check,Lightbulb,MessageCircleQuestion,Siren,Droplet,X} from 'lucide-react'
import type {Kind} from '../../shared/types'
import {kinds,placeName,since} from './model'
import {Shape} from './ui'
import {t} from './strings'

export type Notice={id:string;type:'emergency'|'sms'|'request'|'yes'|'advice'|'reply'|'blood';title:string;vars?:Record<string,string|number>;text?:string;ur?:string;kind?:Kind;open?:string}
type Kept=Notice&{at:number}
const icons={emergency:Siren,sms:MessageSquareText,request:Building2,yes:Check,advice:Lightbulb,reply:MessageCircleQuestion,blood:Droplet}
const Icon=({n}:{n:Notice})=>{const I=icons[n.type];return n.type==='emergency'&&n.kind?<Shape status="open" kind={n.kind} size={34}/>:<i className={'note-icon '+n.type}><I/></i>}
const body=(n:Notice)=>[n.kind&&t(kinds[n.kind]),n.text&&placeName({en:n.text,ur:n.ur})].filter(Boolean).join(' · ')
const LIFE=8000,SHOWN=3

export function useNotices(){
  const [recent,keep]=useState<Kept[]>([])
  const [toasts,show]=useState<Kept[]>([])
  const [unread,count]=useState(0)
  const add=useCallback((list:Notice[])=>{
    if(!list.length)return
    const fresh=list.map(n=>({...n,at:Date.now()}))
    keep(old=>[...fresh.toReversed(),...old].slice(0,30));show(old=>[...old.filter(o=>!fresh.some(f=>f.id===o.id)),...fresh].slice(-12));count(n=>n+fresh.length)
  },[])
  const close=useCallback((id:string)=>show(old=>old.filter(n=>n.id!==id)),[])
  return {recent,toasts,unread,add,close,read:useCallback(()=>count(0),[])}
}

export function Toasts({toasts,close,open}:{toasts:Kept[];close:(id:string)=>void;open:(id:string)=>void}){
  const [paused,pause]=useState(false)
  const left=useRef(new Map<string,number>())
  useEffect(()=>{
    if(paused||!toasts.length)return
    const timer=setInterval(()=>{
      for(const n of toasts){
        const v=(left.current.get(n.id)??LIFE)-500
        left.current.set(n.id,v)
        if(v<=0){left.current.delete(n.id);close(n.id)}
      }
    },500)
    return ()=>clearInterval(timer)
  },[paused,toasts,close])
  const shown=toasts.slice(-SHOWN),rest=toasts.length-shown.length,last=toasts.at(-1)
  return <>
    {/* Always on the page, so a screen reader hears each new line. */}
    <div className="sr" role="status" aria-live="polite">{last&&t(last.title,last.vars)+'. '+body(last)}</div>
    <div className={'toasts'+(paused?' paused':'')} onMouseEnter={()=>pause(true)} onMouseLeave={()=>pause(false)} onFocus={()=>pause(true)} onBlur={()=>pause(false)}>
      {rest>0&&<small className="more-toasts">{t('+{n} more under the bell',{n:rest})}</small>}
      {shown.map(n=><article key={n.id} className="toast"><Icon n={n}/><div><b>{t(n.title,n.vars)}</b><span dir="auto">{body(n)}</span></div>
        {n.open&&<button onClick={()=>{open(n.open!);close(n.id);pause(false)}}>{t('Open')}</button>}
        <button className="tiny" aria-label={t('Close')} onClick={()=>{close(n.id);pause(false)}}><X/></button><i className="life"/></article>)}
    </div>
  </>
}

export function BellMenu({recent,unread,read,open}:{recent:Kept[];unread:number;read:()=>void;open:(id:string)=>void}){
  const [shown,show]=useState(false)
  const box=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!shown)return
    const out=(e:Event)=>{if(e instanceof KeyboardEvent?e.key==='Escape':!box.current?.contains(e.target as Node))show(false)}
    document.addEventListener('pointerdown',out);document.addEventListener('keydown',out)
    return ()=>{document.removeEventListener('pointerdown',out);document.removeEventListener('keydown',out)}
  },[shown])
  return <div className="bell" ref={box}>
    <button aria-expanded={shown} aria-label={unread?t('{n} new notifications',{n:unread}):t('Notifications')} title={t('Notifications')} onClick={()=>{show(!shown);read()}}><Bell/>{unread>0&&<b>{unread>9?'9+':unread}</b>}</button>
    {shown&&<div className="bell-list" role="dialog" aria-label={t('Notifications')}>
      <h3>{t('Notifications')}</h3>
      {recent.length?recent.map(n=><button key={n.id+n.at} disabled={!n.open} onClick={()=>{open(n.open!);show(false)}}><Icon n={n}/><span><b>{t(n.title,n.vars)}</b><span dir="auto">{body(n)}</span><small>{since(new Date(n.at).toISOString())}</small></span></button>):<p>{t('Nothing new yet')}</p>}
    </div>}
  </div>
}
