import {useEffect,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Play,Pause,X,ImageOff,Camera} from 'lucide-react'
import type {Photo} from './next'
import {mediaUrl} from './api'
import {hm,since,words} from './model'
import {peaks} from './visual'
import {useDesk} from './ui'
import {t,lang} from './strings'

const names:Record<Photo['kind'],string>={photo_back:'Back camera',photo_front:'Front camera',photo:'Photo',injury:'Injury',voice:'Voice note'}
const label=(m:Photo)=>t(names[m.kind])+(m.bodyPart?' · '+words(m.bodyPart):'')
function Picture({m,token}:{m:Photo;token:string}){
  const [bad,set]=useState(false)
  return bad?<span className="nopic"><ImageOff/>{t('Photo not available')}</span>:<img loading="lazy" src={mediaUrl(m,token)} alt={label(m)+' '+hm(m.at)} onError={()=>set(true)}/>
}
export function Photos({list,picked,pick}:{list:Photo[];picked?:string[];pick?:(id:string)=>void}){
  const {token,now}=useDesk()
  const [at,open]=useState(-1)
  const box=useRef<HTMLDialogElement>(null)
  const shown=list[at]
  useEffect(()=>{if(at>=0&&!box.current?.open)box.current?.showModal()},[at])
  if(!list.length)return null
  const go=(d:number)=>open(i=>(i+d+list.length)%list.length)
  return <>
    <div className={'photos n'+Math.min(list.length,4)}>{list.map((m,i)=><figure key={m.id} className={picked?.includes(m.id)?'picked':''}>
      <button type="button" aria-label={t('Open photo {n} of {all}',{n:i+1,all:list.length})} onClick={()=>open(i)}><Picture m={m} token={token}/></button>
      <figcaption>{pick&&<input type="checkbox" checked={picked?.includes(m.id)??false} onChange={()=>pick(m.id)} aria-label={t('Send this photo')}/>}<span>{label(m)}</span><time>{hm(m.at)}</time></figcaption>
    </figure>)}</div>
    <dialog ref={box} className="viewer" onClose={()=>open(-1)} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}} onKeyDown={e=>{
      const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
      if(step)go(lang()==='ur'?-step:step)
    }}>{shown&&<>
      <header><b>{label(shown)}</b><small>{since(shown.at,now)}</small><span className="grow"/><bdi>{at+1} / {list.length}</bdi><button type="button" autoFocus aria-label={t('Close')} onClick={()=>box.current?.close()}><X/></button></header>
      <div className="stage"><Picture key={shown.id} m={shown} token={token}/>
        {list.length>1&&<><button type="button" className="prev flip" aria-label={t('Previous photo')} onClick={()=>go(-1)}><ChevronLeft/></button><button type="button" className="next flip" aria-label={t('Next photo')} onClick={()=>go(1)}><ChevronRight/></button></>}
      </div></>}
    </dialog>
  </>
}

const BARS=44
export function Voice({m}:{m:Photo}){
  const {token}=useDesk()
  const src=mediaUrl(m,token)
  const audio=useRef<HTMLAudioElement>(null)
  const [bars,draw]=useState<number[]>()
  const [playing,play]=useState(false)
  const [spot,seek]=useState(0)
  const [total,setTotal]=useState(m.seconds??0)
  const [failed,fail]=useState(false)
  useEffect(()=>{
    let on=true
    void (async()=>{
      let ctx:AudioContext|undefined
      try{
        const data=await(await fetch(src)).arrayBuffer()
        ctx=new AudioContext()
        const sound=await ctx.decodeAudioData(data)
        if(on){draw(peaks(sound.getChannelData(0),BARS));setTotal(sound.duration)}
      }catch{/* The bars stay flat. The recording can still play. */}
      finally{void ctx?.close()}
    })()
    return ()=>{on=false}
  },[src])
  const time=(s:number)=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
  const part=total?spot/total:0
  return <div className="voice">
    <audio ref={audio} src={src} preload="metadata" onPlay={()=>play(true)} onPause={()=>play(false)} onEnded={()=>seek(0)} onTimeUpdate={e=>seek(e.currentTarget.currentTime)} onError={()=>fail(true)}/>
    <button type="button" className="primary round" disabled={failed} aria-label={playing?t('Pause'):t('Play voice note')} onClick={()=>{const a=audio.current;if(a)playing?a.pause():a.play().catch(()=>fail(true))}}>{playing?<Pause/>:<Play/>}</button>
    <div className="wave" dir="ltr">{(bars??Array<number>(BARS).fill(.12)).map((v,i)=><i key={i} className={i/BARS<part?'on':''} style={{height:v*100+'%'}}/>)}
      <input type="range" aria-label={t('Position in the voice note')} min={0} max={total||1} step={.1} value={spot} onChange={e=>{const v=Number(e.target.value);seek(v);if(audio.current)audio.current.currentTime=v}}/></div>
    <time>{failed?t('Cannot play'):time(spot||total)}</time>
  </div>
}

const parts=['Head','Arm','Leg','Chest','Back','Other'] as const
// Straight to the camera on a phone. Never needed before leaving.
export function InjuryCamera({id,count}:{id:string;count:number}){
  const {soft,busy}=useDesk()
  const [part,choose]=useState<string>()
  const [note,say]=useState('')
  if(count>=4)return <p>{t('4 photos added. That is the most.')}</p>
  return <div className="stack tight camera">
    <div className="row wrap choices">{parts.map(p=><button type="button" key={p} aria-pressed={part===p} onClick={()=>choose(part===p?undefined:p)}>{t(p)}</button>)}</div>
    <label className={'button snap'+(busy?' off':'')}><Camera/>{t('Photograph the injury')}<input className="sr" type="file" accept="image/jpeg,image/png" capture="environment" disabled={busy} onChange={async e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(!file)return
      if(file.size>8e6){say(t('The photo is too large. Use 8 MB or less.'));return}
      say(t('Sending…'))
      const form=new FormData()
      form.set('kind','injury');form.set('clientId',crypto.randomUUID?.()??String(Math.random()));if(part)form.set('body_part',part.toLowerCase())
      form.set('file',file)
      say(await soft('/emergencies/'+id+'/media',form)?t('Photo added'):t('Photo not sent. Try again.'))
    }}/></label>
    <small>{t('Photograph the injury, not the face.')}</small><small role="status">{note}</small>
  </div>
}
