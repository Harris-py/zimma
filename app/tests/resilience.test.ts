import test from 'node:test'
import assert from 'node:assert/strict'
import type {Emergency,Profile,State} from '../../shared/types'
import {Session,type Saved} from '../src/session'
import {blank,center,createReport,recipient,unknownPlace,validFix} from '../src/domain'
import {helperCard,listState,restoreCard} from '../src/medical'
import {motionAllowed} from '../src/motion'
import {statusLine,silent} from '../src/signals'

const data:Saved={base:'',deviceId:'phone',welcomed:true,profile:blank}
const at=new Date().toISOString()
const e={...center,at,locationAt:at,kind:'fall',id:'report',clientId:'mine',media:[],log:[],status:'checking',checkUntil:new Date(Date.now()+10000).toISOString()} as unknown as Emergency
const immediate=()=>new Promise(resolve=>setImmediate(resolve))
function local(saved:Saved=data){
 const s=new Session(saved,async()=>{})
 s.api.login=async()=>'test'
 s.api.state=async()=>({now:new Date().toISOString(),emergencies:[]} as unknown as State)
 return s
}
test('kill during first write: resume only our active check, using the server clock',async()=>{
 const s=local()
 const now=Date.now()+3600000
 const state=(emergencies:Emergency[])=>async()=>({now:new Date(now).toISOString(),emergencies} as State)
 const ignore=[{...e,clientId:undefined},{...e,status:'closed' as const},{...e,sim:true}]
 s.api.state=state(ignore)
 await s.refresh();assert.ok(s.idle)
 s.api.state=state([...ignore.map(x=>({...x,id:'skip'})),{...e,checkUntil:new Date(now+4000).toISOString()}])
 await s.refresh()
 assert.equal(s.data.pending?.id,e.id)
 assert.ok(Math.abs(s.data.pending!.deadline!-Date.now()-4000)<250)
 assert.equal(s.data.last?.status,'checking')
 s.accept({...e,status:'closed'});s.accept(e)
 assert.equal(s.data.last?.status,'closed')
 s.stop()
})
test('offline clock reset or expired countdown at restart opens immediately, never restarts a check',async()=>{
 for(const created of [Date.now()-20000,Date.now()+3600000]){
  const s=local({...data,pending:createReport('mine','fall',undefined,{},created)})
  s.api.create=async()=>e
  const calls:string[]=[]
  s.api.action=async(_,verb)=>{calls.push(verb);return {...e,status:'open'}}
  await s.flush();s.stop()
  assert.deepEqual(calls,['send-now'])
 }
})
test('cancel while login is in flight, then a double tap for help sends once',async()=>{
 const s=local(),sent:string[]=[]
 s.api.create=async body=>{sent.push(body.clientId);return {...e,status:'open'}}
 s.start(createReport('drop','fall'));s.decide('ok')
 s.start(createReport('help','hurt'));s.start(createReport('again','hurt'))
 await immediate();s.stop()
 assert.deepEqual(sent,['help'])
})
test('no storage or card sync wait, stale or disabled family cards cannot be attached',async()=>{
 for(const [dirty,share,name] of [[true,true,'Ali'],[false,false,'Ali'],[false,true,'Old']] as const){
  const profile={...blank,share,name:'Owner',family:[{...blank,name,share}]}
  const s=new Session({...data,profile,dirty},()=>new Promise(()=>{}))
  s.api.login=async()=>'token'
  s.api.profile=()=>new Promise(()=>{})
  s.api.state=async()=>{throw Error('offline')}
  const calls:unknown[]=[]
  s.api.create=async body=>{calls.push(JSON.parse(JSON.stringify(body)));return {...e,status:'open'}}
  const request=createReport('mine','other_person',undefined,{forFamily:0,forFamilyName:'Ali'})
  s.start(request)
  await immediate();s.stop()
  const {forFamily,forFamilyName,...plain}=request.body
  assert.deepEqual(calls,[plain])
  assert.equal(s.data.pending?.noCard,true)
 }
})
test('legacy profiles never imply no allergies and helper never substitutes the owner or another relative',()=>{
 const p=restoreCard({name:'Owner',family:[{name:'Ali',allergies:['  ']} as Profile]})
 assert.equal(listState(p,'allergies'),'empty')
 assert.deepEqual(restoreCard({allergies:'Dust'} as unknown as Profile).allergies,['Dust'])
 assert.equal(listState(p.family![0],'allergies'),'empty')
 assert.equal(listState(restoreCard({noneKnown:['allergies']}),'allergies'),'none')
 const {body}=createReport('a','other_person')
 assert.equal(helperCard(p,body),undefined)
 assert.equal(helperCard(p,{...body,forFamily:0}),undefined)
 assert.equal(helperCard(p,{...body,forFamily:0,forFamilyName:'Old'}),undefined)
 assert.equal(helperCard(p,{...body,forFamily:0,forFamilyName:'Ali'})?.name,'Ali')
 assert.equal(helperCard(p,{...body,kind:'hurt'})?.name,'Owner')
})
test('denied GPS and malformed old fixes never pin Lahore centre as a real place after server clock correction',()=>{
 for(const fix of [undefined,{...center,locationAt:'invalid'},{...center,lat:NaN,locationAt:at}]){
  const p=createReport('c','hurt',fix)
  assert.equal(unknownPlace(p,e),true)
  assert.equal(unknownPlace(p,{...e,lat:31.56}),false)
 }
 assert.deepEqual(validFix({...center,locationAt:at,accuracyM:-1}),{...center,locationAt:at})
 assert.equal(createReport('c','other_person',{...center,locationAt:at},{note:'Gate\0 1'}).body.note,'Gate 1')
})
test('a landmark update never moves the pin, including while GPS changes',async()=>{
 const s=local({...data,pending:{...createReport('mine','hurt',{...center,locationAt:at}),id:e.id},last:{...e,status:'open'}})
 let sent:unknown
 s.api.action=async(_,verb,body)=>{assert.equal(verb,'location');sent=body;return {...e,status:'open',landmark:'Gate'}}
 await s.describe('Gate');s.stop()
 assert.deepEqual(Object.keys(sent as object).sort(),['at','landmark'])
})
test('motion sensors may be absent, denied or throw independently',async()=>{
 const yes={isAvailableAsync:async()=>true,requestPermissionsAsync:async()=>({granted:true})}
 for(const sensor of [{...yes,isAvailableAsync:async()=>false},{...yes,requestPermissionsAsync:async()=>({granted:false})},{...yes,requestPermissionsAsync:async()=>{throw Error()}}]){
  assert.equal(await motionAllowed(sensor),false)
  assert.equal(await motionAllowed(yes),true)
 }
 assert.ok(statusLine({watch:'On, no gyroscope',location:'Location on',base:'demo',loading:false,online:true,networkOn:true}).parts.includes('No gyroscope.'))
})
test('language changes leave a silent emergency and queued answers intact',()=>{
 const pending={...createReport('mine','hurt'),silent:true,muted:true,given:{awake:{value:'yes' as const,at:1}}}
 const s=local({...data,pending})
 for(const lang of ['ur','en'] as const){s.speak(lang);assert.equal(silent(s.data.pending!),true);assert.deepEqual(s.data.pending,pending)}
 s.stop()
})
test('motorway number stays blocked with country and area prefixes, ordinary mobiles work',()=>{
 for(const n of ['0092 130','+92 042 130','۰۴۲۱۳۰','042130'])assert.equal(recipient(n),null)
 assert.equal(recipient('0300 123 1130'),'03001231130')
})
