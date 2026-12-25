import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {Emergency,Media} from '../../shared/types.ts'
import {center,database} from '../src/db.ts'
import {crewSigns,signs} from '../src/ai/signs.ts'
import {clean,firstOf,gemini,samples,spoken,wavOf,whisper,type Ears} from '../src/ai/hear.ts'
import {start} from './help.ts'

const of=(text:string)=>signs(text).map(s=>s.k).sort()
test('danger words, exactly as the model wrote six invented notes',()=>{
 assert.deepEqual(of('یہاں سرپ پرگاری کی تککر ہو گئی ہے، دو لوگ زخمی ہیں، ایک آدمی بے ہوش ہے۔'),['awake','crash'])
 assert.deepEqual(of('میرے بھائی کا بہت خن بہ رہا ہے جلدی ایمبولینس بھیجیں'),['bleeding'])
 assert.deepEqual(of('گھر میں آتھ لگ گئی ہے اندر تین لوگ فسے ہوئے ہیں۔'),['fire','trapped'])
 assert.deepEqual(of('ابو کے سینے میں درب ہے اور سانس نہیں آ رہی۔'),['breathing'])
 assert.deepEqual(of('بچے کو کرنٹ لگ گیا ہے ہم نیلے گیٹ کے پاس ہیں'),['electric'])
})
test('"no fire" suggests nothing',()=>{
 for(const s of ['یہاں آگ نہیں لگی سب لوگ ہوش میں ہیں خون نہیں بیہ رہا','یہاں آگ نہیں لگی، سب لوگ ہوش میں ہیں، خون نہیں بہ رہا۔','آج لگ رہا ہے بارش ہو گی','وہ بے ہوش نہیں ہے','There is no fire','سانس ٹھیک ہے کوئی مسئلہ نہیں'])assert.deepEqual(of(s),[],s)
 assert.deepEqual(of('خون بند نہیں ہو رہا'),['bleeding']);assert.deepEqual(of('ابو ہوش میں نہیں ہیں'),['awake']);assert.deepEqual(of('He is not breathing and not awake'),['awake','breathing'])
 assert.deepEqual(of('آگ لگ گئی ہے کوئی مدد کو نہیں آیا'),['fire'])
 assert.equal(signs('آگ لگ گئی، جلدی آئیں')[0].said,'آگ لگ گئی')
})
// The text on the left is what the real model wrote for computer voices, spelling mistakes included.
const both=(text:string)=>[of(text).join(' '),crewSigns(text).map(s=>s.k+'='+s.v).join(' ')]
test('"bleeding stopped" is not bad news, for a caller or a crew',()=>{
 for(const [text,caller,crew] of [
  ['خون بند ہو گیا ہے، مریض ہوش میں ہے۔','','awake=yes bleeding=no'],
  ['خنبند ہو گیا ہے مریض ہوش میں ہے','','awake=yes bleeding=no'],
  ['خون نکلنا بند ہو گیا ہے۔','','bleeding=no'],
  ['خون بہنہ رک گیا ہے، مریض کو حوش آ گیا ہے۔','','awake=yes bleeding=no'],
  ['بلیڈنگ رک گئی ہے پیشنٹ ہوش میں ہے','','awake=yes bleeding=no'],
  ['Bleeding stopped.\n Patient awake.','','awake=yes bleeding=no'],
  ['The bleeding is under control. She is awake and talking.','','awake=yes'],
  ['خون بند نہیں ہو رہا','bleeding','bleeding=yes'],
  ['خون ابھی تک نہیں رکا۔','bleeding','bleeding=yes'],
  ['بلیڈنگ بند نہیں ہو رہی، پیشنٹ انکانشس ہے۔','awake bleeding','awake=no bleeding=yes'],
  ['The bleeding has not stopped, the patient is not awake.','awake bleeding','awake=no bleeding=yes'],
  ['The bleeding won’t stop','bleeding','bleeding=yes'],
  // Stopped, then started again: still bad news from a caller, but a crew said both.
  ['خون رک گیا تھا، اب دو بارہ بہ رہا ہے۔','bleeding',''],
  ['Bleeding stopped but started again','bleeding','']])assert.deepEqual(both(text),[caller,crew],text)
})
test('a crew note: opposites, both at once, questions and guesses',()=>{
 for(const [text,crew] of [
  ['سانس نورمل ہے، خون نہیں بہ رہا۔','breathing=yes bleeding=no'],
  ['پیشینٹ کانشس ہے، بریدنگ نارمل ہے، بلیدنگ کانٹرول میں ہے۔','awake=yes breathing=yes'],
  ['Patient is conscious and breathing normally.','awake=yes breathing=yes'],
  ['There is no bleeding. Breathing is normal.','breathing=yes bleeding=no'],
  ['مریض بےہوش ہے سانس تھیک چل رہی ہے۔','awake=no breathing=yes'],
  ['مریض ہوش میں نہیں ہے','awake=no'],['مریض کو ہوش نہیں آیا۔','awake=no'],['سنس نہیں آرہی','breathing=no'],['سنس ٹھیک نہیں ہے','breathing=no'],
  ['سانس لینے میں مشکل ہے۔','breathing=no'],['سانس رک گئی ہے','breathing=no'],['Breathing stopped','breathing=no'],
  ['Heavy bleeding. Patient is not breathing normally.','breathing=no bleeding=yes'],['The patient is unconscious but breathing.','awake=no'],
  // Only "breathing" is not "normally". "Not unconscious" is not "awake".
  ['مریض سانس لے رہا ہے',''],['مریض بے ہوش نہیں ہے',''],['He is not unconscious',''],
  // Both were said, so nothing is.
  ['مریض ہوش میں تھا، اب بے ہوش ہو گیا ہے۔',''],['پہلی بے ہوش تھا، اب ہوش میں آ گیا ہے۔',''],['He was awake, but now he is unconscious.',''],['ماں ہوش میں ہے، بچہ بے ہوش ہے',''],['بہت خون بہہ گیا ہے اب بند ہو گیا ہے',''],
  ['مریض ہوش میں ہے لیکن جواب نہیں دے رہا',''],['Patient awake?',''],['ہوش میں ہے؟',''],['Keep him awake',''],['شاید ہوش میں ہے',''],['اگر ہوش میں ہے تو بتائیں',''],['خون بند ہو جائے گا',''],
  // A crew writes dangers down itself.
  ['گھر میں آگ لگی ہے','']])assert.equal(both(text)[1],crew,text)
 // A misspelt "blood … stopped" stays silent. It must never say that it still bleeds.
 assert.deepEqual(both('خوند نکلنا بند ہو گیا ہے'),['',''])
 assert.deepEqual(crewSigns('خون بند ہو گیا ہے، مریض ہوش میں ہے۔')[0],{k:'awake',v:'yes',said:'مریض ہوش میں ہے'})
})
test('silence never reaches the model, and its made-up words are dropped',()=>{
 const tone=(f:(i:number)=>number)=>Int16Array.from({length:48000},(_,i)=>f(i))
 assert.equal(spoken(tone(()=>0)),false);assert.equal(spoken(tone(i=>i%2?900:-900)),false)
 assert.equal(spoken(tone(i=>Math.floor(i/6000)%2?(i%2?3000:-3000):10)),true)
 const s=tone(i=>i%500);assert.deepEqual(samples(wavOf(s)),s)
 assert.equal(clean(' موسیقا\n'),'');assert.equal(clean('[موسیقی]'),'');assert.equal(clean('جی '.repeat(20)),'');assert.equal(clean(' آگ لگی ہے۔ '),'آگ لگی ہے۔')
 assert.throws(()=>whisper('https://example.com'),/on this computer/)
})
const m4a=Buffer.concat([Buffer.from([0,0,0,16]),Buffer.from('ftypM4A \0\0\0\0')])
async function setup(ears?:Ears){
 const x=await start({ears}),[c,h]=await Promise.all(['control','hosp1'].map(x.login)),person=await x.device(),e=await x.create(person,{})
 const send=async()=>{const r=await x.app.inject({method:'POST',url:'/api/emergencies/'+e.id+'/media',headers:{authorization:'Bearer '+person,'content-type':'multipart/form-data; boundary=b'},
  payload:Buffer.concat([Buffer.from('--b\r\nContent-Disposition: form-data; name="kind"\r\n\r\nvoice\r\n--b\r\nContent-Disposition: form-data; name="file"; filename="a.m4a"\r\nContent-Type: audio/mp4\r\n\r\n'),m4a,Buffer.from('\r\n--b--\r\n')])});assert.equal(r.statusCode,200,r.body)}
 const seen=async(token:string)=>(await x.state(token)).emergencies.find((i:Emergency)=>i.id===e.id)
 const settle=async(want:string)=>{for(let i=0;i<60;i++){await x.tick();const s=(await seen(c.token))?.media[0]?.heard?.state;if(s===want)return;await new Promise(r=>setTimeout(r,20))}assert.fail('never '+want)}
 return {...x,c,h,person,e,send,seen,settle}
}
test('a note becomes text for control only, and changes nothing by itself',async t=>{
 const x=await setup({ready:async()=>true,hear:async()=>'گھر میں آگ لگ گئی ہے'})
 t.after(()=>x.app.close())
 await x.send();await x.settle('done')
 const e=(await x.seen(x.c.token))!
 assert.deepEqual(e.media[0].heard,{state:'done',text:'گھر میں آگ لگ گئی ہے',signs:[{k:'fire',said:'گھر میں آگ لگ گئی ہے'}]})
 assert.equal(e.dangers,undefined);assert.equal(e.answers,undefined);assert.equal(e.status,'open')
 assert.doesNotMatch(JSON.stringify([await x.state(x.h.token),await x.state(x.person)]),/heard|آگ/)
 await x.call('emergencies/'+x.e.id+'/dangers',x.c.token,{tags:['fire']})
 assert.deepEqual((await x.seen(x.c.token))!.dangers,['fire'])
})
test('engine off, unclear, or hanging: help still works',async t=>{
 const off=await setup({ready:async()=>false,hear:async()=>'x'}),none=await setup(),blank=await setup({ready:async()=>true,hear:async()=>''})
 let free=()=>{}
 const slow=await setup({ready:async()=>true,hear:()=>new Promise(r=>{free=()=>r('')})})
 t.after(()=>{free();return Promise.all([off,none,blank,slow].map(x=>x.app.close()))})
 for(const x of [off,none]){await x.send();await x.tick();assert.equal('heard' in (await x.seen(x.c.token))!.media[0],false)}
 await blank.send();await blank.settle('unclear')
 await slow.send();await slow.settle('waiting')
 assert.equal((await slow.create(slow.person,{kind:'ill'})).status,'open')
})
const wav=Buffer.from(wavOf(new Int16Array(8000)))
test('a crew note: crew confirms, control reads, the hospital only hears it',async t=>{
 const heard:(boolean|undefined)[]=[]
 const x=await start({ears:{ready:async()=>true,hear:async(_s,crew)=>{heard.push(crew);return 'خون بند ہو گیا ہے، مریض ہوش میں ہے۔'}}})
 t.after(()=>x.app.close())
 const [c,crew,other,h,j]=await Promise.all(['control','amb1','amb2','hosp1','hosp2'].map(x.login)),person=await x.device()
 await x.db.query('update units set on_duty=false')
 await x.call('unit',crew.token,{onDuty:true,lat:center.lat,lng:center.lng})
 const e=await x.create(person,{}),path='emergencies/'+e.id
 const send=(token:string,file=wav,kind='voice')=>x.app.inject({method:'POST',url:'/api/'+path+'/media',headers:{authorization:'Bearer '+token,'content-type':'multipart/form-data; boundary=b'},
  payload:Buffer.concat([Buffer.from('--b\r\nContent-Disposition: form-data; name="kind"\r\n\r\n'+kind+'\r\n--b\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: audio/wav\r\n\r\n'),file,Buffer.from('\r\n--b--\r\n')])})
 const row=async(token:string)=>(await x.state(token)).emergencies.find(i=>i.id===e.id)
 assert.equal((await send(crew.token)).statusCode,403)
 await x.call(path+'/respond',crew.token,{yes:true})
 assert.equal((await send(other.token)).statusCode,403)
 assert.equal((await send(crew.token,Buffer.from('RIFF....nothing'))).statusCode,415)
 assert.equal((await send(crew.token,wav,'photo')).statusCode,415)
 const sent=await send(crew.token);assert.equal(sent.statusCode,200,sent.body)
 const id=sent.json<Media>().id
 let note:Media|undefined
 for(let i=0;i<60&&note?.heard?.state!=='done';i++){await x.tick();note=(await row(crew.token))!.media[0];await new Promise(r=>setTimeout(r,20))}
 assert.deepEqual(heard,[true])
 assert.equal(note!.by,'crew');assert.deepEqual(note!.heard!.signs!.map(s=>[s.k,s.v]),[['awake','yes'],['bleeding','no']])
 assert.equal((await row(c.token))!.media[0].by,'crew')
 assert.equal((await row(crew.token))!.answers,undefined)
 await x.call(path+'/answers',crew.token,{awake:'yes',at:note!.at})
 await x.call(path+'/dangers',c.token,{tags:['fire']})
 await x.call(path+'/arrived',crew.token,{})
 const asked=await x.call(path+'/ask-hospitals',crew.token,{needs:['general'],age:'adult',urgency:1,note:'',treatment:'',targets:[h.me.hospitalId,j.me.hospitalId]})
 assert.doesNotMatch(JSON.stringify(await x.state(h.token)),/"fire"|"heard"|"awake"/)
 await x.call('referrals/'+asked.requestId+'/answer',h.token,{yes:true,confirmedBy:'Dr Demo'})
 const at=(await row(h.token))!
 assert.deepEqual(at.dangers,['fire']);assert.equal(at.answers!.from!.awake!.by,'crew')
 assert.equal(at.media[0].by,'crew');assert.equal('heard' in at.media[0],false)
 assert.doesNotMatch(JSON.stringify(await x.state(h.token)),/خون بند|"signs"/)
 assert.doesNotMatch(JSON.stringify([await x.state(j.token),await x.state(person)]),new RegExp('"heard"|خون بند|'+id))
 const played=await x.req('media/'+id,h.token);assert.equal(played.statusCode,200);assert.equal(played.headers['content-type'],'audio/wav')
 assert.equal((await x.req('media/'+id,j.token)).statusCode,404)
})
test('each answer keeps who said it and when, old records too',async t=>{
 const x=await start();t.after(()=>x.app.close())
 const c=await x.login('control'),person=await x.device(),e=await x.create(person,{}),path='emergencies/'+e.id+'/answers'
 const ago=(s:number)=>new Date(Date.now()-s*1000).toISOString(),[t60,t40,t30,t20]=[60,40,30,20].map(ago)
 await x.db.query('update incidents set answers=$2 where id=$1',[e.id,JSON.stringify({breathing:'yes',bleeding:'unsure',by:'person',at:t60})])
 const a=(await x.call(path,c.token,{awake:'yes',at:t30})).answers!
 assert.deepEqual(a,{awake:'yes',breathing:'yes',bleeding:'unsure',by:'control',at:t30,from:{awake:{by:'control',at:t30},breathing:{by:'person',at:t60},bleeding:{by:'person',at:t60}}})
 // One part is late, the other is news. Each is judged alone.
 const b=await x.call(path,person,{awake:'no',bleeding:'yes',at:t40})
 assert.deepEqual([b.answers!.awake,b.answers!.bleeding,b.answers!.by,b.answers!.from!.bleeding],['yes','yes','control',{by:'person',at:t40}])
 assert.ok(b.log.some(l=>l.text==='Heavy bleeding: yes. Awake: no. (Sent earlier, arrived late.)'))
 assert.equal((await x.call(path,person,{awake:'no',at:t20})).answers!.from!.awake!.by,'person')
})
test('what a second caller said is kept for control only',async t=>{
 const x=await start();t.after(()=>x.app.close())
 const c=await x.login('control'),h=await x.login('hosp1'),first=await x.device(),second=await x.device()
 const e=await x.create(first,{lat:center.lat+.2,lng:center.lng}),joined=await x.create(second,{lat:center.lat+.2,lng:center.lng,kind:'crash',people:3,note:'Two are trapped'})
 assert.equal(joined.id,e.id)
 const mine=(await x.state(c.token)).emergencies.find(i=>i.id===e.id)!
 assert.deepEqual([mine.kind,mine.people,mine.note,mine.reports],['hurt',1,undefined,2])
 assert.equal(mine.log.filter(l=>l.text==='Another report joined. Crash. People: 3. Note: Two are trapped').length,1)
 assert.doesNotMatch(JSON.stringify([await x.state(h.token),await x.state(first),await x.state(second)]),/Another report|Two are trapped/)
})
test('a database from before the voice notes gets the table once',async()=>{
 const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),dir=await mkdtemp(tmpdir()+'/zimma-db-')
 try{
  let db=await database(undefined,dir);await db.exec('drop table hearings');await db.close()
  for(let i=0;i<2;i++){db=await database(undefined,dir);assert.equal((await db.query('select 1 from hearings')).length,0);await db.close()}
 }finally{await rm(dir,{recursive:true,force:true})}
})

