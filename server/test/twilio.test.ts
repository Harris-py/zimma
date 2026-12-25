import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {full,phone} from '../src/outbox.ts'
import {blank} from '../src/view.ts'
import {start} from './help.ts'

test('numbers get the country code',()=>{
 for(const n of ['03001234567','923001234567','00923001234567','+923001234567','+9203001234567','009203001234567'])assert.equal(full(n),'+923001234567')
 assert.equal(full('0922512345'),'+92922512345')
 assert.equal(full('922512345'),'+92922512345')
 assert.equal(phone('04201-130'),null)
 assert.equal(phone('whatsapp:1122'),null)
})
// A pretend Twilio on this computer. No test talks to the real one.
test('family gets a text and a call through Twilio, an emergency number gets neither',async t=>{
 const got:{path:string;auth?:string;form:URLSearchParams}[]=[]
 const fake=createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{got.push({path:q.url!,auth:q.headers.authorization,form:new URLSearchParams(b)});r.writeHead(201).end('{}')})})
 await new Promise<void>(done=>fake.listen(0,'127.0.0.1',done))
 const x=await start({timer:true,gateway:{twilio:{sid:'ACfake',token:'fake',from:'+15005550006',call:true,api:'http://127.0.0.1:'+(fake.address() as AddressInfo).port}}} as never)
 t.after(async()=>{await x.app.close();fake.close()})
 const me=await x.device()
 await x.call('me/profile',me,{...blank,name:'A <b>',share:true,contacts:[{name:'C',phone:'03005556677'},{name:'Bad',phone:'1122'}]},'PUT')
 await x.create(me)
 for(let i=0;i<100&&got.length<2;i++)await new Promise(r=>setTimeout(r,100))
 await new Promise(r=>setTimeout(r,500))
 assert.deepEqual(got.map(g=>g.path).sort(),['/2010-04-01/Accounts/ACfake/Calls.json','/2010-04-01/Accounts/ACfake/Messages.json'])
 for(const g of got){assert.equal(g.form.get('To'),'+923005556677');assert.equal(g.auth,'Basic '+Buffer.from('ACfake:fake').toString('base64'))}
 const say=got.find(g=>g.path.includes('Calls'))!.form.get('Twiml')!
 assert.match(say,/A &#60;b&#62; asked for help/);assert.doesNotMatch(say,/<b>/)
 assert.match(got.find(g=>g.path.includes('Messages'))!.form.get('Body')!,/asked for help.*Location/)
})
test('family gets a WhatsApp message through Twilio with no voice call, blocked numbers are refused',async t=>{
 const got:{path:string;auth?:string;form:URLSearchParams}[]=[]
 const fake=createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{got.push({path:q.url!,auth:q.headers.authorization,form:new URLSearchParams(b)});r.writeHead(201).end('{}')})})
 await new Promise<void>(done=>fake.listen(0,'127.0.0.1',done))
 const x=await start({timer:true,gateway:{twilio:{sid:'ACfake',token:'fake',from:'whatsapp:+14155238886',call:true,api:'http://127.0.0.1:'+(fake.address() as AddressInfo).port}}} as never)
 t.after(async()=>{await x.app.close();fake.close()})
 const me=await x.device()
 await x.call('me/profile',me,{...blank,name:'Amina',share:true,contacts:[{name:'C',phone:'03005556677'},{name:'Bad',phone:'1122'},{name:'BadWa',phone:'whatsapp:1122'}]},'PUT')
 await x.create(me)
 for(let i=0;i<100&&got.length<1;i++)await new Promise(r=>setTimeout(r,100))
 await new Promise(r=>setTimeout(r,500))
 assert.deepEqual(got.map(g=>g.path),['/2010-04-01/Accounts/ACfake/Messages.json'])
 assert.equal(got[0].form.get('From'),'whatsapp:+14155238886')
 assert.equal(got[0].form.get('To'),'whatsapp:+923005556677')
 assert.equal(got[0].auth,'Basic '+Buffer.from('ACfake:fake').toString('base64'))
 assert.match(got[0].form.get('Body')!,/asked for help.*Location/)
})
