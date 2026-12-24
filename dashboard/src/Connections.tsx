import {t} from './strings'
import {useState,type FormEvent} from 'react'
import {ArrowRight,Copy,Hourglass,KeyRound,Link2,ListTree,MonitorSmartphone,Plus,RotateCw,TriangleAlert,WifiOff,Zap} from 'lucide-react'
import type {Connection,Message,Scope} from '../../shared/types'
import {api,errorText} from './api'
import {useDesk,Empty} from './ui'
import {useGet} from './useGet'
import {connectionView,scopes,shareToken} from './rules'
import {clock,since} from './model'
import ConnectionDetail,{type Imported} from './ConnectionDetail'

type Secret={name:string;key:string;secret:string}
export function CopyLine({label,value}:{label:string;value:string}){
  const [note,set]=useState('')
  async function copy(){
    // Clipboard is missing on plain http over the network, so say what happened.
    try{await navigator.clipboard.writeText(value);set(t('Copied'))}catch{set(t('Select the text and copy it'))}
  }
  return <div className="stack tight"><label>{label}<input readOnly value={value} onFocus={e=>e.target.select()}/></label>
    {/^(localhost|127\.|\[::1\])/.test(new URL(value,location.origin).hostname)&&value.startsWith('http')&&<small>{t('This link opens only on this computer. For a phone, open the dashboard by its network address.')}</small>}
    <div className="row"><button type="button" onClick={copy}><Copy/>{t('Copy')}</button><small role="status">{note}</small></div></div>
}

function Add({done}:{done:(s:Secret,id:string)=>void}){
  const {send,busy}=useDesk()
  const [picked,pick]=useState<Scope[]>(['emergencies','units'])
  async function submit(ev:FormEvent<HTMLFormElement>){
    ev.preventDefault()
    const form=ev.currentTarget
    const fields=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,String(v).trim()]).filter(([,v])=>v))
    const result=await send('/connections',{...fields,scopes:picked}) as {connection:Connection;key:string;secret:string}|undefined
    if(result){form.reset();done({name:result.connection.name,key:result.key,secret:result.secret},result.connection.id)}
  }
  return <details className="card"><summary><i className="disc"><Plus/></i><b>{t('Add a connection')}</b></summary><form className="stack" onSubmit={submit}>
    <label>{t('Partner name')}<input name="name" required pattern=".*\S.*" maxLength={80}/></label>
    <label>{t('Webhook address (we call them, optional)')}<input name="webhookUrl" type="url" pattern="https?://.*" placeholder="https://"/></label>
    <label>{t('Pull address (we ask them, optional)')}<input name="pullUrl" type="url" pattern="https?://.*" placeholder="https://"/></label>
    <fieldset><legend>{t('What to share')}</legend><div className="row wrap">{(Object.keys(scopes) as Scope[]).map(k=><label className="row" key={k}>
      <input type="checkbox" checked={picked.includes(k)} onChange={()=>pick(picked.includes(k)?picked.filter(x=>x!==k):[...picked,k])}/>{t(scopes[k])}</label>)}</div></fieldset>
    <button className="primary" disabled={busy||!picked.length}>{t('Add connection')}</button>
  </form></details>
}

