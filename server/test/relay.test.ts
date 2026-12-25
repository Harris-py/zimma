import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {center} from '../src/db.ts'
import {seal} from '../src/relay.ts'
import {start} from './help.ts'

test('a sealed alert brought by other phones',async t=>{
 const {app}=await start();t.after(()=>app.close())
 const post=(url:string,body:object,token?:string)=>app.inject({method:'POST',url:'/api/'+url,payload:body,headers:token?{authorization:'Bearer '+token}:{}})
 const phone=async(deviceId:string)=>(await post('device',{deviceId})).json().token as string
 const key=(await app.inject('/api/config')).json().relayKey as string
 const carrier=await phone('carrier-'+randomUUID()),second=await phone('carrier-'+randomUUID())
 const control=(await post('login',{account:'control',pin:'demo'})).json().token as string
 const all=async(token:string)=>(await app.inject({url:'/api/state',headers:{authorization:'Bearer '+token}})).json().emergencies as {id:string;clientId?:string;status:string}[]
 const deviceId='hurt-'+randomUUID(),clientId=randomUUID()
 const body={clientId,kind:'crash',...center,locationAt:new Date().toISOString(),sensor:{peakG:6,freeFallMs:0,spin:0,speedKmh:40}}
 const s=seal(key,JSON.stringify({deviceId,body}))

 assert.equal((await post('relay',{sealed:s.sealed})).statusCode,401,'the carrier must be signed in')
 const before=(await all(control)).length
 const r=await post('relay',{sealed:s.sealed},carrier)
 assert.equal(r.statusCode,200,r.body)
 // The carrier learns nothing. Only the sender can open the receipt.
 assert.deepEqual(Object.keys(r.json()),['receipt'])
 assert.ok(!r.body.includes(clientId)&&!s.sealed.includes(deviceId))
 assert.equal(s.read(r.json().receipt).clientId,clientId)
 assert.throws(()=>seal(key,'x').read(r.json().receipt))
 assert.deepEqual((await all(carrier)).filter(e=>e.clientId===clientId),[])

 // Twenty more deliveries by two phones, at once, are still one emergency.
 const many=await Promise.all(Array.from({length:20},(_,i)=>post('relay',{sealed:s.sealed},i%2?carrier:second)))
 assert.ok(many.every(x=>x.statusCode===200))
 assert.equal((await all(control)).length,before+1)
 // The history says who brought it, but not when a phone brings its own.
 const history=async(id:string)=>JSON.stringify((await all(control)).find(e=>e.id===id))
 const alone='alone-'+randomUUID(),seen=new Set((await all(control)).map(e=>e.id))
 const far={...body,clientId:randomUUID(),lat:center.lat+.05}
 assert.equal((await post('relay',{sealed:seal(key,JSON.stringify({deviceId:alone,body:far})).sealed},await phone(alone))).statusCode,200)
 const fresh=(await all(control)).find(e=>!seen.has(e.id));assert.ok(fresh)
 assert.doesNotMatch(await history(fresh.id),/Brought by another phone/)
 assert.ok((await Promise.all([...seen].map(history))).some(h=>/Brought by another phone/.test(h)))
 // The first phone gets internet again and sends it itself.
 const hurt=await phone(deviceId),own=await post('emergencies',body,hurt)
 assert.equal(own.statusCode,200,own.body)
 assert.equal((await all(control)).length,before+2)
 assert.notEqual(own.json().status,'checking','nobody answered for 30 seconds, so it is open already')

 // Changed on the way, for another server, too big, too old, or not an alert: refused, and nothing is created.
 const bytes=Buffer.from(s.sealed,'base64');bytes[100]^=1
 const old=seal(key,JSON.stringify({deviceId,body:{...body,clientId:randomUUID(),locationAt:new Date(Date.now()-2*86400000).toISOString()}}))
 for(const bad of [bytes.toString('base64'),'AAAA','',s.sealed.slice(0,60),seal((await other()),'{}').sealed,seal(key,'not json').sealed,seal(key,'{"deviceId":"x"}').sealed,old.sealed,'A'.repeat(20000)]){
  const x=await post('relay',{sealed:bad},carrier)
  assert.ok(x.statusCode>=400&&x.statusCode<500,x.statusCode+' '+bad.slice(0,20))
 }
 assert.equal((await all(control)).length,before+2)
})
async function other(){const {app}=await start(),k=(await app.inject('/api/config')).json().relayKey as string;await app.close();return k}
