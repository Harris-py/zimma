import {useEffect,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Play,Pause,X,ImageOff,Camera,Check,Plus,Mic,Square,MapPin} from 'lucide-react'
import type {Emergency,Sign} from '../../shared/types'
import type {Photo} from './next'
import {api,errorText,mediaUrl} from './api'
import {toldOf} from './brief'
import {hm,km,noPlace,since,words} from './model'
import {peaks} from './visual'
import {useDesk} from './ui'
import {canRecord,LONGEST,toWav} from './wav'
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

const signNames={crash:'Road crash',fire:'Fire',trapped:'Someone trapped',electric:'Electric shock',awake:'Not awake',breathing:'Not breathing normally',bleeding:'Heavy bleeding'}
const isDanger=(k:Sign['k']):k is 'crash'|'fire'|'trapped'|'electric'=>['crash','fire','trapped','electric'].includes(k)
const worst=(k:Sign['k'])=>k==='bleeding'?'yes' as const:'no' as const
const goodNames={awake:'Awake',breathing:'Breathing normally',bleeding:'No heavy bleeding'}
const nameOf=({k,v}:Sign)=>isDanger(k)||!v||v===worst(k)?signNames[k]:goodNames[k]
type FoundPlace={name:string;ur?:string;lat:number;lng:number;said:string}
const placeCache=new Map<string,FoundPlace[]>()
// What the computer thinks it heard. Nothing changes in the emergency until a person taps.
export function Heard({m,e,change}:{m:Photo;e:Emergency;change:boolean}){
  const {s,token,soft,busy}=useDesk(),h=m.heard
  const ask=change&&s.me.role==='control'&&h?.state==='done'?h.text?.trim().slice(0,4000)||'':''
  const [found,setFound]=useState<FoundPlace[]>(()=>ask?placeCache.get(ask)??[]:[])
  useEffect(()=>{
    if(!ask){setFound([]);return}
    const cached=placeCache.get(ask)
    if(cached){setFound(cached);return}
    let on=true
    void api.call<{places?:FoundPlace[]}>('/place/find',token,{text:ask}).then(r=>{
      const list=Array.isArray(r.places)?r.places:[]
      if(placeCache.size>200)placeCache.clear()
      placeCache.set(ask,list)
      if(on)setFound(list)
    },()=>{if(on)setFound([])})
    return ()=>{on=false}
  },[ask,token])
  if(!h)return null
  if(h.state!=='done')return <p className="heard-wait" role="status">{h.state==='waiting'?t('AI is writing down the voice note…'):h.state==='unclear'?t('No clear words found. Listen to it.'):t('Could not write it down. Listen to it.')}</p>
  const known=({k,v}:Sign)=>isDanger(k)?!!e.dangers?.includes(k):e.answers?.[k]===(v??worst(k))
  // The answer is as old as the recording. Somebody may have looked again since.
  const newer=({k}:Sign)=>{const f=isDanger(k)?undefined:toldOf(e.answers,k);return !!f&&Date.parse(f.at)>Date.parse(m.at)}
  const accept=({k,v}:Sign)=>void(isDanger(k)?soft('/emergencies/'+e.id+'/dangers',{tags:[...new Set([...e.dangers??[],k])]}):soft('/emergencies/'+e.id+'/answers',{[k]:v??worst(k),at:new Date(m.at).toISOString()}))
  // Never overwrite a GPS pin with a vague landmark; only offer the button when the pin is unknown.
  const noPin=noPlace(e)
  return <div className="heard">
    <p dir="auto">{h.text}</p>
    <small>{t('AI wrote this from the voice note. It can be wrong. Listen to check.')}</small>
    {change&&!!h.signs?.length&&<ul aria-label={t('Is this right? Tap to add it.')}><li>{t('Is this right? Tap to add it.')}</li>{h.signs.map(x=><li key={x.k}>
      <button type="button" disabled={busy||known(x)||newer(x)} aria-pressed={known(x)} onClick={()=>accept(x)}>{known(x)?<Check/>:<Plus/>}{t(nameOf(x))}</button>{!known(x)&&newer(x)?<small>{t('There is a newer answer.')}</small>:<q dir="auto">{x.said}</q>}</li>)}</ul>}
    {ask&&!!found.length&&<ul aria-label={t('Found in the voice note. It can be wrong. Ask the caller.')}>
      <li><small>{t('Found in the voice note. It can be wrong. Ask the caller.')}</small></li>
      {found.map(p=>{
        const mark=p.name.slice(0,120),used=km(e,p)<.05
        return <li key={`${p.name}:${p.lat}:${p.lng}`} className="wrap">
          <span dir="auto">{t('Place heard: {name}?',{name:lang()==='ur'&&p.ur||p.name})}</span>
          <q dir="auto">{p.said}</q>
          {noPin?<button type="button" disabled={busy||used} aria-pressed={used} onClick={()=>void soft('/emergencies/'+e.id+'/location',{lat:p.lat,lng:p.lng,at:new Date().toISOString(),landmark:mark})}>{used?<Check/>:<MapPin/>}{t('Use this place')}</button>
            :<small>{used?<Check/>:t('{n} km from the pin',{n:km(e,p).toFixed(1)})}</small>}
        </li>
      })}
    </ul>}
  </div>
}

