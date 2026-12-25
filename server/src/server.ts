import Fastify,{type FastifyRequest} from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import serve from '@fastify/static'
import {existsSync} from 'node:fs'
import {z} from 'zod'
import {database,root,places,center,type DB} from './db.ts'
import {check,Problem,network} from './view.ts'
import {identity,same,session,authenticate,hash} from './auth.ts'
import {maxSize} from './media.ts'
import {inbound,verify,webhook} from './inbound.ts'
import {explain} from './errors.ts'
import {adopt,demoDispatch,partnerApi} from './partner.ts'
import {deliver} from './deliver.ts'
import {linkRoutes} from './links.ts'
import {short} from './schema.ts'
import {phone,type Gateway} from './outbox.ts'
import {bearer,routes} from './routes.ts'
import {streams,localBus,type Bus} from './stream.ts'
import {worker,refreshDemo} from './worker.ts'
import {roads,type Fetcher} from './roads.ts'
import type {Ears} from './ai/hear.ts'
import {listen} from './ai/listen.ts'
import {join} from './join.ts'
import {carried,deliver as bring,relayKey} from './relay.ts'

export interface Options {
 db?:DB; pin?:string; gateway?:Gateway; keys?:string[]; origins?:string[]
 demoPartner?:{key:string;secret:string}; production?:boolean
 router?:Fetcher   // without it every route is a straight line and nobody is called
 publicUrl?:string
 ears?:Ears        // without it voice notes are only played, never written down
 timer?:boolean; bus?:Bus; onError?:(err:unknown)=>void
}
function allowed(origin:string,list:string[]){
 try{
   const u=new URL(origin)
   return list.includes(origin)||(['http:','https:'].includes(u.protocol)&&
    /^(localhost|\[::1\]|(?:10|127)\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(u.hostname))
 }catch{return false}
}
export async function build(o:Options={}){
 const pin=o.pin??(process.env.NODE_ENV==='production'?undefined:'demo')
 if(!pin)throw new Error('Set DEMO_PIN before starting in production.')
 const db=o.db??await database()
 const bus=o.bus??localBus(),g=o.gateway??{}
 const publish=()=>bus.publish()
 const app=Fastify({logger:false,bodyLimit:128*1024,requestTimeout:30000})
 const production=o.production??process.env.NODE_ENV==='production'
 await adopt(db,o.keys??[])
 if(o.demoPartner&&!production)await demoDispatch(db,o.demoPartner)
 const links=deliver(db,g,publish,production)
 const ways=roads(o.router)
 if(!production)await db.transaction(tx=>refreshDemo(tx,true))
 const queue=worker(db,g,publish,links,ways,!production,listen(db,o.ears,publish))
 const live=streams(bus)
 const hits=new Map<string,number>()
 let window=Date.now()
 const clear=setInterval(()=>{hits.clear();window=Date.now()},60000)
 function limit(key:string,max:number){
   const count=(hits.get(key)??0)+1
   hits.set(key,count)
   check(count<=max,'Please wait a minute and try again.',429)
 }
 app.addHook('preClose',async()=>{live.close();clearInterval(clear);await queue.stop();bus.close()})
 app.addHook('onClose',async()=>db.close())
 app.addHook('onRequest',async(req,reply)=>{
   reply.header('X-Content-Type-Options','nosniff').header('Cache-Control','no-store')
   if(req.headers.origin)check(allowed(req.headers.origin,o.origins??[]),'Origin not allowed.',403)
 })
 await app.register(cors,{origin:(origin,cb)=>cb(null,!origin||allowed(origin,o.origins??[])),methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS']})
 await app.register(multipart,{limits:{fileSize:maxSize,files:1,fields:4,parts:5,fieldSize:256}})
 app.setErrorHandler((err:Error,_req,reply)=>{
   const {code,error}=explain(err)
   if(code===500)o.onError?.(err)
   if(code===429)reply.header('Retry-After',Math.max(1,Math.ceil((window+60000-Date.now())/1000)))
   reply.code(code).send({error})
 })
 app.setNotFoundHandler(async(_req,reply)=>reply.code(404).send({error:'Not found.'}))
 app.get('/api/health',async()=>({ok:true,networkOn:await network(db)}))
 const relay=await relayKey(db)
 const config={demoMode:true,center:[center.lng,center.lat],smsNumber:phone(g.number??''),checkSeconds:30,relayKey:relay.getPublicKey('base64')}
 app.get('/api/config',async()=>({...config,networkOn:await network(db)}))
 app.get('/api/places',async()=>places)
 app.get('/api/accounts',async()=>db.query('select account,role,label from accounts where account is not null order by role,account'))
 app.post('/api/login',async req=>{
   limit('login:'+req.ip,30)
   const b=z.object({account:short,pin:z.string().max(256)}).parse(req.body)
   check(same(pin,b.pin),'Check the account and PIN.',401)
   const result=await db.transaction(async tx=>{
    const [a]=await tx.query<{id:string}>('select id from accounts where account=$1',[b.account])
    check(a,'Check the account and PIN.',401)
    return session(tx,a.id)
   })
   publish()
   return result
 })
 app.post('/api/device',async req=>{
   limit('device:'+req.ip,300)
   const {deviceId}=z.object({deviceId:short}).parse(req.body)
   return db.transaction(async tx=>session(tx,await identity(tx,'device:'+deviceId)))
 })
 // Another phone brings a sealed alert. That phone must be signed in, but it learns nothing from it.
 app.post('/api/relay',async req=>{
   const {sealed}=carried.parse(req.body)
   const result=await db.transaction(async tx=>{
    const me=await authenticate(tx,bearer(req))
    limit('relay:'+me.id,60)
    return bring(tx,g,relay,sealed,me.id)
   })
   publish()
   return result
 })
 app.get('/api/stream',async(req,reply)=>{
   await db.transaction(tx=>authenticate(tx,bearer(req,true)))
   reply.hijack()
   for(const [key,value] of Object.entries(reply.getHeaders()))if(value!==undefined)reply.raw.setHeader(key,value)
   reply.raw.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform',
    'X-Accel-Buffering':'no','Connection':'keep-alive'})
   live.add(reply.raw)
 })
 await app.register(async child=>{
   child.removeContentTypeParser('application/json')
   child.addContentTypeParser('application/json',{parseAs:'buffer'},(_req,b,done)=>done(null,b))
   child.post('/api/sms/inbound',async(req:FastifyRequest)=>{
    const raw=req.body
    check(Buffer.isBuffer(raw),'JSON required.',415)
    verify(g,raw,String(req.headers['x-timestamp']??''),String(req.headers['x-signature']??''))
    let json:unknown
    try{json=JSON.parse(raw.toString())}catch{throw new Problem('Invalid JSON.')}
    const b=webhook.parse(json)
    const eventId=hash((b.deviceId??'')+':'+(b.id??b.payload.messageId??raw.toString()))
    const result=await db.transaction(tx=>inbound(tx,g,b.payload.sender,b.payload.message,eventId))
    publish()
    return result
   })
 })
 partnerApi(app,db,g,limit,publish,ways)
 linkRoutes(app,routes(app,db,bus,g,limit,ways,o.publicUrl?.replace(/\/$/,''),o.ears),db,links,limit,publish,production,ways)
 if(!production)join(app,o.publicUrl?.replace(/\/$/,''))
 if(existsSync(root+'dashboard/dist/index.html'))await app.register(serve,{root:root+'dashboard/dist'})
 if(o.timer!==false){await queue.tick();queue.start()}
 return {app,db,tick:queue.tick,links,live}
}
