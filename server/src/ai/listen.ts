// One voice note at a time, in the background. Help never waits for this, and it changes nothing in the emergency.
import type {DB} from '../db.ts'
import type {Ears} from './hear.ts'
import {crewSigns,signs} from './signs.ts'

export function listen(db:DB,ears:Ears|undefined,publish:()=>void){
 let busy:Promise<void>|undefined,rest=0
 async function next(){
  // A note cut off by a restart is taken again. After three tries it is left for a person.
  const [m]=await db.query<{id:string;content:Uint8Array;tries:number;crew:boolean}>(`select m.id,m.content,coalesce(h.tries,0) tries,exists(select 1 from accounts a where a.id=m.owner_id and a.role='ambulance') crew from media m join incidents i on i.id=m.incident_id
    left join hearings h on h.media_id=m.id where m.kind='voice' and i.status not in ('closed','false_alarm') and (h.media_id is null or h.state='waiting') order by m.at limit 1`)
  if(!m)return
  if(!await ears!.ready()){rest=Date.now()+10000;return}
  const put=(state:string,body:string|null,found:object[]=[])=>db.query(`insert into hearings(media_id,state,body,signs,tries) select $1,$2,$3,$4::jsonb,$5 where exists(select 1 from media where id=$1)
    on conflict(media_id) do update set state=excluded.state,body=excluded.body,signs=excluded.signs,tries=excluded.tries,at=now()`,[m.id,state,body,JSON.stringify(found),m.tries+1])
  await put('waiting',null);publish()
  try{
   const text=await ears!.hear(m.content,m.crew)
   await put(text?'done':'unclear',text||null,m.crew?crewSigns(text):signs(text))
  }catch{
   if(m.tries+1>=3)await put('failed',null);else rest=Date.now()+5000
  }
  publish()
 }
 return {
  kick(){if(ears&&!busy&&Date.now()>=rest)busy=next().catch(()=>{rest=Date.now()+10000;console.error('Voice notes to text is not working. Notes can still be played.')}).finally(()=>busy=undefined)},
  async stop(){await busy}}
}
