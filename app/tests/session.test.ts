import test from 'node:test'
import assert from 'node:assert/strict'
import {vault} from '../src/storage'
import {createReport,recipient,smsText,delay,pin,center,distance,serverAddress,blank} from '../src/domain'
import {Session,type Saved} from '../src/session'
import {HttpError} from '../src/api'
import type {Emergency,State} from '../../shared/types'
const base:Saved={deviceId:'test',base:'http://localhost:4219',welcomed:true,profile:blank}
const point={...center,locationAt:new Date(1000).toISOString()}
const event={id:'123',status:'checking',media:[],log:[],checkUntil:new Date(90000).toISOString()} as unknown as Emergency
test('SMS contract and age in whole minutes',()=>{
 assert.equal(smsText(createReport('id','ill',point),' Ali Khan ',181001),'ZIMMA HELP ill 31.5497,74.3436 3 Ali Khan')
 const p=createReport('id','hurt')
 assert.equal(smsText(p,'Ali'),'ZIMMA HELP hurt Ali')
 assert.equal(p.body.note,'Location unknown. Phone the sender.')
})
test('emergency number rule from the contract',()=>{
 for(const n of ['1122','15','16','115','911','112','1020'])for(const p of ['','0','92','+92 ','0092-','+92 0'])assert.equal(recipient(p+n),null,p+n)
 for(const n of ['042-1122','+92 42 1122','(042) 115','0333-1122','+92 (333) 1-1-2-2','۰۴۲۱۱۲۲','١١٢٢'])assert.equal(recipient(n),null,n)
 for(const unsafe of ['','+92345678;1122','911,123456','1122#123456'])assert.equal(recipient(unsafe),null)
 assert.equal(recipient('0300 1231122'),'03001231122')
 assert.equal(recipient('+92 (300) 123-4515'),'+923001234515')
 assert.equal(recipient('042 35761115'),'04235761115')
 assert.equal(recipient('۰۳۰۰۱۲۳۴۵۶۷'),'03001234567')
})
test('valid pin, distances, and server addresses',()=>{
 assert.equal(pin(' ','74'),undefined);assert.equal(pin('96','0'),undefined)
 assert.ok(distance(center,pin('31.55','74.34')!)<1)
 assert.throws(()=>serverAddress('http://user:pass@localhost'))
 assert.equal(serverAddress('http://localhost:4219/'),base.base)
})
test('secure chunks round-trip Urdu and survive an interrupted update and erase',async()=>{
 const map=new Map<string,string>();let fail=false
 const disk=vault({getItemAsync:async k=>map.get(k)??null,deleteItemAsync:async k=>{map.delete(k)},setItemAsync:async(k,v)=>{
  assert.ok(Buffer.byteLength(v)<2048)
  if(fail&&k.endsWith('.2'))throw Error('interrupted')
  map.set(k,v)
 }},'test')
 const old={notes:'مدد🏥'.repeat(1700)}
 await disk.write(old);fail=true
 await assert.rejects(disk.write({...old,name:'test'}))
 assert.deepEqual(await disk.read(),old)
 await disk.write(null);assert.equal(map.size,0)
})
test('retry after lost acknowledgement and restart reuses client ID',async()=>{
 let saved:Saved={...base,pending:createReport('unique','fall',point)}
 const store=async(v:Saved)=>{saved=structuredClone(v)}
 const s=new Session(saved,store)
 s.api.login=async()=>'test'
 s.api.create=async b=>{assert.equal(b.clientId,'unique');throw Error('network')}
 await s.flush();s.stop()
 assert.equal(saved.pending?.id,undefined)
 assert.equal(saved.pending?.attempted,true)
 const next=new Session(saved,store)
 next.api.login=async()=>'test'
 next.api.create=async b=>{assert.equal(b.clientId,'unique');return event}
 next.api.state=async()=>{throw Error()}
 next.offset=10000
 await next.flush()
 assert.equal(next.data.pending?.id,'123')
 assert.equal(next.data.pending?.deadline,80000)
 next.stop()
 assert.deepEqual([0,1,2,3,4,5,20].map(delay),[1000,2000,4000,8000,16000,30000,30000])
})
test('offline OK cancels only an unattempted check locally',()=>{
 const s=new Session({...base,pending:createReport('id','fall',point)},async()=>{})
 s.decide('ok');assert.equal(s.data.pending,undefined)
})
test('offline timeout requests immediate opening after creation',async()=>{
 const pending=createReport('id','crash',point,{},2000)
 assert.equal(pending.deadline,32000);assert.equal(pending.body.demo,false)
 assert.equal(createReport('id','fall',point,{},2000).deadline,12000)
 assert.equal(createReport('id','fall',point).body.demo,true)
 const s=new Session({...base,pending:{...pending,action:'send-now'}},async()=>{})
 const calls:string[]=[]
 s.api.login=async()=>'test'
 s.api.create=async()=>{calls.push('create');return event}
 s.api.action=async(id,verb)=>{calls.push(verb);return {...event,status:'open'}}
 s.api.state=async()=>{throw Error()}
 await s.flush()
 assert.deepEqual(calls,['create','send-now']);assert.equal(s.data.last?.status,'open')
 s.decide('ok');assert.equal(s.data.last?.status,'open')
 s.stop()
})
test('profile survives offline sync and clears dirty bit only after PUT',async()=>{
 const s=new Session({...base,dirty:true},async()=>{})
 s.api.config=async()=>{throw Error()}
 s.api.state=async()=>({now:new Date().toISOString(),emergencies:[]} as unknown as State)
 s.api.profile=async()=>{throw Error()}
 await s.refresh();assert.equal(s.data.dirty,true)
 s.api.profile=async p=>p
 await s.refresh();assert.equal(s.data.dirty,false)
})
const state=(emergencies:unknown[],skew=0)=>({now:new Date(Date.now()+skew).toISOString(),emergencies} as unknown as State)
const quiet=(s:Session)=>{s.api.login=async()=>'test';s.api.config=async()=>{throw Error()};return s}
test('a wrong phone clock does not shorten or lengthen the countdown',async()=>{
 const skew=600000,at=Date.now()
 const e={...event,checkUntil:new Date(at+skew+10000).toISOString()}
 const s=quiet(new Session({...base,pending:createReport('id','fall',point,{},at)},async()=>{}))
 s.api.create=async()=>e
 s.api.state=async()=>state([e],skew)
 await s.flush()
 assert.equal(s.data.pending?.deadline,at+10000) // before the server clock is known
 await s.refresh();await new Promise(r=>setTimeout(r,5))
 assert.ok(Math.abs(s.data.pending!.deadline!-(at+10000))<300)
 s.stop()
})
test('OK can take back an unsent request, and a late OK is reported truthfully',async()=>{
 const pending={...createReport('id','fall',point),attempted:true,action:'send-now' as const}
 const s=quiet(new Session({...base,pending},async()=>{}))
 s.api.create=async()=>{assert.fail('must not create after OK')}
 s.api.state=async()=>state([])
 s.decide('ok')
 await new Promise(r=>setTimeout(r,20))
 assert.equal(s.data.pending,undefined);s.stop()
 const late=quiet(new Session({...base,pending:{...pending,id:'123',action:'ok'},last:event},async()=>{}))
 late.api.action=async()=>{throw new HttpError('Too late. Phone the control room.',409)}
 late.api.state=async()=>state([{...event,status:'open'}])
 await late.flush();await new Promise(r=>setTimeout(r,20))
 assert.equal(late.online,true)
 assert.equal(late.data.last?.status,'open');assert.equal(late.data.pending?.late,true);assert.equal(late.data.pending?.action,undefined)
 late.stop()
})
test('a report the server lost can be sent again or cleared',async()=>{
 const make=()=>{const s=quiet(new Session({...base,pending:{...createReport('same','hurt',point),id:'123',attempted:true},last:{...event,status:'open'}},async()=>{}));s.api.state=async()=>state([]);return s}
 const s=make();await s.refresh();assert.equal(s.missing,true)
 s.api.create=async b=>{assert.equal(b.clientId,'same');return {...event,id:'456',status:'open'}}
 s.api.state=async()=>state([{...event,id:'456',status:'open'}])
 s.resend();await new Promise(r=>setTimeout(r,20))
 assert.equal(s.data.pending?.id,'456');assert.equal(s.missing,false);s.stop()
 const c=make();await c.refresh();c.abandon();assert.equal(c.data.pending,undefined);c.stop()
})
test('coming back online sends at once, and slow storage does not block it',async()=>{
 const s=quiet(new Session({...base,pending:createReport('id','ill',point)},()=>new Promise(()=>{})))
 let down=true,calls=0
 s.api.create=async()=>{calls++;if(down)throw Error('network');return {...event,status:'open'}}
 s.api.state=async()=>{if(down)throw Error('network');return state([{...event,status:'open'}])}
 await s.flush();assert.equal(calls,1);assert.equal(s.data.last,undefined)
 down=false;await s.refresh();await new Promise(r=>setTimeout(r,20))
 assert.equal(calls,2);assert.equal((s.data.last as Emergency|undefined)?.status,'open');s.stop()
})
test('after a restart the server record is matched by clientId, or by its facts when that is missing',async()=>{
 for(const clientId of ['id',undefined]){
  const p={...createReport('id','fall',point),attempted:true,action:'ok' as const}
  const s=quiet(new Session({...base,pending:p},async()=>{})),done:string[]=[]
  const e={...event,...p.body,checkUntil:event.checkUntil,clientId} as Emergency
  s.api.create=async()=>assert.fail('must not create after OK')
  s.api.state=async()=>state([{...e,id:'other',clientId:clientId&&'x',kind:clientId?'fall':'crash'},e])
  s.api.action=async(id,verb)=>{done.push(id+verb);return {...e,status:'false_alarm'}}
  await s.flush();s.stop()
  assert.deepEqual(done,['123ok'])
 }
 const s=quiet(new Session({...base,pending:{...createReport('id','ill',point),attempted:true}},async()=>{}))
 s.api.state=async()=>state([{...event,status:'open',clientId:'id'}]);s.api.create=async()=>{throw Error('network')}
 s.online=true;await s.refresh();assert.equal(s.data.pending?.id,'123');s.stop()
})
