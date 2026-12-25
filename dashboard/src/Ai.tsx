import {useEffect,useMemo,useRef,useState} from 'react'
import {Activity,Check,ChevronRight,CircleX,Mic,Play,Square,TriangleAlert} from 'lucide-react'
import {api,errorText} from './api'
import {Falls,Trees,run,type RunResult} from './falls'
import {useDesk} from './ui'
import {canRecord,toWav} from './wav'
import {t} from './strings'
import './ai.css'

type FallCase={fall:boolean;name:string;n:number;margin:number;a:number[]}
type VoiceSign={k:string;v?:string;said:string}
type VoiceReply={text:string|null;signs:VoiceSign[];ms:number}

const PLAY_MS=3000
const MAX_VOICE_SEC=15

// Minimum naming helper matching Heard in media.tsx.
const signNames:Record<string,string>={crash:'Road crash',fire:'Fire',trapped:'Someone trapped',electric:'Electric shock',awake:'Not awake',breathing:'Not breathing normally',bleeding:'Heavy bleeding'}
const goodNames:Record<string,string>={awake:'Awake',breathing:'Breathing normally',bleeding:'No heavy bleeding'}
const isDanger=(k:string)=>['crash','fire','trapped','electric'].includes(k)
const worst=(k:string)=>k==='bleeding'?'yes':'no'
const nameOf=({k,v}:VoiceSign)=>(isDanger(k)||!v||v===worst(k)?signNames[k]:goodNames[k])??k

function magnitudes(flat:readonly number[]):number[]{
  const count=Math.floor(flat.length/3),out=new Array<number>(count)
  for(let i=0;i<count;i++)out[i]=Math.hypot(flat[i*3],flat[i*3+1],flat[i*3+2])
  return out
}

