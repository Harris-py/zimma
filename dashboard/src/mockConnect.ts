// Development fixtures for connectors, shared screens and family links.
import type {Connection,Message,Emergency,Unit,Hospital} from '../../shared/types'
import type {Body} from './api'
import {ApiError} from './errors'
import {done} from './model'

type Partner=Connection&{messages:Message[]}
type Import={id:string;connection:string;rows:number}
type Data={connections:Partner[];imports:Import[];shares:Record<string,string>}
const store='zimma.connect.v1'
const iso=()=>new Date().toISOString()
const random=()=>Math.random().toString(36).slice(2,12)
function seed():Data{
  const message=(props:Partial<Message>):Message=>({id:random(),at:iso(),direction:'out',type:'unit.moved',summary:'Demo message',status:'ok',tries:1,...props})
  return {imports:[],shares:{},connections:[{id:'demo',name:'Demo Dispatch',on:true,scopes:['emergencies','units'],webhookUrl:'http://127.0.0.1:4100/hooks/zimma',keyHint:'zk_…demo',lastSeen:iso(),in:4,out:6,waiting:0,failed:1,
    messages:[message({direction:'in',type:'emergency.create',summary:'New emergency DD-4471'}),message({type:'unit.accepted',summary:'Unit accepted',status:'failed',tries:6,error:'Partner did not answer in 5 seconds.'})]}]}
}
function read():Data{const json=localStorage.getItem(store);return json?JSON.parse(json):seed()}
const write=(d:Data)=>localStorage.setItem(store,JSON.stringify(d))
function view({messages,...c}:Partner):Connection{
  return {...c,failed:messages.filter(m=>m.status==='failed').length,waiting:messages.filter(m=>m.status==='waiting').length}
}
const columns={units:['external_id','label','kind','lat','lng'],past_emergencies:['external_id','kind','lat','lng','happened_at']}
// Plain split is enough for the demo adapter. The server parses quoted CSV.
export function checkCsv(what:keyof typeof columns,csv:string){
  const [head='',...lines]=csv.trim().split(/\r?\n/)
  const names=head.split(',').map(v=>v.trim())
  const missing=columns[what].filter(c=>!names.includes(c))
  if(missing.length)return {rows:lines.length,ok:0,errors:[{row:1,error:'Missing columns: '+missing.join(', ')}]}
  const errors=lines.flatMap((line,i)=>{
    const cells=line.split(',').map(v=>v.trim()),get=(n:string)=>cells[names.indexOf(n)]??''
    const bad=columns[what].find(c=>!get(c))
    const error=bad?'Missing '+bad:!(Math.abs(Number(get('lat')))<=90&&Math.abs(Number(get('lng')))<=180)?'Place is not valid':''
    return error?[{row:i+2,error}]:[]
  })
  return {rows:lines.length,ok:lines.length-errors.length,errors}
}
export function connectCall(path:string,method:string,b:Body):unknown{
  const d=read(),[,root,id,op,mid,action]=path.split('/')
  let result:unknown={}
  if(root==='share'){
    if(method==='DELETE')delete d.shares[id]
    else{
      const token=random(),expiresAt=new Date(Date.now()+Number(b.hours)*3600000).toISOString()
      d.shares[token]=expiresAt;result={url:'/?share='+token+'&mock=1',expiresAt}
    }
  }else if(root==='imports'){
    if(!d.imports.some(i=>i.id===id))throw Error('This import was already undone.')
    d.imports=d.imports.filter(i=>i.id!==id)
  }else if(!id){
    if(method==='GET')return d.connections.map(view)
    const c:Partner={id:random(),name:String(b.name),on:true,scopes:b.scopes as Connection['scopes'],webhookUrl:b.webhookUrl as string|undefined,pullUrl:b.pullUrl as string|undefined,keyHint:'zk_…'+random().slice(0,4),in:0,out:0,waiting:0,failed:0,messages:[]}
    d.connections.push(c);result={connection:view(c),key:'zk_demo_'+random(),secret:'whs_demo_'+random()}
  }else{
    const c=d.connections.find(c=>c.id===id)
    if(!c)throw Error('Connection not found.')
    if(method==='PATCH')Object.assign(c,b)
    else if(op==='new-key'){c.keyHint='zk_…'+random().slice(0,4);result={key:'zk_demo_'+random(),secret:'whs_demo_'+random()}}
    else if(op==='test'){c.out++;c.messages.push({id:random(),at:iso(),direction:'out',type:'test',summary:'Test (demo adapter, nothing was sent)',status:'waiting',tries:0})}
    else if(op==='messages'&&action==='retry'){const m=c.messages.find(m=>m.id===mid);if(m){m.status='waiting';delete m.error}}
    else if(op==='messages')return c.messages
    else if(op==='import'){
      const check=checkCsv(b.what as keyof typeof columns,String(b.csv))
      if(b.dryRun)return check
      const importId=random();d.imports.push({id:importId,connection:id,rows:check.ok});c.in+=check.ok;result={...check,importId}
    }
  }
  write(d)
  return result
}
type World={emergencies:Emergency[];units:Unit[];hospitals:Hospital[];familySafe:(id:string)=>void}
// Family link for testing: ?family=demo-family&mock=1 follows the first sensor record.
export function publicRoute(path:string,method:string,w:World):unknown{
  const [,root,token,op]=path.split('/')
  if(root==='share'){
    const until=read().shares[token]
    if(!until||Date.parse(until)<Date.now())throw new ApiError('This link has ended.',404)
    return {now:iso(),hospitals:w.hospitals,
      emergencies:w.emergencies.filter(e=>!done(e)).map(e=>({code:e.code,kind:e.kind,status:e.status,lat:+e.lat.toFixed(2),lng:+e.lng.toFixed(2)})),
      units:w.units.filter(u=>u.onDuty).map(u=>({label:u.label,service:u.service,lat:u.lat,lng:u.lng,busy:u.busy}))}
  }
  const e=w.emergencies.find(e=>e.source==='sensor')??w.emergencies.at(-1)
  if(token!=='demo-family'||!e)throw new ApiError('This link has ended.',404)
  if(method==='POST'&&op==='safe'){w.familySafe(e.id);return {}}
  return {status:e.status,updatedAt:e.log.at(-1)?.at??e.at,code:e.code,unit:e.unit&&{label:e.unit.label,etaMin:e.unit.etaMin},
    hospital:e.hospital&&(({name,lat,lng})=>({name,lat,lng}))(w.hospitals.find(h=>h.id===e.hospital!.id)!)}
}
