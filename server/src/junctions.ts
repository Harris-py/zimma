// Traffic signals on a route, from data/signals.json (OpenStreetMap contributors, ODbL). A simulation: no real signal is touched.
import {readFileSync} from 'node:fs'
import type {Emergency,Junction,Point,Referral,Route,SignalRun} from '../../shared/types.ts'
import {root,type DB,type Tx} from './db.ts'
import type {Roads} from './roads.ts'

type Place=Pick<Junction,'id'|'name'|'lat'|'lng'>
const {junctions}=JSON.parse(readFileSync(root+'data/signals.json','utf8')) as {junctions:Place[]}
const byId=new Map(junctions.map(({id,name,lat,lng})=>[id,{id,name,lat,lng}]))
export const junction=(id:string):Place=>byId.get(id)??{id,lat:0,lng:0}
export const known=(id:string)=>byId.has(id)

export interface Going {id:string;leg:SignalRun['leg'];sim:boolean;unitId:string;label:string;service:string;from:Point;to:Point}
export const legKey=(g:Pick<Going,'id'|'leg'>)=>g.id+g.leg
// Units on their way right now. Never who the patient is.
export async function going(tx:Tx,id?:string):Promise<Going[]>{
 return tx.query<Going>(`select i.id,case when i.status='assigned' then 'to_patient' else 'to_hospital' end leg,i.sim,u.id "unitId",u.label,u.service,
   jsonb_build_object('lat',u.lat,'lng',u.lng) "from",case when i.status='assigned' then jsonb_build_object('lat',i.lat,'lng',i.lng)
    else jsonb_build_object('lat',f.lat::float8,'lng',f.lng::float8) end "to"
  from incidents i join units u on u.id=i.unit_id left join requests r on r.id=i.request_id and r.status='departed' left join facilities f on f.id=r.going_to
  where ($1::uuid is null or i.id=$1) and ((i.status='assigned' and not i.unknown_location) or (i.status='on_scene' and f.id is not null)) order by i.accepted_at limit 100`,[id??null])
}
// Everyone sees the same minutes. Once the road is known, it replaces the guess from the straight distance.
export async function roadMinutes<T extends {emergencies?:Emergency[];referrals?:Referral[]}>(tx:Tx,roads:Roads,s:T,id?:string):Promise<T>{
 for(const g of await going(tx,id)){
  const route=roads.peek(legKey(g),g.from,g.to)
  if(route.source!=='osrm')continue
  if(g.leg==='to_hospital'){for(const r of s.referrals??[])if(r.emergencyId===g.id&&r.status==='departed'&&r.etaMin!=null)r.etaMin=route.min}
  else for(const e of s.emergencies??[])if(e.id===g.id&&e.unit)Object.assign(e.unit,{km:route.km,etaMin:route.min})
 }
 return s
}
export function ahead(route:Route,key:string,roads:Roads){
 return roads.along(key,route,junctions).map(({place,at})=>({id:place.id,pos:Math.round(at),eta:Math.round(route.km?at/1000/route.km*route.min*60:0)}))
}

interface Stored {incident_id:string;junction_id:string;pos:number;eta:number;state:Junction['state'];touched:boolean;old:boolean;label:string;service:string}
// To partners with the signals scope. Which emergency it is stays with us.
async function tell(tx:Tx,type:string,s:{junction_id:string;eta:number;label:string;service:string},state:string){
 const {id,name,lat,lng}=junction(s.junction_id)
 await tx.query('select emit($1,cause(),null,null,$2)',['signal.'+type,JSON.stringify({signal:{id,name,lat,lng,eta_sec:s.eta,state},unit:{label:s.label,service:s.service}})])
}
const list=(tx:Tx,id?:string)=>tx.query<Stored>(`select s.*,s.at<now()-interval '3 minutes' old,coalesce(u.label,'') label,coalesce(u.service,'') service from signal_runs s
 join incidents i on i.id=s.incident_id left join units u on u.id=i.unit_id where $1::uuid is null or s.incident_id=$1 order by s.incident_id,s.pos`,[id??null])