type Link={url:string;expiresAt:string}
function Share(){
  const {send,busy,now}=useDesk()
  // Remembered in this tab so a link can still be ended after a reload.
  const [links,set]=useState<Link[]>(()=>JSON.parse(sessionStorage.getItem('zimma.shares')??'[]'))
  const keep=(list:Link[])=>{sessionStorage.setItem('zimma.shares',JSON.stringify(list));set(list)}
  const live=links.filter(l=>Date.parse(l.expiresAt)>now)
  return <details className="card"><summary><i className="disc"><Link2/></i><b>{t('Shared screen')}</b>{live.length>0&&<span className="count">{live.length}</span>}</summary><div className="stack">
    <p>{t('A view-only live map. No sign in. Anyone with the link can see it.')}</p>
    <button disabled={busy} onClick={async()=>{const l=await send('/share',{hours:24}) as Link|undefined;if(l)keep([...live,l])}}>{t('Create a 24 hour link')}</button>
    {live.length?live.map(l=>{const url=new URL(l.url,location.origin).href;return <div key={l.url} className="box stack tight">
      <CopyLine label={t('Link')} value={url}/>
      <div className="row between wrap"><small>{t('Ends')} {clock(l.expiresAt)}</small><a className="button" href={url} target="_blank" rel="noreferrer">{t('Open')}</a>
        <button disabled={busy} onClick={async()=>{if(await send('/share/'+encodeURIComponent(shareToken(l.url)),{},'DELETE'))keep(live.filter(x=>x.url!==l.url))}}>{t('End link')}</button></div>
    </div>}):<p>{t('No links made in this tab.')}</p>}
  </div></details>
}

// The wire names in everyday words. An unknown one is shown as it is.
export const events:Record<string,string>={'emergency.opened':'New emergency','emergency.updated':'Emergency changed','emergency.closed':'Emergency closed','unit.accepted':'Ambulance said yes','unit.moved':'Ambulance moved','unit.arrived':'Ambulance arrived','unit.declined':"Ambulance can't go",'hospital.accepted':'A hospital said yes','hospital.declined':'A hospital said no','hospital.status':'Hospital changed'}
// What really went over the line last, one way and the other.
function Flow({c}:{c:Connection}){
  const {token,now}=useDesk()
  const {data}=useGet<Message[]>('/connections/'+c.id+'/messages',token)
  const lane=(way:'in'|'out')=>{
    const last=data?.filter(m=>m.direction===way).sort((a,b)=>b.at.localeCompare(a.at))[0],n=way==='in'?c.in:c.out
    return <div className={'lane '+way}><div className="lane-line"><i/><i/><i/><ArrowRight/></div>
      <div className="lane-text"><b>{way==='in'?t('They tell us'):t('We tell them')}</b><span className="count">{n}</span></div>
      {last&&<small key={last.id} className="lane-last">{events[last.type]?t(events[last.type]):last.type==='unit'?t('Ambulance'):last.type} <bdi>{last.summary.replace(last.type,'').trim().split(' ')[0]}</bdi><span> · <bdi>{since(last.at,now)}</bdi></span></small>}</div>
  }
  return <div className="flow">
    <div className="end"><i><MonitorSmartphone/></i><b dir="auto">{c.name}</b><small>{t('Your system')}</small></div>
    <div className="lanes">{lane('in')}{lane('out')}</div>
    <div className="end us"><i><img src="/zimma.svg" alt=""/></i><b>Zimma</b><small>{t('Shared record')}</small></div>
  </div>
}

