import type {DB,Tx} from './db.ts'
import {network} from './view.ts'
import {flush,notifyContacts,type Gateway} from './outbox.ts'
import {simulate} from './simulator.ts'
import type {Links} from './deliver.ts'
import type {Roads} from './roads.ts'
import {tickSignals} from './junctions.ts'
import type {listen} from './ai/listen.ts'

// The first six seeded hospitals have logins, so simulated alone is not
// enough to identify the demo inventory. Never date a partner's data for it.
export async function refreshDemo(tx:Tx,startup=false){
 const changed=await tx.query(`with demo as (
   select id from facilities f where f.name like '% (demo)' and f.connection_id is null
    and ($1 or not exists(select 1 from staff s join sessions t on t.owner_id=s.user_id
      where s.active and s.facility_id=f.id and t.expires>now()))
  ), services as (
   update rules set updated_at=now() where facility_id in (select id from demo)
    and ($1 or updated_at<now()-interval '1 hour') returning 1
  ), inventory as (
   update beds set updated_at=now() where facility_id in (select id from demo)
    and ($1 or updated_at<now()-interval '1 hour') returning 1
  ), stock as (
   update blood_stock set updated_at=now() where facility_id in (select id from demo)
    and ($1 or updated_at<now()-interval '1 hour') returning 1
  ) select * from services union all select * from inventory union all select * from stock limit 1`,[startup])
 return changed.length>0
}

export function worker(db:DB,g:Gateway,publish:()=>void,links:Links,roads:Roads,demo:boolean,ears?:ReturnType<typeof listen>){
 let ticks=0
 let current:Promise<void>|undefined,delivery:Promise<void>|undefined,online=false
 let timer:NodeJS.Timeout
 async function work(){
   const change=await db.transaction(async tx=>{
    const [{result}]=await tx.query<{result:{opened:string[];changed:boolean}}>('select maintain_live() result')
    for(const id of result.opened)await notifyContacts(tx,g,id)
    // Control was asked above to step in. The person who waits must be able to read it too, once for each job.
    const lost=await tx.query(`insert into timeline(incident_id,who,body) select i.id,'Zimma',$1 from incidents i join units u on u.id=i.unit_id
     where i.status='assigned' and not u.on_duty and not exists(select 1 from timeline where incident_id=i.id and body=$1 and at>=i.accepted_at) returning 1`,
     ['Contact with the ambulance was lost. The control room has been told.'])
    const next=await network(tx)
    const refreshed=demo&&ticks%60===0&&await refreshDemo(tx)
    const changed=result.changed||lost.length>0||next!==online||refreshed
    online=next
    return changed
   })
   if(change)publish()
   if(!delivery)delivery=flush(db,g,publish).catch(()=>console.error('SMS queue unavailable.')).finally(()=>delivery=undefined)
   try{
    if(await simulate(db,roads))publish()
    if(await tickSignals(db,roads))publish()
   }
   finally{
    // Connected partners are told even if the simulator had trouble.
    await db.transaction(async tx=>{
     await tx.query('select feed_tick()')
     if(ticks++%60===0)await tx.query('select feed_prune()')
    })
    links.kick()
    ears?.kick()
   }
 }
 function tick(){return current??=work().finally(()=>current=undefined)}
 return {tick,start(){timer=setInterval(()=>void tick().catch(()=>console.error('Server timer failed. Retrying.')),1000)},
   async stop(){clearInterval(timer);await current?.catch(()=>{});await delivery;await ears?.stop();await links.stop()}}
}
