import type {FastifyInstance} from 'fastify'
import {randomBytes,randomUUID} from 'node:crypto'
import {as,type DB,type Tx} from './db.ts'
import {hash,identity} from './auth.ts'
import {explain} from './errors.ts'
import type {Roads} from './roads.ts'
import type {Gateway} from './outbox.ts'
import * as rescue from './rescue.ts'
import * as s from './schema.ts'
import {check,iso,Problem} from './view.ts'
import {hospitalCalls,hospitalReads} from './partnerHospital.ts'

export interface Conn {id:string;name:string;on:boolean;scopes:string[]}
interface Result {status?:number;body:object;log?:'ok'|'duplicate'|'refused'}
export type Handler=(c:{tx:Tx;conn:Conn;g:Gateway;id:string;second:string;body:unknown})=>Promise<Result>
interface UnitRow {id:string;user_id:string;kind:string;on_duty:boolean;stale:boolean}

export const newKey=()=>'zk_'+randomBytes(24).toString('base64url')
export const newSecret=()=>randomBytes(32).toString('base64url')
export const hint=(key:string)=>key.slice(0,3)+'...'+key.slice(-4)

export async function connect(tx:Tx,name:string,scopes:string[],key:string,secret:string,webhook:string|null=null,pull:string|null=null){
 const [c]=await tx.query<{id:string}>(`insert into connections(name,scopes,key_hash,key_hint,secret,webhook_url,pull_url)
  values($1,$2,$3,$4,$5,$6,$7) returning id`,[name,scopes,hash(key),hint(key),secret,webhook,pull])
 await tx.query('insert into feed_heads(connection_id) values($1)',[c.id])
 if(scopes.includes('emergencies'))await tx.query('select feed_open($1)',[c.id])
 return c.id
}
// Older setups list keys in ZIMMA_KEYS. They keep working and may only report emergencies.
export async function adopt(db:DB,keys:string[]){
 for(const [i,key] of keys.entries())await db.transaction(async tx=>{
  if(!(await tx.query('select 1 from connections where key_hash=$1',[hash(key)])).length)
   await connect(tx,'Partner '+(i+1),['emergencies'],key,newSecret())
 })
}
export async function demoDispatch(db:DB,p:{key:string;secret:string}){
 await db.transaction(async tx=>{
  const rows=await tx.query("update connections set key_hash=$1,key_hint=$2,secret=$3 where name='Demo Dispatch' returning id",[hash(p.key),hint(p.key),p.secret])
  if(!rows.length)await connect(tx,'Demo Dispatch',['emergencies','units','hospitals','referrals'],p.key,p.secret,'http://127.0.0.1:4100/hooks/zimma')
 })
}

export function fresh(at:string){
 check(Date.parse(at)<=Date.now()+120000,'The time is in the future.',400)
 return at
}
const past=(at:string)=>Date.parse(at)<Date.now()?at:iso()
export const stale:Result={body:{result:'stale'},log:'duplicate'}

async function unitOf(c:{tx:Tx;conn:Conn},external:string,at:string){
 const [u]=await c.tx.query<UnitRow>('select id,user_id,kind,on_duty from units where connection_id=$1 and external_id=$2 for update',[c.conn.id,external])
 check(u,'We do not know this unit. Send it first.',404)
 fresh(at)
 return u
}
async function live(tx:Tx,id:string){
 check(s.id.safeParse(id).success,'Emergency not found.',404)
 const [i]=await tx.query<{id:string;status:string;unit_id:string|null;connection_id:string|null}>('select id,status,unit_id,connection_id from incidents where id=$1',[id])
 // One that is still being checked, or was cancelled during the check, is not shared with anyone.
 check(i&&i.status!=='checking'&&i.status!=='false_alarm'||i?.connection_id,'Emergency not found.',404)
 return i
}

