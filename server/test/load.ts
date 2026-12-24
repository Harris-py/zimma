import {randomUUID} from 'node:crypto'
import {build} from '../src/server.ts'
import {iso} from '../src/view.ts'

// Always isolated from the demo database and any configured SMS gateway.
// One connected partner, so the cost of writing its feed is included.
const {app}=await build({pin:'load-only',keys:['load-partner']})
const base=await app.listen({host:'127.0.0.1',port:0})+'/api/'
const controller=new AbortController()
const streams:ReadableStreamDefaultReader<Uint8Array>[]=[]
let errors=0
async function post(path:string,body:object,token?:string){
 const res=await fetch(base+path,{method:'POST',headers:{'content-type':'application/json',
  ...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)})
 if(!res.ok)throw new Error(path+' failed: '+res.status)
 return res.json() as Promise<{token:string;id:string}>
}
try{
 const phones=await Promise.all(Array.from({length:200},()=>post('device',{deviceId:randomUUID()})))
 await Promise.all(phones.slice(0,100).map(async({token})=>{
   const res=await fetch(base+'stream?token='+token,{signal:controller.signal})
   if(!res.ok||!res.body)throw new Error('Could not open event stream')
   const reader=res.body.getReader()
   streams.push(reader)
   await reader.read()
 }))
 const changes=Promise.all(streams.map(async reader=>{
   const decoder=new TextDecoder()
   let buffer=''
   while(!buffer.includes('event: change\n')){
     const chunk=await reader.read()
     if(chunk.done)throw new Error('Stream closed early')
     buffer+=decoder.decode(chunk.value)
   }
 }))
 const times=await Promise.all(phones.map(async({token},i)=>{
   const start=performance.now()
   try{
    const result=await post('emergencies',{clientId:randomUUID(),kind:'hurt',lat:31.47+i%20*.005,lng:74.27+Math.floor(i/20)*.01,locationAt:iso()},token)
    if(!result.id)errors++
   }catch{errors++}
   return performance.now()-start
 }))
 times.sort((a,b)=>a-b)
 const timeout=setTimeout(()=>controller.abort(),10000)
 try{await changes}catch{errors++}finally{clearTimeout(timeout)}
 console.log(`200 simultaneous posts, ${streams.length} SSE clients, 1 partner. p50 ${Math.round(times[99])} ms, p95 ${Math.round(times[189])} ms, errors ${errors}`)
 if(errors)process.exitCode=1
}finally{
 controller.abort()
 await Promise.allSettled(streams.map(r=>r.cancel()))
 await app.close()
}
