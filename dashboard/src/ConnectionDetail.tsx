import {t,tServer} from './strings'
import {useState} from 'react'
import {Check,Undo2} from 'lucide-react'
import type {Connection,Message} from '../../shared/types'
import {useDesk,Empty} from './ui'
import {useGet} from './useGet'
import {clock,words} from './model'
import {events} from './Connections'

export type Imported={id:string;text:string}
type Result={rows:number;ok:number;errors:{row:number;error:string}[];importId?:string}
const tones={ok:'safe',waiting:'moving',failed:'warn',refused:'warn',duplicate:''}
const samples={units:'external_id,label,kind,lat,lng\nA1,Ambulance A1,ambulance,31.52,74.35',past_emergencies:'external_id,kind,lat,lng,happened_at\nE1,ill,31.53,74.34,2026-01-05T10:00:00Z'}

// The wire text without its machine words.
const plain=(m:Message)=>m.summary.replace(m.type,'').replace(/ ?\b[a-z]+_[a-z_]+$| (open|assigned|closed|checking)$/,x=>x.trim()?' · '+words(x.trim()):'').trim()
function Log({c,changed}:{c:Connection;changed:()=>Promise<void>}){
  const {token,send,busy}=useDesk()
  const {data,error,reload}=useGet<Message[]>('/connections/'+c.id+'/messages',token)
  return <section className="stack tight">
    <h3>{t('Message log')}</h3>
    {error&&<p className="alert" role="alert">{error}{data&&' '+t('This list may be old.')}</p>}
    {!data?<Empty>{error?t('Log not available'):t('Loading messages…')}</Empty>:!data.length?<Empty>{t('No messages yet')}</Empty>:<div className="log divide">
      {[...data].sort((a,b)=>b.at.localeCompare(a.at)).map(m=><div key={m.id} className="stack tight">
        <div className="row between wrap"><small>{clock(m.at)} · {m.direction==='in'?t('In'):t('Out')} {m.tries>1&&' · '+t('{n} tries',{n:m.tries})}</small><span className={'badge '+tones[m.status]}>{words(m.status)}</span></div>
        <div>{events[m.type]&&<b>{t(events[m.type])} · </b>}<bdi>{plain(m)}</bdi></div>
        {m.error&&<small>{m.error}</small>}
        {m.status==='failed'&&<button disabled={busy||!c.on} onClick={async()=>{await send('/connections/'+c.id+'/messages/'+m.id+'/retry');await reload();await changed()}}>{t('Retry this message')}</button>}
      </div>)}
    </div>}
  </section>
}

function Import({c,imported,setImported,changed}:{c:Connection;imported?:Imported;setImported:(v?:Imported)=>void;changed:()=>Promise<void>}){
  const {send,busy}=useDesk()
  const [what,setWhat]=useState<keyof typeof samples>('units')
  const [csv,setCsv]=useState('')
  const [checked,check]=useState<Result>()
  const [readError,fail]=useState('')
  const [sure,ask]=useState(false)
  const [note,say]=useState('')
  const run=(dryRun:boolean)=>send('/connections/'+c.id+'/import',{what,csv,dryRun}) as Promise<Result|undefined>
  const change=(text:string)=>{setCsv(text);check(undefined)}
  return <section className="stack tight">
    <h3>{t('CSV import')}</h3>
    <label>{t('What is in the file?')}<select value={what} onChange={e=>{setWhat(e.target.value as keyof typeof samples);check(undefined)}}><option value="units">{t('Units')}</option><option value="past_emergencies">{t('Past emergencies (closed records, nobody is asked)')}</option></select></label>
    <label>{t('Choose a CSV file')}<input type="file" accept=".csv,text/csv" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(!file)return
      fail('')
      if(file.size>500000){fail(t('The file is too large. Use 500 KB or less.'));return}
      try{change(await file.text())}catch{fail(t('The file could not be read.'))}
    }}/></label>
    {readError&&<p className="alert" role="alert">{readError}</p>}
    <label>{t('Or paste the rows')}<textarea rows={4} value={csv} placeholder={samples[what]} onChange={e=>change(e.target.value)}/></label>
    <button disabled={busy||!csv.trim()} onClick={async()=>check(await run(true))}>{t('Check file (dry run)')}</button>
    {checked&&<div className="box stack tight" role="status">
      <b>{t('Trial run: {n} of {all} rows can be imported. Nothing is saved yet.',{n:checked.ok,all:checked.rows})}</b>
      {checked.errors.map(e=><small key={e.row+e.error}>{t('Row')}{' '}{e.row}: {tServer(e.error)}</small>)}
      <button className="primary" disabled={busy||!checked.ok} onClick={async()=>{
        const r=await run(false)
        if(!r)return
        change('')
        if(r.importId)setImported({id:r.importId,text:t('Imported {n} of {all} rows.',{n:r.ok,all:r.rows})})
        await changed()
      }}>{t('Import {n} rows',{n:checked.ok})}</button>
    </div>}
    {imported&&<div className="box stack tight"><div className="row between wrap"><b className="safe-text row"><Check/>{imported.text}</b>{!sure&&<button type="button" onClick={()=>ask(true)}><Undo2/>{t('Undo import')}</button>}</div>
      {sure&&<><p>{t('Take these rows out again?')}</p><div className="pair"><button type="button" onClick={()=>ask(false)}>{t('Keep them')}</button><button type="button" className="danger" disabled={busy} onClick={async()=>{if(await send('/imports/'+imported.id+'/undo')){ask(false);setImported(undefined);say(t('Import undone.'));await changed()}}}><Undo2/>{t('Yes, undo')}</button></div></>}</div>}
    {note&&!imported&&<p role="status">{note}</p>}
  </section>
}

export default function ConnectionDetail(p:{c:Connection;imported?:Imported;setImported:(v?:Imported)=>void;changed:()=>Promise<void>}){
  return <div className="stack detail"><Log c={p.c} changed={p.changed}/><Import {...p}/></div>
}
