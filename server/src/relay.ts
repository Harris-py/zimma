import {createCipheriv,createDecipheriv,createECDH,hkdfSync,randomBytes} from 'node:crypto'
import {z} from 'zod'
import type {DB,Tx} from './db.ts'
import {identity} from './auth.ts'
import {check,iso} from './view.ts'
import {notifyContacts,type Gateway} from './outbox.ts'
import * as rescue from './rescue.ts'
import {phoneCall,short} from './schema.ts'

// A phone without internet hands its alert to any Zimma phone near it, over Bluetooth. That phone brings it here.
// Sealed for this server: the carrier sees no place, no name and no reason. Seal.kt in the Android app does the same.
// Envelope: version 1, the sender's one-time P-256 public key (65), iv (12), AES-256-GCM text and tag.
const version=1,point=65
export const maxSealed=8192
export async function relayKey(db:DB,given=process.env.RELAY_KEY){
 const ec=createECDH('prime256v1')
 if(given)ec.setPrivateKey(Buffer.from(given,'base64'))
 else{
  await db.query('insert into relay_key(secret) values($1) on conflict do nothing',[fresh()])
  ec.setPrivateKey(Buffer.from((await db.query<{secret:string}>('select secret from relay_key'))[0].secret,'base64'))
 }
 return ec
}
function fresh(){const e=createECDH('prime256v1');e.generateKeys();return e.getPrivateKey('base64')}
const derive=(shared:Buffer,from:Buffer,use:'help'|'receipt')=>Buffer.from(hkdfSync('sha256',shared,from,'zimma-relay-1 '+use,32))
function lock(key:Buffer,text:string){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv)
 return Buffer.concat([iv,c.update(text,'utf8'),c.final(),c.getAuthTag()])
}
export function unlock(key:Buffer,box:Buffer){
 const d=createDecipheriv('aes-256-gcm',key,box.subarray(0,12))
 d.setAuthTag(box.subarray(-16))
 return Buffer.concat([d.update(box.subarray(12,-16)),d.final()]).toString('utf8')
}
type Key=Awaited<ReturnType<typeof relayKey>>
export function open(key:Key,raw:string){
 const b=Buffer.from(raw,'base64')
 check(b.length>1+point+28&&b.length<=maxSealed&&b[0]===version,'This alert cannot be read here.')
 const from=b.subarray(1,1+point)
 try{
  const shared=key.computeSecret(from)
  return {text:unlock(derive(shared,from,'help'),b.subarray(1+point)),receipt:(v:object)=>lock(derive(shared,from,'receipt'),JSON.stringify(v)).toString('base64')}
 }catch{check(false,'This alert cannot be read here.')}
 throw Error()
}
// What the phone does, for tests: seal for the server, then open the receipt.
export function seal(publicKey:string,text:string){
 const e=createECDH('prime256v1'),from=e.generateKeys(),shared=e.computeSecret(Buffer.from(publicKey,'base64'))
 return {sealed:Buffer.concat([Buffer.from([version]),from,lock(derive(shared,from,'help'),text)]).toString('base64'),
  read:(receipt:string)=>JSON.parse(unlock(derive(shared,from,'receipt'),Buffer.from(receipt,'base64')))}
}
export const carried=z.object({sealed:z.string().max(maxSealed*2)})
const inside=z.object({deviceId:short,body:phoneCall})
const day=86400000
// Many phones may bring the same alert, and the first phone may send it itself later. clientId keeps it one emergency.
export async function deliver(tx:Tx,g:Gateway,key:Key,raw:string,carrier:string){
 const o=open(key,raw)
 let json:unknown
 try{json=JSON.parse(o.text)}catch{check(false,'This alert cannot be read here.')}
 const {deviceId,body}=inside.parse(json)
 check(Date.now()-Date.parse(body.locationAt)<day,'This alert is too old.',410)
 const owner=await identity(tx,'device:'+deviceId)
 const [before]=await tx.query('select 1 from submission_keys where owner_id=$1 and client_id=$2',[owner,body.clientId])
 // Medical cards of family members are matched by the phone itself, never through another phone.
 const id=await rescue.report(tx,g,owner,{...body,forFamily:undefined,forFamilyName:undefined},['fall','crash'].includes(body.kind)?'sensor':'app',body.note?.startsWith('Location unknown. Phone the sender.'))
 const [i]=await tx.query<{status:string;code:string}>('select status,code from incidents where id=$1',[id])
 // It is only handed over after the 30 seconds without an answer, so it is not asked again.
 if(i.status==='checking'){
  await tx.query('select open_check($1)',[id])
  await notifyContacts(tx,g,id)
 }
 // A phone may bring its own sealed alert once it has internet again. That is not another phone.
 if(!before&&owner!==carrier)await rescue.log(tx,id,'Brought by another phone nearby. The sender had no internet.','Zimma',true)
 return {receipt:o.receipt({clientId:body.clientId,at:iso()})}
}
