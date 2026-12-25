// Control's side of connections, CSV import, shared screens and the family page.
import type {FastifyInstance} from 'fastify'
import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import type {Connection,Me,Message} from '../../shared/types.ts'
import type {DB,Tx} from './db.ts'
import {hash,identity} from './auth.ts'
import {connect,hint,newKey,newSecret,saveUnit,type Conn} from './partner.ts'
import type {Links} from './deliver.ts'
import type {Route} from './routes.ts'
import type {Roads} from './roads.ts'
import {roadMinutes} from './junctions.ts'
import {address} from './reach.ts'
import * as rescue from './rescue.ts'
import * as s from './schema.ts'
import {check,emergencies,hospitals,iso,Problem,units} from './view.ts'

const everything:Me={id:'00000000-0000-0000-0000-000000000000',role:'control',label:''}
const coarse=(n:number)=>+n.toFixed(2)

async function connections(tx:Tx,id?:string){
 const rows=await tx.query<Connection>(`select c.id,c.name,c.is_on "on",c.scopes,c.webhook_url "webhookUrl",c.pull_url "pullUrl",c.key_hint "keyHint",
  c.last_seen "lastSeen",c.in_count "in",c.out_count "out",
  (select count(*)::int from changes where connection_id=c.id and state='waiting') waiting,
  (select count(*)::int from changes where connection_id=c.id and state='failed') failed
  from connections c where $1::uuid is null or c.id=$1 order by c.created_at`,[id??null])
 return rows.map(c=>({...c,webhookUrl:c.webhookUrl??undefined,pullUrl:c.pullUrl??undefined,lastSeen:c.lastSeen??undefined}))
}
async function one(tx:Tx,id:string){
 const [c]=await connections(tx,id)
 check(c,'Connection not found.',404)
 return c
}

export function csv(text:string){
 const rows:string[][]=[]
 let row:string[]=[],cell='',quoted=false
 const t=text.replace(/^\uFEFF/,'')
 for(let i=0;i<t.length;i++){
  const ch=t[i]
  if(quoted){
   if(ch!=='"')cell+=ch
   else if(t[i+1]==='"'){cell+='"';i++}
   else quoted=false
  }else if(ch==='"'&&!cell.trim()){quoted=true;cell=''}
  else if(ch===','){row.push(cell);cell=''}
  else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell=''}
  else if(ch!=='\r')cell+=ch
 }
 check(!quoted,'A quote in the file is never closed.',400)
 if(cell||row.length){row.push(cell);rows.push(row)}
 return rows.map(r=>r.map(c=>c.trim())).filter(r=>r.some(Boolean))
}
class DryRun extends Error{constructor(readonly result:object){super('dry run')}}
const number=z.string().min(1).transform(Number)
const unitRow=z.object({external_id:s.short,label:s.short,kind:z.enum(['ambulance','motorbike','transport']).default('ambulance'),
 lat:number.pipe(s.lat),lng:number.pipe(s.lng),state:z.enum(['free','busy','off']).default('off')})
const pastRow=z.object({external_id:s.short,kind:s.partnerKind,lat:number.pipe(s.lat),lng:number.pipe(s.lng),happened_at:s.timestamp,
 closed_at:s.timestamp.optional(),people:number.pipe(z.int().min(1).max(1000)).default(1),note:s.text.optional()})