// Once a second. The next three signals become "asked". Nothing is ever cleared by itself.
export async function tickSignals(db:DB,roads:Roads){
 const [need]=await db.query<{work:boolean;watch:boolean}>(`select exists(select 1 from signal_runs) or exists(select 1 from incidents where status in ('assigned','on_scene')) work,
  exists(select 1 from accounts where role='signals' and human_seen>now()-interval '1 minute') or exists(select 1 from connections where is_on and 'signals'=any(scopes)) watch`)
 if(!need.work)return false
 return db.transaction(async tx=>{
  const runs=await going(tx),rows=await list(tx)
  let changed=false
  const lines=new Set<string>()
  for(const g of runs){
   const key=legKey(g)
   if(need.watch)roads.warm(key,g.from,g.to)
   const next=ahead(roads.peek(key,g.from,g.to),key,roads).filter(j=>j.pos>20),mine=new Map(rows.filter(r=>r.incident_id===g.id).map(r=>[r.junction_id,r]))
   for(const [n,j] of next.entries()){
    lines.add(g.id+j.id)
    const old=mine.get(j.id),who={junction_id:j.id,eta:j.eta,label:g.label,service:g.service}
    if(old?.state==='passed'&&j.pos<300)continue
    let state=!old||old.state==='passed'?'normal':old.state,touched=old?.state==='passed'?false:old?.touched??false
    if(state==='clearing'&&old!.old){state='normal';touched=true;await tell(tx,'done',who,'normal')}
    else if(state==='normal'&&!touched&&n<3){state='asked';await tell(tx,'wanted',who,'asked')}
    if(old&&state===old.state&&Math.abs(old.eta-j.eta)<5&&Math.abs(old.pos-j.pos)<50)continue
    await tx.query(`insert into signal_runs(incident_id,junction_id,pos,eta,state,touched) values($1,$2,$3,$4,$5,$6)
     on conflict(incident_id,junction_id) do update set pos=$3,eta=$4,state=$5,touched=$6,at=case when signal_runs.state=$5 then signal_runs.at else now() end`,[g.id,j.id,j.pos,j.eta,state,touched])
    if(state!==old?.state)changed=true
   }
  }
  // Passed, turned off the route, or over.
  const active=new Set(runs.map(g=>g.id))
  for(const r of rows){
   if(lines.has(r.incident_id+r.junction_id))continue
   const over=!active.has(r.incident_id)
   if(r.state==='asked'||r.state==='clearing')await tell(tx,'done',r,'passed')
   if(over||r.state==='normal')await tx.query('delete from signal_runs where incident_id=$1 and junction_id=$2',[r.incident_id,r.junction_id])
   else if(r.state!=='passed')await tx.query("update signal_runs set state='passed',eta=0,at=now() where incident_id=$1 and junction_id=$2",[r.incident_id,r.junction_id])
   else continue
   changed=true
  }
  return changed
 })
}
// Before simulated records are removed: partners must not keep a signal asked for ever.
export async function dropSimSignals(tx:Tx){
 for(const r of await list(tx))if((r.state==='asked'||r.state==='clearing')&&(await tx.query('select 1 from incidents where id=$1 and sim',[r.incident_id])).length)await tell(tx,'done',r,'passed')
}
export async function setSignal(tx:Tx,id:string,emergency:string,state:'clearing'|'normal'):Promise<Junction|undefined>{
 await tx.query("select 1 from signal_runs where incident_id=$1 and junction_id=$2 for update",[emergency,id])
 const row=(await list(tx,emergency)).find(r=>r.junction_id===id)
 if(!row||row.state==='passed')return
 if(row.state!==state){
  await tx.query('update signal_runs set state=$3,touched=true,at=now() where incident_id=$1 and junction_id=$2',[emergency,id,state])
  if(state==='clearing'||row.state!=='normal')await tell(tx,state==='clearing'?'cleared':'done',row,state)
 }
 return {...junction(id),etaSec:row.eta,state}
}
export async function signalRuns(tx:Tx,roads:Roads):Promise<SignalRun[]>{
 const rows=await list(tx)
 return (await going(tx)).map(g=>({emergencyId:g.id,unit:{id:g.unitId,label:g.label,service:g.service,...g.from},leg:g.leg,route:roads.peek(legKey(g),g.from,g.to),
  junctions:rows.filter(r=>r.incident_id===g.id).map(r=>({...junction(r.junction_id),etaSec:r.eta,state:r.state}))}))
}
