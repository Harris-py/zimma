import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto'
import type {Me} from '../../shared/types.ts'
import {as,type Tx} from './db.ts'
import {check} from './view.ts'
export const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
export const same=(a:string,b:string)=>timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)))
export async function identity(tx:Tx,key:string,sim=false){
  const digest=hash(key)
  await tx.query("select pg_advisory_xact_lock(hashtext($1))",[digest])
  const [a]=await tx.query<{id:string}>("select id from accounts where device_hash=$1",[digest])
  if(a)return a.id
  const id=randomUUID()
  await tx.query("insert into auth.users(id) values($1)",[id])
  await tx.query("insert into accounts(id,device_hash,role,label,sim) values($1,$2,'person',$3,$4)",[id,digest,sim?'Patient (demo)':'My phone',sim])
  return id
}
export async function authenticate(tx:Tx,token:string){
  const [row]=await tx.query<Me>(`select a.id,a.label,a.role,u.id "unitId",s.facility_id "hospitalId"
   from sessions t join accounts a on t.owner_id=a.id left join units u on u.user_id=a.id
   left join staff s on s.user_id=a.id and s.active where t.digest=$1 and t.expires>now()
   and (a.role<>'hospital' or s.facility_id is not null) and (a.role<>'ambulance' or u.id is not null)`,[hash(token)],'who')
  check(row,'Sign in again.',401)
  const me={...row,unitId:row.unitId??undefined,hospitalId:row.hospitalId??undefined}
  await as(tx,me.id)
  if(me.role!=='person'){
    await tx.query("update accounts set human_seen=now() where id=$1",[me.id])
    if(me.role==='control')await tx.query("select on_shift()")
    if(me.unitId)await tx.query("update units set seen_at=now() where id=$1",[me.unitId])
  }
  return me
}
export async function session(tx:Tx,id:string){
 const token=randomBytes(32).toString('base64url')
 await tx.query("insert into sessions(digest,owner_id) values($1,$2)",[hash(token),id])
 return {token,me:await authenticate(tx,token)}
}
