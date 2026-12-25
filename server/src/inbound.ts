import {createHmac} from 'node:crypto'
import {z} from 'zod'
import {as,center,type Tx} from './db.ts'
import {hash,identity,same} from './auth.ts'
import {queue,type Gateway} from './outbox.ts'
import {report,safe} from './rescue.ts'
import {check,nowhere} from './view.ts'
import {kinds,short,text} from './schema.ts'

export function verify(g:Gateway,raw:Buffer,time:string,sig:string){
 check(g.key,'SMS is not set up.',503)
 const expected=createHmac('sha256',g.key).update(raw).update(time).digest('hex')
 check(same(expected,sig.toLowerCase())&&/^\d+$/.test(time)&&Math.abs(Date.now()/1000-Number(time))<=300,
    'Invalid SMS signature.',401)
}
export const webhook=z.object({id:short.optional(),deviceId:short.optional(),event:z.literal('sms:received'),
  payload:z.object({sender:short,message:text,messageId:short.optional()})})

export async function inbound(tx:Tx,g:Gateway,number:string,body:string,eventId?:string){
 const key=number.replace(/\D/g,'').replace(/^(?:0092|92|0)(?=3\d{9}$)/,'')||number
 const sender=await identity(tx,'sms:'+key)
 await as(tx,sender)
 if(eventId){
  const [old]=await tx.query("select incident_id from sms_log where webhook_id=$1",[eventId])
  if(old)return {emergencyId:old.incident_id}
 }
 const asks=/\b(?:help|not\s+safe)\b|مدد/i.test(body), isSafe=!asks&&/\bSAFE\b/i.test(body)
 const [last]=await tx.query<{id:string;code:string}>(`select i.id,i.code from incidents i join incident_reports p on i.id=p.incident_id
    where p.reporter=$1 and ($2 or p.at>=now()-interval '10 minutes') and i.status in ('open','assigned','on_scene')
    order by p.at desc limit 1 for update of i`,[sender,isSafe])
 let id:string|undefined=last?.id
 if(isSafe){
   if(id)await safe(tx,id)
 }else if(asks||/\b(?:help|zimma|fall|crash|ill|hurt|other_person)\b|مدد/i.test(body)){
   const coords=body.match(/(-?\d{1,3}(?:\.\d+)?)\s*[,،]\s*(-?\d{1,3}(?:\.\d+)?)(?:\s+(\d+))?/)
   const known=coords&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180&&!nowhere({lat:+coords[1],lng:+coords[2]})
   const p=known?{lat:+coords[1],lng:+coords[2]}:center
   const kind=kinds.find(k=>new RegExp('\\b'+k+'\\b','i').test(body))??'hurt'
   const at=new Date(Date.now()-Math.min(Number(coords?.[3]||0),525600)*60000).toISOString()
   if(!id)id=await report(tx,g,sender,{...p,kind,people:1,demo:false,locationAt:at,
     note:known?body:'Location unknown. Phone the sender.'},'sms',!known)
   else if(known){
    const [fixed]=await tx.query('update incidents set lat=$2,lng=$3,location_at=$4,unknown_location=false,note=$5,needs_human=false where id=$1 and unknown_location returning id',[id,p.lat,p.lng,at,body])
    if(fixed)await tx.query('select offer_nearest($1)',[id])
   }
 }else id=undefined
 await tx.query("insert into sms_log(direction,number,body,status,incident_id,webhook_id) values('in',$1,$2,'received',$3,$4)",[number,body,id??null,eventId??null])
 if(id&&!isSafe){
  const [{code}]=await tx.query<{code:string}>("select code from incidents where id=$1",[id])
  await queue(tx,g,number,`Zimma: we got your request ${code}. If you can, also call 1122.`,id)
 }
 return {emergencyId:id,ok:true}
}
