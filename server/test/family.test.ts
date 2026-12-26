import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {center} from '../src/db.ts'
import {seal} from '../src/relay.ts'
import {blank,iso} from '../src/view.ts'
import {start,type Login} from './help.ts'

test('the family sees the emergency in their own app',async t=>{
 const api=await start();t.after(()=>api.app.close())
 const {req,call,device,state,create,login}=api
 const card=(token:string,o:object)=>call('me/profile',token,{...blank,checkedAt:iso(),share:true,...o},'PUT')
 const deviceId=randomUUID(),ali=(await call<Login>('device','',{deviceId})).token
 const [ammi,abbu,stranger]=await Promise.all([device(),device(),device()])
 await card(ali,{name:'Ali',phone:'0300 5550001',allergies:['Penicillin'],contacts:[{name:'Ammi',phone:'+92 300 5550002'},{name:'Abbu',phone:'03005550003'}]})
 await card(ammi,{name:'Ammi',phone:'03005550002',contacts:[{name:'Ali',phone:'03005550001'}]})
 await card(abbu,{name:'Abbu',phone:'03005550003'})          // has not added Ali
 await card(stranger,{name:'X',phone:'03005550009',contacts:[{name:'Ali',phone:'03005550001'}]})
 const seen=async(who:string)=>(await state(who)).family!
 assert.deepEqual(await seen(ammi),[])

 const e=await create(ali)
 const [a]=await seen(ammi)
 assert.equal(a.id,e.id);assert.equal(a.name,'Ali');assert.equal(a.status,'open');assert.equal(a.phone,'03005550001');assert.ok(a.place)
 const [b]=await seen(abbu)
 assert.equal(b.id,e.id);assert.ok(!b.phone&&!b.place,'no place or number until both have each other')
 assert.doesNotMatch(JSON.stringify([a,b]),/Penicillin|"lat"|contacts/)
 assert.deepEqual(await seen(stranger),[]);assert.deepEqual(await seen(ali),[])

 const [c,u]=await Promise.all([login('control'),login('amb1')])
 await call('emergencies/'+e.id+'/assign',c.token,{unitId:u.me.unitId})
 assert.ok((await seen(ammi))[0].unit!.etaMin>=0)
 assert.equal((await seen(ammi))[0].status,'assigned')
 await call('emergencies/'+e.id+'/close',c.token,{reason:'Test over'})
 const [over]=await seen(ammi)
 assert.equal(over.status,'closed');assert.ok(!over.place&&!over.unit)

 // No internet: another phone carries the sealed alert, and the family still sees it.
 const key=(await req('config')).json().relayKey as string,clientId=randomUUID()
 const body={clientId,kind:'crash',lat:center.lat+.06,lng:center.lng,locationAt:iso(),sensor:{peakG:6,freeFallMs:0,spin:0,speedKmh:40}}
 assert.equal((await req('relay',await device(),{sealed:seal(key,JSON.stringify({deviceId,body})).sealed})).statusCode,200)
 assert.equal((await seen(ammi)).filter(x=>x.status==='open'&&x.kind==='crash').length,1)
 // Sharing off means nobody in the family is told.
 await card(ali,{name:'Ali',phone:'03005550001',share:false,contacts:[{name:'Ammi',phone:'03005550002'}]})
 assert.deepEqual(await seen(ammi),[])
})
