import {test} from 'node:test'
import assert from 'node:assert/strict'
import {wavOf} from '../src/ai/hear.ts'
import {start,type Api} from './help.ts'

const wav=Buffer.from(wavOf(new Int16Array(8000)))
const send=(x:Api,token:string,file=wav,type='audio/wav')=>x.app.inject({
 method:'POST',
 url:'/api/ai/try',
 headers:{authorization:'Bearer '+token,'content-type':'multipart/form-data; boundary=b'},
 payload:Buffer.concat([
  Buffer.from('--b\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\nContent-Type: '+type+'\r\n\r\n'),
  file,
  Buffer.from('\r\n--b--\r\n')
 ])
})

test('voice AI try works for control only and writes nothing',async t=>{
 const heard:(boolean|undefined)[]=[]
 const x=await start({ears:{ready:async()=>true,hear:async(_s,crew)=>{heard.push(crew);return 'گھر میں آگ لگ گئی ہے'}}})
 t.after(()=>x.app.close())
 const [c,amb,hosp]=await Promise.all(['control','amb1','hosp1'].map(x.login))
 const [before]=await x.db.query<{n:number}>('select count(*)::int n from media')

 assert.deepEqual(await x.call<{voice:boolean}>('ai',c.token),{voice:true})
 assert.equal((await x.req('ai',amb.token)).statusCode,403)
 assert.equal((await x.req('ai',hosp.token)).statusCode,403)

 const ok=await send(x,c.token)
 assert.equal(ok.statusCode,200,ok.body)
 const body=ok.json<{text:string|null;signs:{k:string;v?:string;said:string}[];ms:number}>()
 assert.equal(body.text,'گھر میں آگ لگ گئی ہے')
 assert.deepEqual(body.signs,[{k:'fire',said:'گھر میں آگ لگ گئی ہے'}])
 assert.equal(typeof body.ms,'number')
 assert.ok(body.ms>=0)
 assert.deepEqual(heard,[undefined])

 assert.equal((await send(x,amb.token)).statusCode,403)
 assert.equal((await send(x,hosp.token)).statusCode,403)
 assert.equal((await send(x,c.token,Buffer.from('RIFF....nothing'))).statusCode,415)

 const [after]=await x.db.query<{n:number}>('select count(*)::int n from media')
 assert.equal(after.n,before.n)
 assert.equal((await x.db.query('select 1 from hearings')).length,0)
})

test('voice AI try returns 503 when no engine, off, or failing',async t=>{
 const none=await start()
 const off=await start({ears:{ready:async()=>false,hear:async()=>'x'}})
 const broken=await start({ears:{ready:async()=>true,hear:async()=>{throw new Error('down')}}})
 t.after(()=>Promise.all([none,off,broken].map(x=>x.app.close())))

 for(const x of [none,off]){
  const c=await x.login('control')
  assert.deepEqual(await x.call<{voice:boolean}>('ai',c.token),{voice:false})
  const r=await send(x,c.token)
  assert.equal(r.statusCode,503)
  assert.deepEqual(r.json(),{error:'The voice AI is not running.'})
 }
 const c=await broken.login('control')
 const r=await send(broken,c.token)
 assert.equal(r.statusCode,503)
 assert.deepEqual(r.json(),{error:'The voice AI is not running.'})
})

test('voice AI try runs one at a time and returns 429 while busy',async t=>{
 let release=()=>{}
 let entered=()=>{}
 const waiting=new Promise<void>(r=>{entered=r})
 const x=await start({ears:{ready:async()=>true,hear:()=>{entered();return new Promise<string>(r=>{release=()=>r('')})}}})
 t.after(()=>{release();return x.app.close()})
 const c=await x.login('control')

 const first=send(x,c.token)
 await waiting
 const second=await send(x,c.token)
 assert.equal(second.statusCode,429)
 release()
 const done=await first
 assert.equal(done.statusCode,200)
 assert.equal(done.json<{text:string|null}>().text,null)
})