function FallCheck(){
  const [loaded,setLoaded]=useState<{trees:Trees;cases:FallCase[]}>()
  const [loadError,setLoadError]=useState(false)
  const [picked,setPicked]=useState<{idx:number;series:number[];result:RunResult;ms:number}>()
  const [progress,setProgress]=useState(1)
  const raf=useRef(0)
  const nextFall=useRef(0)
  const nextDaily=useRef(0)

  useEffect(()=>{
    let on=true
    void (async()=>{
      try{
        const [{default:modelText},{default:rawCases}]=await Promise.all([
          import('../../app/modules/zimma-guard/android/src/main/res/raw/zimma_falls.txt?raw'),
          import('../../app/modules/zimma-guard/android/src/test/resources/falls.json'),
        ])
        if(on)setLoaded({trees:new Trees(modelText),cases:rawCases as FallCase[]})
      }catch{
        if(on)setLoadError(true)
      }
    })()
    return ()=>{on=false;cancelAnimationFrame(raf.current)}
  },[])

  function playIndex(idx:number){
    if(!loaded)return
    cancelAnimationFrame(raf.current)
    const item=loaded.cases[idx]
    const series=magnitudes(item.a)
    const t0=performance.now()
    const result=run(loaded.trees,item.a)
    const ms=performance.now()-t0
    setPicked({idx,series,result,ms})
    const reduced=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches
    if(reduced){setProgress(1);return}
    setProgress(0)
    const start=performance.now()
    const tick=(now:number)=>{
      const p=Math.min(1,(now-start)/PLAY_MS)
      setProgress(p)
      if(p<1)raf.current=requestAnimationFrame(tick)
    }
    raf.current=requestAnimationFrame(tick)
  }

  function playKind(wantFall:boolean){
    if(!loaded)return
    const indices=loaded.cases.map((c,i)=>c.fall===wantFall?i:-1).filter(i=>i>=0)
    if(!indices.length)return
    const ref=wantFall?nextFall:nextDaily
    const idx=indices[ref.current%indices.length]
    ref.current++
    playIndex(idx)
  }

  function playNext(){
    if(!loaded||!loaded.cases.length)return
    const idx=picked?(picked.idx+1)%loaded.cases.length:0
    playIndex(idx)
  }

  const chart=useMemo(()=>{
    if(!picked||!picked.series.length)return null
    const W=560,H=180,padL=34,padR=12,padT=14,padB=24
    const innerW=W-padL-padR,innerH=H-padT-padB
    const n=picked.series.length
    const maxVal=Math.max(4,Math.ceil(Math.max(...picked.series)))
    const xOf=(i:number)=>padL+(n>1?(i/(n-1))*innerW:0)
    const yOf=(v:number)=>padT+innerH-(Math.min(v,maxVal)/maxVal)*innerH
    const visible=Math.max(1,Math.round(progress*n))
    const step=Math.max(1,Math.floor(n/260))
    const pts:string[]=[]
    for(let i=0;i<visible;i+=step)pts.push(`${xOf(i).toFixed(1)},${yOf(picked.series[i]).toFixed(1)}`)
    const last=visible-1
    if(last%step!==0)pts.push(`${xOf(last).toFixed(1)},${yOf(picked.series[last]).toFixed(1)}`)
    return {
      W,H,padL,padR,padT,padB,maxVal,
      points:pts.join(' '),
      headX:xOf(last),
      headY:yOf(picked.series[last]),
      oneY:yOf(1),
      hitY:yOf(Falls.HIT),
      sec:((n*Falls.STEP)/1000).toFixed(1),
      askPoint:picked.result.askedAt!==null&&picked.result.askedAt<n?{x:xOf(picked.result.askedAt),y:yOf(picked.series[picked.result.askedAt])}:null,
    }
  },[picked,progress])

  const done=!!picked&&progress>=1
  const currentCase=picked&&loaded?loaded.cases[picked.idx]:undefined

  return <section className="card ai-panel" aria-labelledby="ai-fall-heading">
    <div className="ai-panel-head">
      <h2 id="ai-fall-heading"><Activity/>{t('Fall check')}</h2>
      {currentCase&&loaded&&<span className="badge">{currentCase.fall?t('A fall'):t('Daily movement')} · {picked!.idx+1}/{loaded.cases.length}</span>}
    </div>
    <p>{t('Invented movement. The same 64 KB model runs inside the phone app.')}</p>
    {loadError?<p className="notice alert" role="alert">{t('Could not load the fall model.')}</p>:!loaded?<p className="muted" role="status">{t('Loading…')}</p>:<>
      <div className="row wrap ai-actions">
        <button type="button" className="primary" onClick={()=>playKind(true)}><TriangleAlert/>{t('A fall')}</button>
        <button type="button" onClick={()=>playKind(false)}><Play/>{t('Daily movement')}</button>
        <button type="button" onClick={playNext}><ChevronRight/>{t('Next recording')}</button>
      </div>
      <div className="ai-chart-box" dir="ltr">
        {chart?<svg className="ai-chart" viewBox={`0 0 ${chart.W} ${chart.H}`} role="img" aria-label={t('Movement chart in g over time')}>
          <line className="ai-chart-grid" x1={chart.padL} x2={chart.W-chart.padR} y1={chart.oneY} y2={chart.oneY}/>
          <line className="ai-chart-grid ai-chart-hit" x1={chart.padL} x2={chart.W-chart.padR} y1={chart.hitY} y2={chart.hitY}/>
          <text className="ai-axis" x={chart.padL-6} y={chart.oneY+4} textAnchor="end">1g</text>
          <text className="ai-axis" x={chart.padL-6} y={chart.hitY+4} textAnchor="end">{Falls.HIT}g</text>
          <text className="ai-axis" x={chart.padL-6} y={chart.padT+6} textAnchor="end">{chart.maxVal}g</text>
          <text className="ai-axis" x={chart.padL} y={chart.H-6} textAnchor="start">0s</text>
          <text className="ai-axis" x={chart.W-chart.padR} y={chart.H-6} textAnchor="end">{chart.sec}s</text>
          <polyline className="ai-line" points={chart.points}/>
          {!done&&<circle className="ai-dot" cx={chart.headX} cy={chart.headY} r="4.5"/>}
          {done&&chart.askPoint&&<circle className="ai-dot ai-dot-hit" cx={chart.askPoint.x} cy={chart.askPoint.y} r="5.5"/>}
        </svg>:<div className="ai-chart-empty">{t('Press a button to play a recording.')}</div>}
      </div>
      {picked&&(done?<div className="ai-result" role="status">
        <div className={'ai-verdict '+(picked.result.asked?'help':'safe')}>
          {picked.result.asked?<TriangleAlert/>:<Check/>}
          <strong>{picked.result.asked?t('Would ask "Are you OK?"'):t('Stays quiet')}</strong>
        </div>
        <dl className="ai-stats">
          <div><dt>{t('Score')}</dt><dd>{picked.result.best!==null?picked.result.best.toFixed(2):t('None')}</dd></div>
          <div><dt>{t('Limit')}</dt><dd>{loaded.trees.limit.toFixed(2)}</dd></div>
          <div><dt>{t('Run time')}</dt><dd>{t('{n} ms',{n:picked.ms<1?picked.ms.toFixed(2):picked.ms.toFixed(1)})}</dd></div>
        </dl>
      </div>:<p className="muted ai-playing" role="status">{t('Playing…')}</p>)}
    </>}
    <ul className="ai-facts">
      <li>{t('120 small decision trees')}</li>
      <li>{t('94% of 1,798 acted falls found')}</li>
      <li>{t('4 false alarms in 2,707 daily activities')}</li>
      <li>{t('Acted falls, not real ones')}</li>
    </ul>
  </section>
}

