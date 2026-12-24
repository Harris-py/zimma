import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createServer,type IncomingHttpHeaders} from 'node:http'
import type {AddressInfo} from 'node:net'
import type {Connection,Emergency,Me,State} from '../../shared/types.ts'
import {build,type Options} from '../src/server.ts'
import {center} from '../src/db.ts'
import {iso} from '../src/view.ts'

export type Login={token:string;me:Me}
export type Method='GET'|'POST'|'PUT'|'PATCH'|'DELETE'
export type Change={seq:number;type:string;at:string;data:any}
export interface Partner {id:string;key:string;secret:string}
let step=0   // each new emergency is far enough away not to join an earlier one
export async function start(extra:Options={}){
 const built=await build({timer:false,pin:'demo',onError:e=>console.error(e),...extra})
 const {app}=built
 await built.db.query('update city_settings set reserve_percent=100')   // the demo starts at 25; tests set their own
 const req=(path:string,token='',body?:object,method:Method=body?'POST':'GET')=>
  app.inject({url:'/api/'+path,method,headers:token?{authorization:'Bearer '+token}:{},payload:body})
 async function call<T=Emergency>(path:string,token='',body?:object,method?:Method){
  const res=await req(path,token,body,method)
  assert.equal(res.statusCode,200,path+' '+res.body)
  return res.json<T>()
 }
 const login=(account:string)=>call<Login>('login','',{account,pin:'demo'})
 const device=async()=>(await call<Login>('device','',{deviceId:randomUUID()})).token
 const state=(token:string)=>call<State>('state',token)

 const create=(token:string,o:object={})=>call('emergencies',token,{clientId:randomUUID(),kind:'hurt',lat:center.lat+.00123+ ++step*.004,lng:center.lng+.00123,locationAt:iso(),...o})
 async function partner(control:string,name:string,o:object={}):Promise<Partner>{
  const r=await call<{connection:Connection;key:string;secret:string}>('connections',control,{name,scopes:['emergencies','units','hospitals'],...o})
  return {id:r.connection.id,key:r.key,secret:r.secret}
 }
 const v1=async(p:{key:string},method:Method,path:string,body?:object)=>{
  const r=await app.inject({url:'/v1/'+path,method,headers:{'x-zimma-key':p.key},payload:body})
  return {http:r.statusCode,headers:r.headers,...r.json()} as Record<string,any>
 }
 const unit=(p:Partner,id:string,o:object={})=>v1(p,'PUT','units/'+id,{label:'Van '+id,kind:'ambulance',lat:center.lat,lng:center.lng,state:'free',at:iso(),...o})
 const feed=async(p:Partner,after=0)=>(await v1(p,'GET','changes?limit=500&after='+after)).items as Change[]
 return {...built,req,call,login,device,state,create,partner,v1,unit,feed}
}
export type Api=Awaited<ReturnType<typeof start>>

export async function hook(){
 const got:{headers:IncomingHttpHeaders;raw:string;body:Change}[]=[]
 const o={status:200,location:'',pull:{items:[] as object[],next:0},asked:[] as string[]}
 const server=createServer((req,res)=>{
  let raw=''
  req.on('data',d=>raw+=d).on('end',()=>{
   if(req.method==='GET'){o.asked.push(req.url!);return res.end(JSON.stringify(o.pull))}
   if(o.status===200)got.push({headers:req.headers,raw,body:JSON.parse(raw)})
   res.writeHead(o.status,o.location?{location:o.location}:{}).end()
  })
 })
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',r))
 return {o,got,url:'http://127.0.0.1:'+(server.address() as AddressInfo).port,close:()=>{server.closeAllConnections();server.close()}}
}
export const due=(a:Api)=>a.db.query("update changes set next_at=now() where state='waiting'")