test('Gemini writes the note, and our own computer is the backup',async t=>{
 const {createServer}=await import('node:http')
 let status=200,seen:any,key:unknown,answer=JSON.stringify({text:'میری مدد کرو، خون بہ رہا ہے'})
 const srv=createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;seen=JSON.parse(b);key=q.headers['x-goog-api-key']
  r.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify({candidates:[{content:{parts:[{text:'x',thought:true},{text:answer}]}}]}))})
 await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>srv.close())
 const g=gemini('FAKE',undefined,'http://127.0.0.1:'+(srv.address() as {port:number}).port),own:Ears={ready:async()=>true,hear:async()=>'own'}
 const tone=wavOf(Int16Array.from({length:16000},(_,i)=>Math.sin(i/5)*6000)),both=firstOf(g,own)
 assert.match(await both.hear(tone),/خون/)
 assert.equal(key,'FAKE');assert.equal(seen.contents[0].parts[1].inlineData.mimeType,'audio/wav');assert.ok(!JSON.stringify(seen).includes('FAKE'))
 seen=undefined;assert.equal(await both.hear(wavOf(new Int16Array(16000))),'');assert.equal(seen,undefined,'silence is never sent')
 answer='not json';assert.equal(await both.hear(tone),'own')
 status=429;assert.equal(await both.hear(tone),'own')
 await assert.rejects(firstOf(g).hear(tone))
})
