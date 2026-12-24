import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,center,createReport} from '../src/domain'
import {Session,type Saved} from '../src/session'
import {placeOf} from '../src/places'
import {fake} from './fake'
async function until(ok:()=>unknown){for(let i=0;i<100;i++){if(ok())return;await new Promise(r=>setTimeout(r,20))}throw Error('Timed out')}
const fall=(id='c')=>createReport(id,'fall',{...center,locationAt:new Date().toISOString()})
async function on(patch:Partial<Saved>={}){
 const srv=await fake();let saved={} as Saved
 const s=new Session({deviceId:'d',base:srv.base,welcomed:true,profile:blank,protect:true,...patch},async v=>{saved=structuredClone(v)})
 return {srv,s,saved:()=>saved,end:async()=>{s.stop();await srv.stop()}}
}
// Watching, then not, then a pause of 5 s, then watching again, with the switch never touched.
function back(s:Session){
 const left=s.guard();assert.ok(left!>4000&&left!<=5000,'pause '+left);assert.equal(s.guard(Date.now()+4000)!>0,true);assert.equal(s.guard(Date.now()+5001),0);assert.equal(s.data.protect,true)
}
test("protection comes back after I'm OK, before and after the server has it",async()=>{
 const x=await on();assert.equal(x.s.guard(),0)
 x.srv.state.down=true;x.s.start(fall());assert.equal(x.s.guard(),undefined);x.s.decide('ok')
 x.srv.state.down=false;await until(()=>x.s.idle);back(x.s);await x.end()
 const y=await on();y.s.start(fall());await until(()=>y.s.data.last);assert.equal(y.s.guard(),undefined)
 y.s.decide('ok');await until(()=>y.s.idle);assert.equal(y.s.data.last?.status,'false_alarm');back(y.s)
 const rest=y.s.rest;y.s.finish();assert.equal(y.s.rest,rest) // tapping Done later does not pause it again
 await y.end()
})
test('protection comes back after a closed emergency, also with the closed screen still open',async()=>{
 const x=await on();x.s.start(createReport('c','hurt',{...center,locationAt:new Date().toISOString()}));await until(()=>x.s.data.last)
 x.srv.list[0].status='closed';await x.s.poll();assert.ok(x.s.data.pending);back(x.s)
 x.s.start(fall('d'));await until(()=>x.srv.list.length===2);assert.equal(x.s.data.pending?.body.clientId,'d');assert.equal(x.s.guard(),undefined);await x.end()
})
test('protection stays off if it was off, and an emergency is never replaced by a new fall',async()=>{
 const x=await on({protect:undefined});x.s.start(fall());await until(()=>x.s.data.last);x.s.start(fall('d'));assert.equal(x.s.data.pending?.body.clientId,'c')
 x.s.decide('ok');await until(()=>x.s.idle);assert.equal(!!x.s.data.protect,false);await x.end()
})
test('protection is remembered when the app restarts in an emergency',async()=>{
 const x=await on();x.s.start(fall());await until(()=>x.s.data.last);x.s.stop()
 const s=new Session(x.saved(),async()=>{});assert.equal(s.data.protect,true);assert.equal(s.guard(),undefined);await x.srv.stop()
})
test('place names come from the same list as the server',()=>{
 const read=(f:string)=>readFileSync(new URL(f,import.meta.url),'utf8');assert.equal(read('../src/places-names.json')===read('../../data/places-names.json'),true)
 const p=placeOf({lat:31.5204,lng:74.3587});assert.ok(p?.en,'a name in Gulberg');console.log(p)
 assert.equal(placeOf({lat:30,lng:70}),undefined);assert.equal(placeOf({lat:31.5204,lng:74.3587},5000),undefined)
 assert.match(placeOf({lat:31.5537,lng:74.3141},400)!.en,/^Mozang$/)
})
