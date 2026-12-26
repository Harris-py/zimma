import type {DB,Tx} from './db.ts'
import type {Profile,Sms} from '../../shared/types.ts'

// Two ways out: a SIM in an Android phone (url, user, pass) or Twilio (SMS, calls, or WhatsApp). Twilio wins when both are set.
export interface Twilio {sid:string; token:string; from:string; call?:boolean; api?:string}
export interface Gateway {url?:string; user?:string; pass?:string; key?:string; number?:string; twilio?:Twilio; dropTests?:boolean}
const ready=(g:Gateway)=>!!g.twilio||!!(g.url&&g.user&&g.pass)
const whatsapp=(t?:Twilio)=>!!t?.from.startsWith('whatsapp:')
// Twilio needs the full number. 0300 1234567 is a number in Pakistan.
export const full=(n:string)=>'+'+(n.startsWith('+')?n.slice(1):n.startsWith('00')?n.slice(2):/^92\d{9,}$/.test(n)?n:'92'+n.replace(/^0+/,'')).replace(/^920+/,'92')
const CALL='Phone call: '
const xml=(s:string)=>s.replace(/[\x00-\x1f\ufffe\uffff]/g,' ').replace(/[<>&"']/g,c=>`&#${c.charCodeAt(0)};`)
async function twilio(t:Twilio,to:string,body:string){
 const wa=whatsapp(t),call=body.startsWith(CALL)
 if(wa&&call)return false
 const say=`<Say>${xml(body.slice(CALL.length))}</Say>`
 const res=await fetch(`${t.api??'https://api.twilio.com'}/2010-04-01/Accounts/${encodeURIComponent(t.sid)}/${call?'Calls':'Messages'}.json`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{authorization:'Basic '+Buffer.from(t.sid+':'+t.token).toString('base64')},
  body:new URLSearchParams({To:(wa?'whatsapp:':'')+full(to),From:t.from,...(call?{Twiml:`<Response>${say}<Pause length="1"/>${say}</Response>`}:{Body:body})})})
 await res.body?.cancel()
 return res.ok
}
// Null means: never text this. The rule is number 1 under "Rulings" in CONTRACT.md. What is left after the
// country prefix must also be long enough to be a real subscriber, which stops 0092 42 15.
const emergency=/^(?:1122|15|16|115|130|911|112|1020)$|^\d{2,4}(?:1122|1020|115|130|911|112)$/
export function phone(raw:string){
 const s=raw.normalize('NFKC').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).trim()
 if(!/^\+?[\d\s().-]+$/.test(s))return null
 const digits=s.replace(/\D/g,''),left=digits.replace(/^(?:00)?92/,'').replace(/^0+/,'')
 if(left.length<7||digits.length>15||(left.length<=7&&emergency.test(left)))return null
 return (s.startsWith('+')?'+':'')+digits
}
// A private link is only kept as long as the message still has to go out.
const hidden=(text:string)=>text.replace(/locate=[\w-]+/g,'locate=(hidden)')
export async function queue(tx:Tx,g:Gateway,number:string,text:string,id:string):Promise<Sms['status']>{
 const to=phone(number)
 const status=!to?'failed':ready(g)?'queued':'not_configured'
 await tx.query("insert into sms_log(direction,number,body,status,incident_id) values('out',$1,$2,$3,$4)",[to??number,status==='queued'?text:hidden(text),status,id])
 return status
}
export async function notifyContacts(tx:Tx,g:Gateway,id:string){
 const rows=await tx.query<{data:Profile;code:string;lat:number;lng:number;unknown:boolean}>(`
  select p.data,i.code,i.lat,i.lng,i.unknown_location unknown from incidents i join incident_reports r on i.id=r.incident_id
    join profiles p on p.owner_id=r.reporter where i.id=$1 and not i.sim and (not i.demo or $2) and not r.for_other
    and p.data->>'share'='true' and not r.notified and i.status in ('open','assigned','on_scene') for update of r`,[id,!!g.dropTests],'contacts')
 for(const r of rows)for(const c of r.data.contacts){
   const who=r.data.name.slice(0,80)||'Your contact',where=r.unknown?'We do not know where they are.':`Location: https://maps.google.com/?q=${r.lat},${r.lng} .`
   await queue(tx,g,c.phone,`Zimma demo: ${who} needs help and may be hurt. Please call them now. ${where} Control has the report. Code ${r.code}.`,id)
   if(g.twilio?.call&&!whatsapp(g.twilio))await queue(tx,g,c.phone,`${CALL}This is a Zimma demo. ${who} needs help and may be hurt. Please call them now.${r.unknown?'':' Their place is in your text messages.'}`,id)
 }
 await tx.query(`update incident_reports set notified=true where incident_id=$1 and not notified
    and exists(select from incidents where id=$1 and status in ('open','assigned','on_scene'))`,[id],'told')
}

// Never hold a Postgres connection while talking to the Android phone.
export async function flush(db:DB,g:Gateway,publish:()=>void){
 if(!ready(g))return
 // A message that was already handed over may have gone out. A second call at night is worse than one marked failed.
 await db.query("update sms_log set status='failed',body=regexp_replace(body,'locate=[A-Za-z0-9_-]+','locate=(hidden)','g') where status='queued' and claimed_at<now()-interval '2 minutes'")
 const batch=await db.query<{id:string;number:string;body:string}>(`
   update sms_log set claimed_at=now() where id in
   (select id from sms_log where status='queued' and claimed_at is null
    order by at limit 10 for update skip locked) returning id,number,body`)
 await Promise.all(batch.map(async m=>{
  let status='failed'
  try{
   const to=phone(m.number)
   if(to&&g.twilio){if(await twilio(g.twilio,to,m.body))status='sent'}
   else if(to){
    const res=await fetch(g.url!.replace(/\/$/,'')+'/message',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'content-type':'application/json',authorization:'Basic '+Buffer.from(g.user+':'+g.pass).toString('base64')},
      body:JSON.stringify({textMessage:{text:m.body},phoneNumbers:[to]})})
    if(res.ok) status='sent'
    await res.body?.cancel()
   }
  }catch{/* Only the outcome belongs in the log. */}
  await db.query('update sms_log set status=$2,body=$3 where id=$1',[m.id,status,hidden(m.body)])
 }))
 if(batch.length)publish()
}