// The crew speaks, the browser makes a WAV, the text comes back as questions. The answer buttons always work without it.
export function CrewVoice({id}:{id:string}){
  const {token}=useDesk()
  const [state,set]=useState<'idle'|'on'|'sending'|'failed'>('idle')
  const [note,say]=useState(''),[left,count]=useState(LONGEST)
  const tape=useRef<MediaRecorder>(undefined),kept=useRef<FormData>(undefined),gone=useRef(false),asking=useRef(false)
  useEffect(()=>{gone.current=false;return ()=>{gone.current=true;if(tape.current?.state==='recording')tape.current.stop()}},[])
  useEffect(()=>{
    if(state!=='on')return
    const end=Date.now()+LONGEST*1000,id=setInterval(()=>{const n=Math.ceil((end-Date.now())/1000);count(Math.max(0,n));if(n<=0&&tape.current?.state==='recording')tape.current.stop()},250)
    return ()=>clearInterval(id)
  },[state])
  if(!canRecord())return <small className="told">{t('Voice notes need a secure address (https). Use the buttons.')}</small>
  // Not through the shared "busy": a slow upload must never hold up the other buttons.
  async function upload(){
    if(!kept.current)return
    set('sending');say(t('Sending…'))
    try{await api.upload('/emergencies/'+id+'/media',token,kept.current);kept.current=undefined;set('idle');say(t('Sent'))}
    catch(e){set('failed');say(errorText(e))}
  }
  async function start(){
    if(asking.current)return
    asking.current=true;say(t('Opening the microphone…'))
    try{
      const ctx=new AudioContext() // Safari needs it made during the tap
      const mic=await navigator.mediaDevices.getUserMedia({audio:true}).catch(x=>{void ctx.close();throw x}),off=()=>mic.getTracks().forEach(x=>x.stop())
      if(gone.current)return off()
      try{
        const bits:Blob[]=[],r=tape.current=new MediaRecorder(mic)
        r.ondataavailable=e=>{bits.push(e.data)}
        r.onstop=async()=>{
          off()
          if(gone.current)return
          set('sending')
          try{
            const {file,seconds}=await toWav(new Blob(bits,{type:r.mimeType||'audio/mp4'}),ctx),form=new FormData()
            form.set('kind','voice');form.set('clientId',crypto.randomUUID?.()??String(Math.random()));form.set('seconds',seconds.toFixed(1));form.set('file',file,'voice.wav')
            kept.current=form
          }catch{set('idle');say(t('Could not record. Use the buttons.'));return}
          await upload()
        }
        r.start();kept.current=undefined;count(LONGEST);say('');set('on')
      }catch(e){off();throw e}
    }catch(e){say(e instanceof DOMException&&e.name==='NotAllowedError'?t('The microphone is blocked. Allow it in the browser.'):t('Could not record. Use the buttons.'))}
    finally{asking.current=false}
  }
  return <div className="crew-voice">
    {state==='on'?<button type="button" className="primary" onClick={()=>tape.current?.stop()}><Square/>{t('Stop and send')} · <bdi>{left}</bdi></button>
      :<button type="button" disabled={state==='sending'} onClick={()=>void start()}><Mic/>{t('Say how the patient is')}</button>}
    {state==='failed'&&<button type="button" onClick={()=>void upload()}>{t('Send again')}</button>}
    <small role="status">{note}</small>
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
