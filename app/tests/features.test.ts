import test from 'node:test'
import assert from 'node:assert/strict'
import {readdirSync,readFileSync} from 'node:fs'
import {blank,center,createReport,recipient,type Pending} from '../src/domain'
import {Session,type Saved} from '../src/session'
import {ending,gaps,battery,nextCard,nextQuestion,place,ringing,silent,statusLine,track} from '../src/signals'
import {known,say,ur} from '../src/words'
import type {Emergency} from '../../shared/types'
import {fake} from './fake'
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms))
async function until(ok:()=>unknown){for(let i=0;i<100;i++){if(ok())return;await wait(20)}throw Error('Timed out')}
const fix=()=>({...center,locationAt:new Date().toISOString()})
async function open(features=true,p:Pending=createReport('c','hurt',fix())){
 const server=await fake({features});let saved:Saved={deviceId:'d',base:server.base,welcomed:true,profile:blank}
 const s=new Session(saved,async v=>{saved=structuredClone(v)})
 s.start(p);await until(()=>s.data.last&&s.offset!==undefined)
 return {server,s,e:server.list[0],saved:()=>saved,end:async()=>{s.stop();await server.stop()}}
}
const sent=(server:{calls:{path:string;body:any}[]},end:string)=>server.calls.filter(c=>c.path.endsWith(end)).map(c=>c.body)
test('F1 seen shows only when a person opened it, and is kept offline',async()=>{
 const x=await open();assert.equal(x.s.data.last?.seen,undefined);assert.equal(track(x.s.data.last!)[1].done,false)
 x.e.seen={controlAt:x.server.now()};await x.s.poll();assert.equal(track(x.s.data.last!)[1].done,true)
 x.server.state.down=true;await x.s.poll();assert.ok(x.saved().last?.seen?.controlAt);await x.end()
})
test('F2 the alert goes without answers, then each answer is sent once in order',async()=>{
 const x=await open();assert.equal(sent(x.server,'answers').length,0)
 // They pressed the button themself, so the first question is not "Awake?". A fall still asks it.
 assert.equal(nextQuestion(x.s.data.pending!,x.s.data.last)?.id,'breathing')
 assert.equal(nextQuestion(createReport('c','fall',fix()),x.s.data.last)?.id,'awake')
 assert.equal(nextQuestion(createReport('c','other_person',fix()),x.s.data.last)?.id,'awake')
 await x.s.answer('awake','yes');assert.equal(nextQuestion(x.s.data.pending!,x.s.data.last)?.id,'breathing')
 await x.s.answer('breathing','no');await x.s.poll()
 const got=sent(x.server,'answers');assert.deepEqual(got.map(({at,...b})=>b),[{awake:'yes'},{breathing:'no'}]);assert.ok(got[0].at<=got[1].at)
 assert.equal(x.s.data.pending?.given?.breathing?.state,'sent')
 x.s.update({skipped:true});assert.equal(nextQuestion(x.s.data.pending!,x.s.data.last),undefined);await x.end()
})
test('an ending never says "cancelled" when a crew came and found nobody',()=>{
 const e=(o:object)=>({status:'false_alarm',...o}) as Emergency
 assert.equal(ending(e({})),'cancelled');assert.equal(ending(e({times:{seen:''}})),'cancelled')
 assert.equal(ending(e({times:{accepted:'x',arrived:'y'}})),'missed')
 assert.equal(ending(e({times:{accepted:'x'}})),'closed')
 assert.equal(ending(e({status:'closed',hospital:{name:'H'},times:{handedOver:'z'}})),'handed')
 assert.equal(ending(e({status:'closed',hospital:{name:'H'},times:{arrived:'z'}})),'closed')
})
test('Home names what would quietly fail, the worst first',()=>{
 const p={...blank,contacts:[]},on='Location on'
 assert.deepEqual(gaps({profile:p,location:'Location off'}),['location','family','health'])
 const contact=[{name:'Ammi',phone:'03001234567'}]
 // A contact without sharing gets no text, and nothing said so before.
 assert.deepEqual(gaps({profile:{...p,contacts:contact,share:false},location:on}),['share','health'])
 assert.deepEqual(gaps({profile:{...p,contacts:contact,share:true,noneKnown:['allergies']},location:on}),[])
 assert.deepEqual(gaps({profile:{...p,contacts:contact,share:true,blood:'B+'},location:on}),[])
})
test('F2 a question control already answered is not asked again',()=>{
 const p=createReport('c','hurt',fix()),e={status:'open',answers:{awake:'yes',breathing:'yes',by:'control',at:''}} as Emergency
 assert.equal(nextQuestion(p,e)?.id,'bleeding')
})
test('F2 offline answers wait, survive a restart, and use the time of the tap',async()=>{
 const x=await open();x.server.state.down=true
 const at=Date.now();await x.s.answer('breathing','no');x.s.stop()
 assert.equal(x.saved().pending?.given?.breathing?.state,undefined)
 await wait(60);x.server.state.down=false
 const next=new Session(x.saved(),async()=>{});next.offset=5000;await next.poll()
 const [a]=sent(x.server,'answers');assert.equal(a.breathing,'no');assert.ok(Math.abs(Date.parse(a.at)-at-5000)<40)
 next.stop();await x.end()
})
test('an older server answers 404: nothing breaks and nothing is called sent',async()=>{
 const x=await open(false);await x.s.answer('awake','yes');await x.s.describe('Blue gate');await x.s.poll()
 assert.equal(x.s.data.pending?.given?.awake?.state,'lost');assert.equal(x.s.data.pending?.landmark?.state,'lost')
 assert.equal(sent(x.server,'answers').length,1);assert.equal(x.s.error,'');assert.equal(x.s.online,true);await x.end()
})
test('F3 rings only while live and for at most 60 s, and tells the crew only when sound started',async()=>{
 const x=await open(),now=Date.now(),ring={until:new Date(now+60000).toISOString()}
 assert.equal(ringing(x.s.data.last,now),undefined)
 x.e.ring=ring;await x.s.poll()
 assert.equal(ringing(x.s.data.last,now)?.until,ring.until);assert.equal(ringing(x.s.data.last,now+60001),undefined)
 const skewed={...x.e,ring:{until:new Date(now+9e6).toISOString()}}
 assert.equal(ringing(skewed,now),undefined)
 assert.equal(ringing(skewed,now,9e6-30000)?.left,30000)
 for(const status of ['closed','false_alarm','checking'] as const)assert.equal(ringing({...x.e,status},now),undefined)
 assert.equal(ringing({...x.e,ring:{...ring,refused:true}},now),undefined)
 assert.equal(ringing(x.e,now,61000),undefined) // the server's clock decides
 await x.s.poll();assert.equal(sent(x.server,'ring/heard').length,0)
 await x.s.heard(ring.until);await x.s.heard(ring.until);assert.deepEqual(sent(x.server,'ring/heard'),[{}])
 await x.s.stopRing(ring.until,false);assert.equal(x.s.data.pending?.ringDone,ring.until);assert.equal(silent(x.s.data.pending!,x.s.data.last),false);await x.end()
})
test('F3 Stay silent reaches the crew, and later rings are refused by themselves',async()=>{
 const x=await open();x.e.ring={until:new Date(Date.now()+50000).toISOString()};await x.s.poll()
 await x.s.stopRing(x.e.ring.until,true);assert.equal(x.e.ring.refused,true)
 x.e.ring={until:new Date(Date.now()+60000).toISOString()};await x.s.poll()
 assert.equal((x.e.ring as {refused?:boolean}).refused,true);assert.deepEqual(sent(x.server,'ring/heard'),[{refused:true},{refused:true}]);await x.end()
})
test('Sound back on: told last, after an older unsent No, and a later No still wins',async()=>{
 const x=await open();x.e.prompts=[{id:'2',card:'safe_to_talk',at:'2026-01-01T00:00:00Z'}];await x.s.poll()
 x.server.state.down=true;await x.s.reply('2','no');await x.s.soundOn();assert.equal(silent(x.s.data.pending!,x.s.data.last),false)
 x.server.state.down=false;await x.s.poll()
 assert.equal(silent(x.s.data.pending!,x.s.data.last),false);assert.equal(x.s.data.pending?.noisy?.state,'sent');assert.deepEqual(sent(x.server,'ring/heard'),[{refused:false}])
 x.e.ring={until:new Date(Date.now()+50000).toISOString()};await x.s.poll();await x.s.stopRing(x.e.ring.until,true)
 assert.equal(silent(x.s.data.pending!,x.s.data.last),true);assert.equal(x.e.ring.refused,true);await x.end()
})
test('F3 a second ring is confirmed too',async()=>{
 const x=await open()
 for(const n of [1,2]){x.e.ring={until:new Date(Date.now()+n*20000).toISOString()};await x.s.poll();await x.s.heard(x.e.ring.until);assert.ok(x.e.ring.heardAt)}
 await x.end()
})
test('F5 cards: safe to talk first, first tap counts, No is silent at once even offline',async()=>{
 const x=await open()
 x.e.prompts=[{id:'1',card:'see_ambulance',at:'2026-01-02T00:00:00Z'},{id:'2',card:'safe_to_talk',at:'2026-01-01T00:00:00Z'},{id:'3',card:'new_card' as never,at:'2026-01-03T00:00:00Z'}]
 await x.s.poll();assert.equal(nextCard(x.s.data.pending!,x.s.data.last)?.id,'2')
 x.server.state.down=true;await x.s.reply('2','no');await x.s.reply('2','yes')
 assert.equal(silent(x.s.data.pending!,x.s.data.last),true);assert.equal(x.s.data.pending?.muted,true);assert.equal(nextCard(x.s.data.pending!,x.s.data.last)?.id,'1')
 x.server.state.down=false;x.e.ring={until:new Date(Date.now()+60000).toISOString()};await x.s.poll()
 assert.equal(x.e.prompts[1].answer,'no');assert.equal(x.e.ring.refused,true)
 assert.equal(sent(x.server,'reply').length,1);await x.end()
})
test('F6 landmark and battery, and no city centre sent as a real place',async()=>{
 const x=await open();assert.equal(place('  Blue   gate ',' 2nd floor '),'Blue gate, 2nd floor');assert.equal(place('',' '),'')
 await x.s.describe('Blue gate, 2nd floor');assert.equal(x.e.landmark,'Blue gate, 2nd floor');assert.equal(x.s.data.pending?.landmark?.state,'sent')
 await x.s.locate({lat:31.5,lng:74.3,locationAt:new Date().toISOString()},battery(.091));assert.equal(x.e.battery,9);assert.equal(battery(-1),undefined);await x.end()
 const y=await open(true,createReport('c','hurt'));await y.s.describe('Near the mosque');const [body]=sent(y.server,'location')
 assert.equal('lat' in body,false);assert.equal(y.e.landmark,'Near the mosque');await y.end()
})
test('F6 a server that refuses the battery still gets the place',async()=>{
 const x=await open(),bodies:unknown[]=[]
 const real=x.s.api.action.bind(x.s.api)
 x.s.api.action=async(id,verb,body)=>{if(verb==='location'){bodies.push(body);if((body as {battery?:number}).battery!==undefined){const {HttpError}=await import('../src/api');throw new HttpError('Check the required fields.',400)}}return real(id,verb,body)}
 await x.s.locate({lat:31.5,lng:74.3,locationAt:new Date().toISOString()},9);assert.equal(bodies.length,2);assert.equal(x.e.lat,31.5);await x.end()
})
test('home status tells the truth',()=>{
 const good={base:'x',loading:false,online:true,networkOn:true,watch:'On',location:'Location on'},text=(o:object)=>statusLine({...good,...o}).parts.join(' ')
 assert.equal(text({}),'Protection on. Control room reachable.');assert.equal(statusLine(good).on,true)
 assert.equal(text({online:false}),'Protection on. Offline.');assert.equal(text({networkOn:false,watch:'Off'}),'Protection off. Control room is off.');assert.equal(text({base:''}),'Protection on. No server set.')
 assert.equal(text({location:'Location off'}),'Protection on. Control room reachable. Location off.')
 for(const o of [{online:false},{networkOn:false},{base:''},{watch:'No readings'},{location:'No GPS signal'}])assert.equal(statusLine({...good,...o}).attention,true)
 assert.equal(statusLine({...good,watch:'Waiting for speed'}).on,false)
})
test('four steps fill only from what the server recorded',()=>{
 const e={status:'open',at:'a',media:[],log:[]} as unknown as Emergency
 assert.deepEqual(track().map(s=>s.done),[false,false,false,false])
 assert.deepEqual(track(e).map(s=>[s.id,s.done,s.at]),[['sent',true,'a'],['seen',false,undefined],['ambulance',false,undefined],['hospital',false,undefined]])
 assert.deepEqual(track({...e,unit:{} as never,hospital:{} as never,times:{accepted:'b',hospitalYes:'c',seen:'d'}}).map(s=>s.at),['a','d','b','c'])
 assert.equal(track({...e,times:{accepted:'b'}})[2].at,undefined) // the unit was taken away again
})
test('danger tags, and an older server',async()=>{
 const x=await open();await x.s.warn(['fire','trapped']);assert.deepEqual(x.e.dangers,['fire','trapped']);assert.equal(x.s.data.pending?.dangers?.state,'sent');await x.s.warn([]);assert.equal(x.s.data.pending?.dangers?.state,'sent');await x.end()
 const y=await open(false);await y.s.warn(['fire']);assert.equal(y.s.data.pending?.dangers?.state,'lost');await y.end()
})
test('the person is told when another ambulance comes instead',async()=>{
 const x=await open(),unit={id:'u1',label:'A1',service:'',lat:0,lng:0,km:1,etaMin:2}
 x.e.unit=unit;x.e.status='assigned';await x.s.poll();assert.equal(x.s.data.pending?.swapped,undefined)
 x.e.unit={...unit,id:'u2',label:'A2'};await x.s.poll();await x.s.poll();assert.equal(x.s.data.pending?.swapped,'u2');await x.end()
})
test('other numbers are blocked like 1122',()=>{for(const n of ['1122','15','16','130'])assert.equal(recipient(n),null)})
test('every sentence has Urdu, with the same blanks, and screens hold no loose text',()=>{
 for(const [en,u] of Object.entries(ur)){
  if(!['Latitude','Longitude'].includes(en))assert.match(u,/[\u0600-\u06ff]/,en)
  assert.deepEqual((u.match(/\{\w+\}/g)??[]).sort(),(en.match(/\{\w+\}/g)??[]).sort(),en);assert.ok(!/[—–]/.test(en+u),en)
 }
 assert.equal(say('ur')('About {n} min · {km} km',{n:6,km:'2.1'}),'تقریباً 6 منٹ · 2.1 کلومیٹر');assert.equal(say()('Help'),'Help');assert.equal(known(say('ur'),'Strange error'),'Strange error')
 for(const dir of ['app','src'])for(const f of readdirSync(new URL('../'+dir,import.meta.url)).filter(f=>f.endsWith('.tsx')&&f!=='_layout.tsx')){
  const code=readFileSync(new URL('../'+dir+'/'+f,import.meta.url),'utf8')
  for(const m of code.matchAll(/(?:label|title|placeholder|accessibilityLabel)="([^"]+)"/g))assert.ok(['English','اردو','http://192.168.1.10:4200'].includes(m[1]),f+': '+m[1])
 }
})
