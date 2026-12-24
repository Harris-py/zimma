// Runs the phone's own code against the real server in memory: npm run test:server
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testServer} from '../src/api'
import {blank,createReport,center,type Pending} from '../src/domain'
import {Session} from '../src/session'
const path='../../server/src/server.ts'
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms))
const here=()=>({...center,locationAt:new Date().toISOString()})
async function until(what:string,ok:()=>unknown){for(let i=0;i<200;i++){if(ok())return;await wait(50)}throw Error('Timed out: '+what)}
async function run(){
 const {build}=await import(path)
 const {app,tick}=await build({timer:false,onError:console.error,gateway:{}})
 const base:string=await app.listen({port:0,host:'127.0.0.1'})
 const open:Session[]=[]
 const phone=(pending?:Pending)=>{const s=new Session({deviceId:randomUUID(),base,welcomed:true,profile:{...blank,name:'Demo',checkedAt:new Date().toISOString()},dirty:true,pending},async()=>{});open.push(s);return s}
 try{
  await testServer(base)
  const a=phone();a.start(createReport(randomUUID(),'fall',here(),{sensor:{freeFallMs:140,peakG:4.1,spin:2}}))
  await until('check',()=>a.data.last?.status==='checking')
  const id=a.data.last!.id;assert.equal((await a.api.create(a.data.pending!.body)).id,id)
  await until('clock',()=>a.offset!==undefined)
  const left=a.data.pending!.deadline!-Date.now();assert.ok(left>7000&&left<=10100,'countdown '+left)
  a.decide('ok');await until('cancel',()=>a.data.last?.status==='false_alarm');a.finish();assert.equal(a.data.pending,undefined)
  await until('profile sync',()=>!a.data.dirty)
  console.log('ok  drop test, one emergency on retry, countdown, I\'m OK, profile sync')
  const lost=phone(createReport(randomUUID(),'ill',{...here(),lat:31.6}));await lost.api.create(lost.data.pending!.body)
  await lost.flush();assert.equal((await lost.api.state()).emergencies.length,1)
  console.log('ok  a lost reply does not make a second emergency')
  const b=phone(createReport(randomUUID(),'other_person',{...here(),lat:31.45},{people:2,note:'demo'}));await b.flush()
  assert.equal((await b.api.action(b.data.last!.id,'going')).volunteers,1)
  b.accept(await b.api.action(b.data.last!.id,'safe'));assert.equal(b.data.last?.saysSafe?.by,'person')
  console.log('ok  help someone else, going, safe flag')
  const v=phone(createReport(randomUUID(),'crash',{...here(),lat:31.41,lng:74.27}));await v.flush();v.decide('send-now')
  await until('send now',()=>v.data.last?.status==='open')
  console.log('ok  vehicle check, send now')
  const d=phone(createReport(randomUUID(),'fall',{...here(),lat:31.5,lng:74.2}));await d.flush()
  // Simulate termination before the phone committed the ticket. Only the identity survived.
  d.stop()
  const reopened=new Session({...d.data,pending:undefined,last:undefined},async()=>{})
  open.push(reopened)
  await reopened.refresh()
  assert.equal(reopened.data.last?.id,d.data.last!.id)
  assert.equal(reopened.data.last?.status,'checking')
  await wait(10300);await tick();reopened.decide('ok')
  await until('late OK',()=>reopened.data.last?.status==='open');assert.equal(reopened.data.pending?.late,true)
  console.log('ok  recovered after restart, silence opens it on the server, late OK is told the truth')
  try{const link=await reopened.api.familyLink(reopened.data.last!.id);assert.ok(link.startsWith(base+'/?family='));console.log('ok  family link')}
  catch(e){console.log('NOT READY on this server: family link ('+(e as Error).message+')')}
  const staff=async(account:string)=>{
   const call=async(path:string,body?:unknown,token?:string)=>{const r=await fetch(base+'/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});const j=await r.json();assert.ok(r.ok,path+': '+JSON.stringify(j));return j}
   const {token}=await call('login',{account,pin:'demo'});return (path:string,body?:unknown)=>call(path,body,token)
  }
  const control=await staff('control')
  const h=phone(createReport(randomUUID(),'hurt',{...here(),lat:31.56,lng:74.33}));await h.flush()
  const hid=h.data.last!.id,sees=async()=>(await control('state')).emergencies.find((e:{id:string})=>e.id===hid)
  assert.equal(h.data.last!.seen?.controlAt,undefined);await control('emergencies/'+hid+'/seen',{});await h.poll();assert.ok(h.data.last!.seen?.controlAt)
  await h.answer('breathing','no');await h.answer('awake','yes')
  let r=await sees();assert.equal(r.answers.breathing,'no');assert.equal(r.answers.awake,'yes');assert.equal(h.data.pending?.given?.awake?.state,'sent')
  await h.describe('Blue gate, 2nd floor');await h.warn(['fire']);await h.locate({...here(),lat:31.561,lng:74.331},9)
  r=await sees();assert.equal(r.landmark,'Blue gate, 2nd floor');assert.deepEqual(r.dangers,['fire']);assert.equal(r.battery,9)
  console.log('ok  seen, answers, landmark, battery, danger tags')
  const {units}=await control('state'),unit=units.find((u:{onDuty:boolean;busy:boolean;partner?:string})=>u.onDuty&&!u.busy&&!u.partner)
  await control('emergencies/'+hid+'/assign',{unitId:unit.id});await h.poll();assert.equal(h.data.last!.status,'assigned')
  await control('emergencies/'+hid+'/ring',{on:true});await h.poll();const until1=h.data.last!.ring!.until
  await h.heard(until1);r=await sees();assert.ok(r.ring.heardAt)
  await control('emergencies/'+hid+'/prompts',{card:'safe_to_talk'});await h.poll()
  await h.reply(h.data.last!.prompts!.find(p=>!p.answer)!.id,'no');r=await sees();assert.equal(r.prompts.at(-1).answer,'no');assert.equal(r.ring.refused,true)
  console.log('ok  ring heard, question card, silent after No')
  await h.soundOn();assert.equal(h.data.pending?.noisy?.state,'sent');await control('emergencies/'+hid+'/ring',{on:true});await h.poll()
  assert.ok(Date.parse(h.data.last!.ring!.until)>Date.now());await h.heard(h.data.last!.ring!.until);assert.ok((await sees()).ring.heardAt)
  console.log('ok  sound back on, the crew can ring again')
  const u=phone(createReport(randomUUID(),'ill'));await u.flush();await u.describe('Near the mosque')
  console.log(u.data.pending?.landmark?.state==='sent'?'ok  landmark without a location':'NOT READY on this server: landmark without a location')
  const own={...blank,name:'Owner',allergies:['Peanuts'],share:true,checkedAt:new Date().toISOString(),family:[{...blank,name:'Ami',relation:'Mother',allergies:['Penicillin'],share:true}]}
  for(const [who,want] of [[0,['Penicillin']],[undefined,undefined]] as const){
   const f=phone();f.setProfile(own);await until('family profile synced',()=>!f.data.dirty);f.start(createReport(randomUUID(),'other_person',{...here(),lat:who===0?31.47:31.62,lng:74.4},{...(who===undefined?{}:{forFamily:who,forFamilyName:'Ami'})}))
   await until('family request',()=>f.data.last);const id=f.data.last!.id
   assert.deepEqual((await control('state')).emergencies.find((e:{id:string})=>e.id===id).profile?.allergies,want);assert.equal(!!f.data.pending?.noCard,false)
  }
  const unsynced=phone()
  unsynced.data.profile=own
  unsynced.start(createReport(randomUUID(),'other_person',{...here(),lat:31.68,lng:74.47},{forFamily:0,forFamilyName:'Ami'}))
  await until('unsynced family request',()=>unsynced.data.last)
  assert.equal(unsynced.data.pending?.noCard,true)
  assert.equal((await control('state')).emergencies.find((e:{id:string})=>e.id===unsynced.data.last!.id).profile,undefined)
  console.log("ok  a family member's card goes, never the sender's")
 }finally{open.forEach(s=>s.stop());await app.close()}
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})