function VoiceCheck(){
  const {token}=useDesk()
  const [voiceOn,setVoiceOn]=useState<boolean|null>(null)
  const [state,setState]=useState<'idle'|'on'|'sending'>('idle')
  const [left,setLeft]=useState(MAX_VOICE_SEC)
  const [note,setNote]=useState('')
  const [reply,setReply]=useState<VoiceReply>()
  const tape=useRef<MediaRecorder>(undefined)
  const gone=useRef(false)
  const asking=useRef(false)

  useEffect(()=>{
    let active=true
    gone.current=false
    void (async()=>{
      try{
        const res=await api.call<{voice:boolean}>('/ai',token)
        if(active)setVoiceOn(!!res.voice)
      }catch{
        if(active)setVoiceOn(false)
      }
    })()
    return ()=>{
      active=false
      gone.current=true
      if(tape.current?.state==='recording')tape.current.stop()
    }
  },[token])

  useEffect(()=>{
    if(state!=='on')return
    const end=Date.now()+MAX_VOICE_SEC*1000
    const id=setInterval(()=>{
      const n=Math.ceil((end-Date.now())/1000)
      setLeft(Math.max(0,n))
      if(n<=0&&tape.current?.state==='recording')tape.current.stop()
    },250)
    return ()=>clearInterval(id)
  },[state])

  async function start(){
    if(asking.current)return
    asking.current=true
    setNote(t('Opening the microphone…'))
    setReply(undefined)
    try{
      const ctx=new AudioContext() // Safari needs it made during the tap
      const mic=await navigator.mediaDevices.getUserMedia({audio:true}).catch(x=>{void ctx.close();throw x})
      const off=()=>mic.getTracks().forEach(x=>x.stop())
      if(gone.current){off();void ctx.close();return}
      try{
        const bits:Blob[]=[]
        const r=tape.current=new MediaRecorder(mic)
        r.ondataavailable=e=>{if(e.data.size)bits.push(e.data)}
        r.onstop=async()=>{
          off()
          if(gone.current){void ctx.close();return}
          setState('sending')
          setNote(t('Sending…'))
          try{
            const {file}=await toWav(new Blob(bits,{type:r.mimeType||'audio/mp4'}),ctx)
            const form=new FormData()
            form.set('file',file,'voice.wav')
            const res=await api.upload<VoiceReply>('/ai/try',token,form)
            if(!gone.current){setReply(res);setNote('')}
          }catch(e){
            if(!gone.current)setNote(errorText(e))
          }finally{
            if(!gone.current)setState('idle')
          }
        }
        r.start()
        setLeft(MAX_VOICE_SEC)
        setNote('')
        setState('on')
      }catch(e){
        off()
        if(ctx.state!=='closed')void ctx.close()
        throw e
      }
    }catch(e){
      setNote(e instanceof DOMException&&e.name==='NotAllowedError'?t('The microphone is blocked. Allow it in the browser.'):t('Could not record.'))
    }finally{
      asking.current=false
    }
  }

  return <section className="card ai-panel" aria-labelledby="ai-voice-heading">
    <div className="ai-panel-head">
      <h2 id="ai-voice-heading"><Mic/>{t('Voice note to text')}</h2>
    </div>
    {voiceOn===null?<p className="muted" role="status">{t('Checking voice AI…')}</p>
      :!voiceOn?<p className="notice warn" role="status">{t('The voice AI is not running on this computer.')}</p>
      :!canRecord()?<p className="notice warn" role="status">{t('Voice notes need a secure address (https).')}</p>
      :<>
        <div className="row wrap ai-actions">
          {state==='on'?<button type="button" className="primary" onClick={()=>tape.current?.stop()}><Square/>{t('Stop and check')} · <bdi>{left}s</bdi></button>
            :<button type="button" className="primary" disabled={state==='sending'} onClick={()=>void start()}><Mic/>{t('Record a voice note')}</button>}
          {note&&<small role="status">{note}</small>}
        </div>
        {reply&&<div className="ai-voice-out" role="status">
          <p className="ai-transcript" dir="auto">{reply.text?.trim()?reply.text:t('No clear words found.')}</p>
          <small>{t('Run time')}: {t('{n} ms',{n:Math.round(reply.ms)})}</small>
          {!!reply.signs.length&&<div className="ai-signs">
            <h3>{t('Words to check')}</h3>
            <ul>{reply.signs.map((x,i)=><li key={`${x.k}-${i}`}><strong>{t(nameOf(x))}?</strong><q dir="auto">{x.said}</q></li>)}</ul>
          </div>}
        </div>}
      </>}
    <p className="ai-note">{t('Nothing is saved. A person must confirm before anything changes.')}</p>
  </section>
}

export default function Ai(){
  return <div className="ai-page">
    <div className="ai-head">
      <h1>{t('Try Zimma AI')}</h1>
    </div>
    <div className="ai-grid">
      <FallCheck/>
      <VoiceCheck/>
    </div>
    <section className="card ai-rules" aria-labelledby="ai-never-heading">
      <h2 id="ai-never-heading"><CircleX/>{t('AI never')}</h2>
      <ul className="ai-never-list">
        <li>{t('Choose who gets help')}</li>
        <li>{t('Choose an ambulance or hospital')}</li>
        <li>{t('Give medical advice')}</li>
        <li>{t('Change the record by itself')}</li>
      </ul>
    </section>
  </div>
}