const newEmergency:Handler=async({tx,conn,g,body})=>{
 const b=s.partner.parse(body)
 fresh(b.happened_at)
 const show=async(status:number,log:'ok'|'duplicate')=>({status,log,body:(await tx.query(`select i.id zimma_id,i.code,
   case when r.status='departed' then 'to_hospital' else i.status::text end status
   from partner_ids p join incidents i on i.id=p.incident_id left join requests r on r.id=i.request_id
   where p.partner=$1 and p.external_id=$2`,[conn.id,b.external_id]))[0]})
 if((await tx.query('select 1 from partner_ids where partner=$1 and external_id=$2',[conn.id,b.external_id])).length)return show(200,'duplicate')
 const owner=await identity(tx,'partner:'+conn.id+':'+b.external_id)
 const id=await rescue.report(tx,g,owner,{kind:b.kind==='accident'?'crash':b.kind==='medical'?'ill':b.kind,people:b.people,note:b.note,
  lat:b.lat,lng:b.lng,locationAt:b.happened_at,accuracyM:b.accuracy_m,demo:false},'partner')
 // Joining somebody else's report does not make them its owner.
 await tx.query('update incidents set connection_id=$2,partner_at=$3 where id=$1 and reporter=$4',[id,conn.id,b.happened_at,owner])
 await tx.query('insert into partner_ids values($1,$2,$3)',[conn.id,b.external_id,id])
 return show(201,'ok')
}
const change:Handler=async({tx,conn,id,body})=>{
 const b=s.partnerPatch.parse(body),i=await live(tx,id)
 check(i.connection_id===conn.id,'Only the system that created this emergency can change it.')
 fresh(b.at)
 const [r]=await tx.query<{old:boolean;ended:boolean}>("select partner_at>$2 old,status in ('closed','false_alarm') ended from incidents where id=$1 for update",[id,b.at])
 if(r.ended)return {body:{result:'closed'},log:'refused'}
 if(r.old)return stale
 if(b.lat!=null)await rescue.relocate(tx,id,{lat:b.lat,lng:b.lng!,at:b.at})
 await tx.query('update incidents set partner_at=$2,note=coalesce($3,note) where id=$1',[id,b.at,b.note??null])
 return {body:{result:'ok'}}
}
const respond:Handler=async({tx,conn,id,body})=>{
 const b=s.partnerAnswer.parse(body),i=await live(tx,id),u=await unitOf({tx,conn},b.unit_external_id,b.at)
 const result=(result:string,log:Result['log']='ok'):Result=>({body:{result},log})
 if(b.yes&&i.unit_id===u.id&&['assigned','on_scene'].includes(i.status))return result('accepted','duplicate')
 if(i.status!=='open')return result('closed','refused')
 const [old]=await tx.query('select 1 from offers where incident_id=$1 and unit_id=$2 and partner_at>$3',[id,u.id,b.at])
 if(old)return stale
 if(b.yes){
  check(u.kind!=='transport','Transport units do not go to emergencies.',409)
  check(u.on_duty,"Send this unit's position first.",409)
 }
 // Partners see every open emergency, so any of their units may answer. From here it is our own crews' path.
 await tx.query(`insert into offers(incident_id,unit_id,km) select i.id,u.id,km(i.lat,i.lng,u.lat,u.lng) from incidents i,units u
  where i.id=$1 and u.id=$2 on conflict do nothing`,[id,u.id])
 await tx.query('update offers set partner_at=$3 where incident_id=$1 and unit_id=$2',[id,u.id,b.at])
 await as(tx,u.user_id)
 const r=await rescue.respond(tx,id,{yes:b.yes,reason:'Partner unit cannot go'})
 return result(r.result,['accepted','declined'].includes(r.result)?'ok':'refused')
}
const step:Handler=async({tx,conn,id,body})=>{
 const b=s.partnerStatus.parse(body),i=await live(tx,id),u=await unitOf({tx,conn},b.unit_external_id,b.at)
 check(i.unit_id===u.id,'This unit does not hold that emergency.',409)
 const ok:Result={body:{result:'ok'}},again:Result={...ok,log:'duplicate'}
 if(i.status==='closed')return again
 if(b.status==='arrived'){
  if(i.status==='on_scene')return again
  const [old]=await tx.query('select 1 from offers where incident_id=$1 and unit_id=$2 and partner_at>$3',[id,u.id,b.at])
  if(old)return stale
  await as(tx,u.user_id)
  await tx.query("select scene($1,'on_scene')",[id])
  return ok
 }
 check(i.status==='on_scene','Say arrived first.',409)
 await rescue.close(tx,id,'Closed by '+conn.name+' crew',conn.name,false)
 return ok
}
export async function saveUnit(tx:Tx,conn:Conn,external:string,b:{label:string;kind:string;lat:number;lng:number;state:string;at:string},importId?:string){
 const [{n}]=await tx.query<{n:number}>('select count(*)::int n from units where connection_id=$1',[conn.id])
 check(n<500,'Too many units.',409)
 const user=randomUUID()
 await tx.query('insert into auth.users(id) values($1)',[user])
 await tx.query("insert into accounts(id,role,label) values($1,'ambulance',$2)",[user,b.label])
 await tx.query(`insert into units(user_id,service,label,kind,lat,lng,on_duty,partner_busy,seen_at,partner_at,connection_id,external_id,import_id)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[user,conn.name,b.label,b.kind,b.lat,b.lng,b.state!=='off',b.state==='busy',past(b.at),b.at,conn.id,external,importId??null])
}
const unit:Handler=async({tx,conn,id,body})=>{
 const external=s.short.parse(id),b=s.partnerUnit.parse(body)
 fresh(b.at)
 const [u]=await tx.query<{id:string;old:boolean}>('select id,partner_at>$3 old from units where connection_id=$1 and external_id=$2 for update',[conn.id,external,b.at])
 if(u?.old)return stale
 if(!u)await saveUnit(tx,conn,external,b)
 else await tx.query(`update units set label=$2,kind=$3,lat=$4,lng=$5,on_duty=$6,partner_busy=$7,seen_at=$8,partner_at=$9,service=$10 where id=$1`,
  [u.id,b.label,b.kind,b.lat,b.lng,b.state!=='off',b.state==='busy',past(b.at),b.at,conn.name])
 return {body:{result:'ok'}}
}
const hospital:Handler=async({tx,conn,id,body})=>{
 const b=s.partnerHospital.parse(body)
 fresh(b.at)
 const [h]=await tx.query<{old:boolean|null}>('select partner_status_at>$3 old from facilities where id=$1 and connection_id=$2 for update',[s.id.parse(id),conn.id,b.at])
 check(h,'This hospital is not tied to your connection.')
 if(h.old)return stale
 await tx.query('update facilities set partner_status=$2,partner_status_at=$3 where id=$1',[id,b.status,b.at])
 return {body:{result:'ok'}}
}
const calls:[string,RegExp,string,string,Handler][]=[
 ['POST',/^\/v1\/emergencies$/,'emergencies','emergency',newEmergency],
 ['PATCH',/^\/v1\/emergencies\/([^/]+)$/,'emergencies','update',change],
 ['POST',/^\/v1\/emergencies\/([^/]+)\/respond$/,'emergencies','respond',respond],
 ['POST',/^\/v1\/emergencies\/([^/]+)\/status$/,'emergencies','status',step],
 ['PUT',/^\/v1\/units\/([^/]+)$/,'units','unit',unit],
 ['PUT',/^\/v1\/hospitals\/([^/]+)\/status$/,'hospitals','hospital',hospital],
 ...hospitalCalls
]
// What control reads in the message log. Built from known safe fields only; long numbers may be phones.
function summary(type:string,id:string,body:unknown,result?:object){
 const b=(body??{}) as Record<string,unknown>,r=result as {result?:string;code?:string}|undefined
 const parts=[type,b.external_id??b.unit_external_id??(type==='unit'?id:undefined),type==='emergency'?b.kind:undefined,b.state,b.status,
  b.yes===true?'yes':b.yes===false?'no':undefined,r?.code,r?.result]
 return parts.filter(x=>typeof x==='string'&&x).join(' ').replace(/\+?\d[\d ()-]{6,}\d/g,'[number hidden]').slice(0,200)
}

// One entrance for calls they push and calls we pull. A pulled call saves its position in the same
// transaction, so a restart can neither lose it nor run it twice.
export async function handle(db:DB,g:Gateway,connId:string,method:string,path:string,body:unknown,seq?:number):Promise<{status:number;body:object}>{
 let id='',second=''
 const call=calls.find(([m,re])=>m===method&&re.test(path)),type=call?.[3]??'unknown'
 const note=async(tx:Tx,status:string,text:string,error?:string)=>{
  await tx.query('insert into inbox(connection_id,type,summary,status,error) values($1,$2,$3,$4,$5)',[connId,type,text,status,error??null])
  await tx.query('update connections set in_count=in_count+1,last_seen=now(),pull_cursor=greatest(pull_cursor,$2) where id=$1',[connId,seq??0])
 }
 try{
  check(call,'Not found.',404)
  try{[id,second]=[1,2].map(n=>decodeURIComponent(path.match(call[1])![n]??''))}catch{throw new Problem('Check the address.')}
  return await db.transaction(async tx=>{
   // Holding this row keeps one partner's calls in order, and makes "off" wait for nothing and miss nothing.
   const [conn]=await tx.query<Conn>('select id,name,is_on "on",scopes from connections where id=$1 for no key update',[connId])
   check(conn?.on,'This connection is off.')
   check(conn.scopes.includes(call[2]),'This connection may not do that.')
   await tx.query("select set_config('app.origin',$1,true)",[connId])
   const r=await call[4]({tx,conn,g,id,second,body:body??{}})
   await note(tx,r.log??'ok',summary(type,id,body,r.body))
   return {status:r.status??200,body:r.body}
  })
 }catch(e){
  const {code,error}=explain(e)
  if(code===500)throw e
  const off=e instanceof Problem&&e.message==='This connection is off.'
  if(!(off&&seq!==undefined))await db.transaction(tx=>note(tx,'refused',summary(type,id,body),error))
  if(off&&seq!==undefined)throw e
  return {status:code,body:{error}}
 }
}

export function partnerApi(app:FastifyInstance,db:DB,g:Gateway,limit:(key:string,n:number)=>void,publish:()=>void,roads:Roads){
 async function who(key:unknown,ip:string,units=false){
  limit('v1:'+ip,3000)
  const [c]=typeof key==='string'&&key.length<=200?await db.query<Conn>('select id,name,is_on "on",scopes from connections where key_hash=$1',[hash(key)]):[]
  if(!c)limit('v1bad:'+ip,60)
  check(c,'Invalid partner key.',401)
  limit((units?'v1units:':'v1calls:')+c.id,units?600:120)
  return c
 }
 app.get('/v1/health',async req=>{
  const c=await who(req.headers['x-zimma-key'],req.ip)
  await db.query('update connections set last_seen=now() where id=$1',[c.id])
  return {ok:true,partner:c.name,on:c.on}
 })
 app.get('/v1/changes',async req=>{
  const c=await who(req.headers['x-zimma-key'],req.ip)
  const q=req.query as Record<string,string>,int=(v:string|undefined,d:number)=>{
   const n=v===undefined?d:Number(v)
   check(Number.isSafeInteger(n)&&n>=0,'Check after and limit.',400)
   return n
  }
  const after=int(q.after,0),max=Math.min(500,Math.max(1,int(q.limit,100)))
  return db.transaction(async tx=>{
   const [now]=await tx.query<{webhook_url:string|null}>('select webhook_url from connections where id=$1 and is_on for no key update',[c.id])
   check(now,'This connection is off.')
   // Without a webhook, asking for what comes after N proves they have everything up to N. With one, it
   // proves they caught up on the messages we gave up on.
   const got=await tx.query("update changes set state='ok',error=null where connection_id=$1 and seq<=$2 and state=any($3::text[]) returning seq",[c.id,after,now.webhook_url?['failed']:['failed','waiting']])
   await tx.query('update connections set last_seen=now(),out_count=out_count+$2 where id=$1',[c.id,got.length])
   const rows=await tx.query<{seq:string}>(`select x.seq,x.type,x.at,x.data from changes x join connections k on k.id=x.connection_id
    where x.connection_id=$1 and x.seq>$2 and (change_scope(x.type) is null or change_scope(x.type)=any(k.scopes)) order by x.seq limit $3`,[c.id,after,max+1])
   const items=rows.slice(0,max).map(r=>({...r,seq:Number(r.seq)}))
   return {items,next:items.at(-1)?.seq??after,more:rows.length>max}
  })
 })
 hospitalReads(app,db,req=>who(req.headers['x-zimma-key'],req.ip),roads)
 app.route({method:['POST','PATCH','PUT'],url:'/v1/*',handler:async(req,reply)=>{
  const path=req.url.split('?')[0]
  const c=await who(req.headers['x-zimma-key'],req.ip,req.method==='PUT'&&path.startsWith('/v1/units/'))
  const r=await handle(db,g,c.id,req.method,path,req.body)
  publish()
  return reply.code(r.status).send(r.body)
 }})
}
