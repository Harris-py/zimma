// The only way this server calls an address a partner or the control room typed in.
import http from 'node:http'
import https from 'node:https'
import {lookup} from 'node:dns'
import {BlockList,isIP} from 'node:net'
import {Problem,check} from './view.ts'

const inside=new BlockList()
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
 ['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)
 inside.addSubnet(net,bits,'ipv4')
for(const [net,bits] of [['::',96],['64:ff9b::',32],['100::',64],['2001::',23],['2001:db8::',32],['2002::',16],['fc00::',7],['fe80::',9],['ff00::',8]] as const)
 inside.addSubnet(net,bits,'ipv6')
export function isPrivate(ip:string):boolean{
 const v=isIP(ip)
 if(!v)return true
 const mapped=ip.match(/^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([\da-f]{1,4}):([\da-f]{1,4}))$/i)
 if(mapped){
  if(mapped[1])return isPrivate(mapped[1])
  const [a,b]=[parseInt(mapped[2],16),parseInt(mapped[3],16)]
  return isPrivate([a>>8,a&255,b>>8,b&255].join('.'))
 }
 return inside.check(ip,v===4?'ipv4':'ipv6')
}
export function address(raw:string,production:boolean){
 let u:URL
 try{u=new URL(raw)}catch{throw new Problem('Enter a full web address.')}
 check(['http:','https:'].includes(u.protocol),'The web address must start with http or https.',400)
 check(!u.username&&!u.password,'Leave the user name and password out of the web address.',400)
 const host=u.hostname.replace(/^\[|\]$/g,'').replace(/\.$/,'')
 if(production)check(isIP(host)?!isPrivate(host):!/(^|\.)(localhost|local|internal|lan|home\.arpa)$/i.test(host)&&host.includes('.'),
  'That address is on a private network.',400)
 return u
}
// The name is checked at the moment of connecting, so it cannot be pointed inside afterwards.
export async function reach(raw:string,o:{method:'GET'|'POST';headers?:Record<string,string>;body?:string;production:boolean;signal?:AbortSignal;max?:number;timeout?:number}){
 const u=address(raw,o.production)
 const stop=AbortSignal.timeout(o.timeout??5000),signal=o.signal?AbortSignal.any([o.signal,stop]):stop
 return new Promise<{status:number;body:string}>((done,fail)=>{
  const req=(u.protocol==='https:'?https:http).request(u,{method:o.method,signal,agent:false,
   headers:{...o.headers,...(o.body===undefined?{}:{'content-type':'application/json','content-length':String(Buffer.byteLength(o.body))})},
   lookup:(host,opts,cb)=>lookup(host,{...opts,all:true},(err,list)=>{
    if(err)return cb(err,'',4)
    if(o.production&&list.some(a=>isPrivate(a.address)))return cb(new Error('private address'),'',4)
    if(opts.all)(cb as unknown as (e:null,l:typeof list)=>void)(null,list)
    else cb(null,list[0].address,list[0].family)
   })},res=>{
   const parts:Buffer[]=[]
   let size=0
   res.on('data',(d:Buffer)=>{
    size+=d.length
    if(size>(o.max??65536))req.destroy(new Error('answer too large'))
    else parts.push(d)
   })
   res.on('end',()=>done({status:res.statusCode??0,body:Buffer.concat(parts).toString()}))
   res.on('error',fail)
  })
  req.on('error',fail)
  req.end(o.body)
 })
}
export const trouble=(e:unknown)=>{
 const m=(e as Error).message??''
 return (e as Error).name==='TimeoutError'||/timeout/i.test(m)?'No answer in 5 seconds.':m==='private address'?'That address is on a private network.'
  :m==='answer too large'?'Their answer was too large.':'Could not connect.'
}
