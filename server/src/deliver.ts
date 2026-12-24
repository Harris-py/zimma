import {createHmac} from 'node:crypto'
import {z} from 'zod'
import type {DB} from './db.ts'
import type {Gateway} from './outbox.ts'
import {handle} from './partner.ts'
import {reach,trouble} from './reach.ts'

export const sign=(secret:string,time:string,raw:string)=>'v1='+createHmac('sha256',secret).update(time+'.'+raw).digest('hex')
const waits=[1,5,30,120,600]
interface Job {seq:string;id:string;type:string;at:Date|string;data:object;tries:number;url:string;secret:string}
const feed=z.object({items:z.array(z.object({seq:z.int().min(0),method:z.string(),path:z.string().max(500),body:z.unknown()})).max(500),next:z.int().min(0)})

export function deliver(db:DB,g:Gateway,publish:()=>void,production:boolean){
 const running=new Map<string,{stop:AbortController;done:Promise<void>}>()
 const pullErrors=new Map<string,string>()
 let closed=false
 // Take the oldest waiting message and count the try before sending. After a crash it is sent again with the
 // same X-Zimma-Id. Later ones wait while it is retried. After the last try it is failed and the rest go on;
 // the partner sees the gap in seq and reads the missing one from /v1/changes.
 async function claim(id:string){
  return db.transaction(async tx=>{
   const [k]=await tx.query<{url:string;secret:string}>('select webhook_url url,secret from connections where id=$1 and is_on and webhook_url is not null for no key update',[id])
   if(!k)return
   const [head]=await tx.query<{seq:string;ready:boolean}>("select seq,next_at<=now() ready from changes where connection_id=$1 and state='waiting' order by seq limit 1",[id])
   if(!head?.ready)return
   const [job]=await tx.query<Job>(`update changes set tries=tries+1,next_at=now()+make_interval(secs=>($3::int[])[least(tries+1,5)])
    where connection_id=$1 and seq=$2 returning seq,id,type,at,data,tries`,[id,head.seq,waits])
   return {...job,...k}
  })
 }
 async function push(id:string,stop:AbortSignal){
  for(let n=0;n<500&&!stop.aborted;n++){
   const job=await claim(id)
   if(!job)return
   let error=''
   try{
    const raw=JSON.stringify({seq:Number(job.seq),type:job.type,at:new Date(job.at).toISOString(),data:job.data})
    const time=String(Math.floor(Date.now()/1000))
    const res=await reach(job.url,{method:'POST',body:raw,production,signal:stop,
     headers:{'X-Zimma-Id':job.id,'X-Zimma-Time':time,'X-Zimma-Signature':sign(job.secret,time,raw)}})
    if(res.status<200||res.status>299)error='They answered '+res.status+'.'
   }catch(e){
    if(stop.aborted){   // Turned off or shutting down. This was not a failed try.
     await db.query("update changes set tries=greatest(0,tries-1),next_at=now() where connection_id=$1 and seq=$2 and state='waiting'",[id,job.seq])
     return
    }
    error=trouble(e)
   }
   await db.transaction(async tx=>{
    await tx.query('update changes set state=$3,error=$4 where connection_id=$1 and seq=$2',[id,job.seq,!error?'ok':job.tries>waits.length?'failed':'waiting',error||null])
    if(!error)await tx.query('update connections set out_count=out_count+1 where id=$1',[id])
   })
   publish()
   if(error&&job.tries<=waits.length)return
  }
 }
 async function pull(id:string,stop:AbortSignal,now=false){
  const [k]=await db.query<{url:string;cursor:string}>(`update connections set polled_at=now() where id=$1 and is_on and pull_url is not null
   and ($2 or polled_at is null or polled_at<=now()-interval '5 seconds') returning pull_url url,pull_cursor "cursor"`,[id,now])
  if(!k)return
  let error=''
  try{
   const cursor=Number(k.cursor),u=new URL(k.url)
   u.searchParams.set('after',String(cursor))
   const res=await reach(u.href,{method:'GET',production,signal:stop,max:1024*1024})
   if(res.status!==200)error='They answered '+res.status+'.'
   else{
    const parsed=feed.safeParse(await Promise.resolve(res.body).then(JSON.parse).catch(()=>null))
    if(!parsed.success)error='Their list could not be read.'
    else{
     const items=parsed.data.items.filter(i=>i.seq>cursor).sort((a,b)=>a.seq-b.seq)
     for(const i of items){
      if(stop.aborted)return
      await handle(db,g,id,i.method,i.path,i.body,i.seq)
     }
     if(items.length)publish()
     else await db.query('update connections set pull_cursor=greatest(pull_cursor,$2),last_seen=now() where id=$1',[id,parsed.data.next])
    }
   }
  }catch(e){
   if(stop.aborted)return
   error=trouble(e)
  }
  // Written once when trouble starts, not every 5 seconds.
  if(error&&pullErrors.get(id)!==error){
   await db.query("insert into inbox(connection_id,type,summary,status,error) values($1,'pull','Asked for their changes','failed',$2)",[id,error])
   publish()
  }
  if(error)pullErrors.set(id,error);else pullErrors.delete(id)
 }
 function start(id:string,now=false){
  const old=running.get(id)
  if(old)return old.done
  const stop=new AbortController()
  const done=Promise.all([push(id,stop.signal),pull(id,stop.signal,now)]).then(()=>{},()=>console.error('A partner connection had a problem. Retrying.'))
   .finally(()=>{if(running.get(id)?.stop===stop)running.delete(id)})
  running.set(id,{stop,done})
  return done
 }
 // Each partner has its own queue, so a slow one never delays another.
 async function run(now=false){
  if(closed)return
  const list=await db.query<{id:string}>('select id from connections where is_on and (webhook_url is not null or pull_url is not null)')
  await Promise.all(list.map(c=>start(c.id,now)))
 }
 return {run,
  kick(){void run().catch(()=>console.error('Partner connections unavailable.'))},
  halt(id:string){running.get(id)?.stop.abort()},
  // Finish whatever is under way, then go once more, so a test message is really tried now.
  async now(id:string){await running.get(id)?.done;await start(id,true);return pullErrors.get(id)},
  async stop(){closed=true;const all=[...running.values()];for(const r of all)r.stop.abort();await Promise.all(all.map(r=>r.done))}}
}
export type Links=ReturnType<typeof deliver>