async function load(tx:Tx,conn:Conn,what:'units'|'past_emergencies',text:string){
 const [head,...rows]=csv(text)
 check(head,'The file is empty.',400)
 check(rows.length<=2000,'Send at most 2000 rows at a time.',400)
 const names=head.map(h=>h.toLowerCase())
 const needed=what==='units'?['external_id','label','lat','lng']:['external_id','kind','lat','lng','happened_at']
 const missing=needed.filter(n=>!names.includes(n))
 check(!missing.length,'Missing column: '+missing.join(', ')+'.',400)
 const [{id}]=await tx.query<{id:string}>('insert into imports(connection_id,what) values($1,$2) returning id',[conn.id,what])
 const known=new Set((await tx.query<{x:string}>(what==='units'?'select external_id x from units where connection_id=$1'
  :'select external_id x from partner_ids where partner=$1::text',[conn.id])).map(r=>r.x))
 const errors:{row:number;error:string}[]=[]
 let ok=0
 const owner=what==='units'?'':await identity(tx,'import:'+conn.id)
 for(const [n,cells] of rows.entries()){
  const raw=Object.fromEntries(names.map((name,i)=>[name,cells[i]||undefined])),row=n+2
  const parsed=(what==='units'?unitRow:pastRow).safeParse(raw)
  if(!parsed.success){errors.push({row,error:'Check '+(parsed.error.issues[0].path.join('.')||'this row')+'.'});continue}
  const x=parsed.data.external_id
  if(known.has(x)){errors.push({row,error:'This external_id is already here.'});continue}
  if('label' in parsed.data){
   if(known.size>=500){errors.push({row,error:'Too many units.'});continue}
   await saveUnit(tx,conn,x,{...parsed.data,at:iso()},id)
  }
  else{
   const p=parsed.data,end=p.closed_at??p.happened_at
   if(Date.parse(p.happened_at)>Date.now()||Date.parse(end)>Date.now()||Date.parse(end)<Date.parse(p.happened_at)){errors.push({row,error:'Check the times.'});continue}
   // Written as already closed. No report, no offers, nobody is asked.
   const [i]=await tx.query<{id:string}>(`insert into incidents(reporter,source,channel,kind,lat,lng,status,created_at,opened_at,location_at,closed_at,people,note,connection_id,import_id)
    values($1,'bystander','partner',$2,$3,$4,'closed',$5,$5,$5,$6,$7,$8,$9,$10) returning id`,
    [owner,p.kind==='accident'?'crash':p.kind==='medical'?'ill':p.kind,p.lat,p.lng,p.happened_at,end,p.people,p.note??null,conn.id,id])
   await tx.query('insert into partner_ids values($1,$2,$3)',[conn.id,x,i.id])
  }
  known.add(x);ok++
 }
 return {rows:rows.length,ok,errors:errors.slice(0,200),importId:id}
}
async function undo(tx:Tx,id:string){
 const [i]=await tx.query('update imports set undone_at=now() where id=$1 and undone_at is null returning id',[id])
 check(i,'This import was already undone, or does not exist.',404)
 const past=await tx.query('delete from incidents where import_id=$1 returning id',[id])
 // A unit that has since taken part in an emergency stays in the record, off duty.
 const used="exists(select 1 from incidents i where i.unit_id=u.id) or exists(select 1 from requests r where r.from_unit=u.id)"
 await tx.query(`update units u set on_duty=false where import_id=$1 and (${used})`,[id])
 await tx.query(`delete from offers where unit_id in (select id from units u where import_id=$1 and not (${used}))`,[id])
 const gone=await tx.query<{user_id:string}>(`delete from units u where import_id=$1 and not (${used}) returning user_id`,[id])
 await tx.query('delete from auth.users where id=any($1::uuid[])',[gone.map(u=>u.user_id)])
 return {removed:past.length+gone.length}
}