export default function Connections(){
  const {token,send,busy,now}=useDesk()
  const {data,at,error,reload}=useGet<Connection[]>('/connections',token)
  const [open,select]=useState('')
  const [secret,reveal]=useState<Secret>()
  const [notes,note]=useState<Record<string,string>>({})
  const [imports,imported]=useState<Record<string,Imported>>(()=>JSON.parse(sessionStorage.getItem('zimma.imports')??'{}'))
  const [newKey,askKey]=useState('')
  const say=(id:string,text:string)=>note(n=>({...n,[id]:text}))
  async function act(path:string,body:Record<string,unknown>={},method='POST'){
    const result=await send(path,body,method)
    await reload()
    return result
  }
  // The contract retries one message at a time, so go through the failed ones.
  async function retry(c:Connection){
    say(c.id,t('Trying again…'))
    try{
      const failed=(await api.call<Message[]>('/connections/'+c.id+'/messages',token)).filter(m=>m.status==='failed')
      let queued=0
      for(const m of failed)if(await send('/connections/'+c.id+'/messages/'+m.id+'/retry'))queued++
      say(c.id,t('{n} of {all} failed messages will be sent again.',{n:queued,all:failed.length}))
    }catch(e){say(c.id,errorText(e))}
    await reload()
  }
  return <main className="connections">
    <div className="connect-title"><h1>{t('Keep your system. Connect it to Zimma.')}</h1><p>{t('We see yours, you see ours.')}</p></div>
    {error&&<div className="strip" role="status"><WifiOff/>{error} {at?t('Data from {x}.',{x:since(new Date(at).toISOString(),Date.now())}):''}<button onClick={reload}>{t('Retry')}</button></div>}
    {secret&&<section className="card stack warn" role="alert">
      <div><h2>{t('Key and secret for')}{' '}{secret.name}</h2><p>{t('Shown once. Copy both now and send them to the partner safely.')}</p></div>
      <CopyLine label={t('Key')} value={secret.key}/><CopyLine label={t('Secret')} value={secret.secret}/>
      <button onClick={()=>reveal(undefined)}>{t('I have saved them')}</button>
    </section>}
    <div className="connect-grid">
      <div className="stack">
        {!data?<div className="card"><Empty>{error?t('Connections could not be loaded'):t('Loading connections…')}</Empty></div>:!data.length?<div className="card"><Empty>{t('No partners connected yet')}</Empty></div>:
        data.map(c=>{const v=connectionView(c,now),path='/connections/'+c.id,detail=open===c.id;return <article className={'link-card'+(c.on?' on':'')} key={c.id}>
          <div className="link-top"><span className={'badge '+v.tone}>{t(v.label)}</span><small>{t('Last seen')} <b>{v.seen}</b></small>
            <button className="switch" role="switch" aria-checked={c.on} aria-label={t('Connections')+' '+c.name} disabled={busy} onClick={()=>act(path,{on:!c.on},'PATCH')}>{c.on?t('On'):t('Off')} <i/></button></div>
          <Flow c={c}/>
          {(c.failed>0||c.waiting>0)&&<div className={'link-alert '+(c.failed?'help':'warn')}>{c.failed?<TriangleAlert/>:<Hourglass/>}<span>{c.failed>0&&<b>{t('{n} did not go',{n:c.failed})}</b>}{c.waiting>0&&<b>{t('{n} waiting to go',{n:c.waiting})}</b>}{!c.on&&<small>{t('Nothing is lost. It goes when you turn this on.')}</small>}</span>
            {c.failed>0&&<button disabled={busy||!c.on} onClick={()=>retry(c)}><RotateCw/>{t('Send again')}</button>}</div>}
          <div className="row wrap">
            <button disabled={busy||!c.on} onClick={async()=>{say(c.id,'');if(await act(path+'/test'))say(c.id,t('Test requested. The message log shows the result.'))}}><Zap/>{t('Test')}</button>
            <button aria-expanded={detail} aria-pressed={detail} onClick={()=>select(detail?'':c.id)}><ListTree/>{t('Log and import')}</button>
            {newKey===c.id?<><button onClick={()=>askKey('')}>{t('Keep old key')}</button><button className="danger" disabled={busy} onClick={async()=>{
              const r=await act(path+'/new-key') as {key:string;secret:string}|undefined
              if(r){reveal({name:c.name,...r});askKey('')}
            }}>{t('Replace key now')}</button></>:<button onClick={()=>askKey(c.id)}><KeyRound/>{t('New key')}</button>}
          </div>
          {newKey===c.id&&<p className="notice warn">{t('The old key stops working at once.')}</p>}
          {notes[c.id]&&<p role="status">{notes[c.id]}</p>}
          {detail&&<ConnectionDetail c={c} imported={imports[c.id]} setImported={x=>imported(all=>{const next={...all};if(x)next[c.id]=x;else delete next[c.id];sessionStorage.setItem('zimma.imports',JSON.stringify(next));return next})} changed={reload}/>}
        </article>})}
      </div>
      <div className="connect-more"><Add done={(s,id)=>{reveal(s);select(id);void reload()}}/><Share/></div>
    </div>
  </main>
}