export function linkRoutes(app:FastifyInstance,route:Route,db:DB,links:Links,limit:(key:string,n:number)=>void,publish:()=>void,production:boolean,roads:Roads){
 const url=(raw?:string|null)=>raw?address(raw,production).href:raw
 route('GET','connections',['control'],tx=>connections(tx))
 route('POST','connections',['control'],async(tx,_m,b)=>{
  const c=s.connection.parse(b),key=newKey(),secret=newSecret()
  const id=await connect(tx,c.name,[...new Set(c.scopes)],key,secret,url(c.webhookUrl)??null,url(c.pullUrl)??null)
  return {connection:await one(tx,id),key,secret}
 })
 route('PATCH','connections/:id',['control'],async(tx,_m,b,id)=>{
  const p=s.connectionPatch.parse(b)
  const [old]=await tx.query<{on:boolean;scopes:string[]}>('select is_on "on",scopes from connections where id=$1 for no key update',[id])
  check(old,'Connection not found.',404)
  if(p.on!==undefined)await tx.query('update connections set is_on=$2,polled_at=null where id=$1',[id,p.on])
  if(p.scopes){
   await tx.query('update connections set scopes=$2 where id=$1',[id,[...new Set(p.scopes)]])
   await tx.query("delete from changes where connection_id=$1 and change_scope(type) is not null and not change_scope(type)=any($2::text[])",[id,p.scopes])
   if(p.scopes.includes('emergencies')&&!old.scopes.includes('emergencies'))await tx.query('select feed_open($1)',[id])
  }
  if(p.webhookUrl!==undefined)await tx.query('update connections set webhook_url=$2 where id=$1',[id,url(p.webhookUrl)])
  if(p.pullUrl!==undefined)await tx.query('update connections set pull_url=$2,polled_at=null where id=$1',[id,url(p.pullUrl)])
  if(p.hospitalIds){
   await tx.query('update facilities set connection_id=null,partner_status=null,partner_status_at=null where connection_id=$1 and not id=any($2::uuid[])',[id,p.hospitalIds])
   await tx.query('update facilities set connection_id=$1,partner_status=null,partner_status_at=null where id=any($2::uuid[]) and connection_id is distinct from $1',[id,p.hospitalIds])
  }
  // Going on again carries on from the first unsent message, straight away.
  if(p.on&&!old.on)await tx.query("update changes set state='waiting',tries=0,next_at=now() where connection_id=$1 and state<>'ok' and tries>0",[id])
  if(p.on===false||p.webhookUrl!==undefined||p.pullUrl!==undefined)links.halt(id)
  return one(tx,id)
 })
 route('POST','connections/:id/new-key',['control'],async(tx,_m,_b,id)=>{
  const key=newKey(),secret=newSecret()
  const rows=await tx.query('update connections set key_hash=$2,key_hint=$3,secret=$4 where id=$1 returning id',[id,hash(key),hint(key),secret])
  check(rows.length,'Connection not found.',404)
  return {key,secret}
 })
 // Two steps: save the test message, then really send it. No transaction stays open meanwhile.
 route('POST','connections/:id/test',['control'],async(tx,_m,_b,id)=>{
  const c=await one(tx,id)
  check(c.on,'Turn this connection on first.',409)
  await tx.query("select emit('test',null,null,null,$2,$1)",[id,JSON.stringify({message:'Test from Zimma'})])
  const [{seq}]=await tx.query<{seq:string}>('select seq from feed_heads where connection_id=$1',[id])
  return {c,seq}
 },async(result)=>{
  const {c,seq}=result as {c:Connection;seq:string}
  if(!c.webhookUrl&&!c.pullUrl)return {ok:false,error:'No web address is set. The test is waiting for them to collect it.'}
  const pullError=await links.now(c.id)
  if(!c.webhookUrl)return pullError?{ok:false,error:pullError}:{ok:true}
  const [m]=await db.query<{state:string;error:string|null}>('select state,error from changes where connection_id=$1 and seq=$2',[c.id,seq])
  return m?.state==='ok'?{ok:true}:{ok:false,error:m?.error??'Earlier messages are still waiting to be sent.'}
 })
 route('GET','connections/:id/messages',['control'],async(tx,_m,_b,id)=>{
  await one(tx,id)
  const rows=await tx.query<Message>(`select * from (
   (select id,at,'in' direction,type,summary,status,1 tries,error from inbox where connection_id=$1 order by at desc limit 50)
   union all (select id,at,'out',type,concat_ws(' ',type,data->>'code',data->'unit'->>'label',data->'hospital'->>'name',data->>'status'),state,tries,error
    from changes where connection_id=$1 order by at desc limit 50)) m order by at desc`,[id])   // 50 each way: we send far more than they do
  return rows.map(m=>({...m,error:m.error??undefined}))
 })
 route('POST','connections/:id/messages/:mid/retry',['control'],async(tx,_m,_b,id,params)=>{
  const rows=await tx.query("update changes set state='waiting',tries=0,next_at=now(),error=null where connection_id=$1 and id=$2 and (state='failed' or (state='waiting' and tries>0)) returning id",[id,s.id.parse(params.mid)])
  check(rows.length,'Only a message that failed to go out can be retried.',409)
  return {ok:true}
 },async r=>{links.kick();return r})

 app.post('/api/connections/:id/import',{bodyLimit:2*1024*1024},async(req,reply)=>{
  const b=z.object({what:z.enum(['units','past_emergencies']),csv:z.string().min(1),dryRun:z.boolean()}).parse(req.body)
  try{
   const r=await route.run(req,['control'],async(tx,_m,_b,id)=>{
    const [conn]=await tx.query<Conn>('select id,name,is_on "on",scopes from connections where id=$1 for no key update',[id])
    check(conn,'Connection not found.',404)
    const result=await load(tx,conn,b.what,b.csv)
    // The same code runs either way. A dry run is then rolled back whole.
    if(b.dryRun||!result.ok)throw new DryRun({...result,importId:undefined})
    return result
   })
   publish()
   return r
  }catch(e){if(e instanceof DryRun)return reply.send(e.result);throw e}
 })
 route('POST','imports/:id/undo',['control'],(tx,_m,_b,id)=>undo(tx,id))

 route('POST','share',['control'],async(tx,_m,b)=>{
  const {hours}=z.object({hours:z.number().positive().max(24)}).parse(b),token=randomBytes(32).toString('base64url')
  const [r]=await tx.query<{expires:string}>('insert into share_links values($1,now()+make_interval(secs=>$2)) returning expires',[hash(token),hours*3600])
  return {url:'/?share='+token,expiresAt:r.expires}
 })
 route('DELETE','share/:token',['control'],async(tx,_m,_b,_id,params)=>{
  await tx.query('delete from share_links where digest=$1',[hash(params.token)])
  return {ok:true}
 })
 app.get('/api/share/:token',async req=>{
  limit('share:'+req.ip,240)
  const token=(req.params as {token:string}).token
  return db.transaction(async tx=>{
   check((await tx.query('select 1 from share_links where digest=$1 and expires>now()',[hash(token)])).length,'This link has ended.',404)
   const list=(await emergencies(tx,everything)).filter(e=>!['checking','closed','false_alarm'].includes(e.status))
   // Everything is rounded, units too: an exact ambulance would point at an exact patient.
   return {now:iso(),emergencies:list.map(e=>({code:e.code,kind:e.kind,status:e.status,lat:coarse(e.lat),lng:coarse(e.lng)})),
    units:(await units(tx)).filter(u=>u.onDuty||u.busy).map(u=>({label:u.label,service:u.service,kind:u.kind,partner:u.partner,lat:coarse(u.lat),lng:coarse(u.lng),busy:u.busy})),
    hospitals:await hospitals(tx)}
  })
 })

 route('POST','emergencies/:id/family-link',['person'],async(tx,me,_b,id)=>{
  await rescue.guardPerson(tx,id,me.id)
  const token=randomBytes(32).toString('base64url')
  await tx.query('insert into watch_links values($1,$2)',[hash(token),id])
  return {url:'/?family='+token}
 })
 async function watched(tx:Tx,token:string){
  const [r]=await tx.query<{id:string;updated:string}>(`select i.id,greatest(i.created_at,i.location_at,(select max(at) from timeline where incident_id=i.id)) updated
   from watch_links w join incidents i on i.id=w.incident_id where w.digest=$1 and (i.closed_at is null or i.closed_at>now()-interval '24 hours')`,[hash(token)])
  check(r,'This link has ended.',404)
  return r
 }
 app.get('/api/family/:token',async req=>{
  limit('family:'+req.ip,240)
  return db.transaction(async tx=>{
   const r=await watched(tx,(req.params as {token:string}).token),{emergencies:[e]}=await roadMinutes(tx,roads,{emergencies:await emergencies(tx,everything,r.id)},r.id)
   const ended=['closed','false_alarm'].includes(e.status)
   const h=e.hospital&&(await hospitals(tx)).find(h=>h.id===e.hospital!.id)
   return {status:e.status,handedOver:e.times?.handedOver?true:undefined,updatedAt:r.updated,code:e.code,unit:e.unit&&!ended?{label:e.unit.label,etaMin:e.unit.etaMin}:undefined,
    hospital:h?{name:h.name,lat:h.lat,lng:h.lng}:undefined}
  })
 })
 app.post('/api/family/:token/safe',async req=>{
  limit('familysafe:'+req.ip,30)
  await db.transaction(async tx=>{
   const r=await watched(tx,(req.params as {token:string}).token)
   const [{ok}]=await tx.query<{ok:boolean}>('select family_safe($1) ok',[r.id])
   if(!ok)throw new Problem('This cannot be changed now.',409)
   await rescue.log(tx,r.id,'Family says they are safe. Control must phone to confirm.')
  })
  publish()
  return {ok:true}
 })
}
