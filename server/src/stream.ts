import type {ServerResponse} from 'node:http'
export interface Bus {
 version:number; publish():void; subscribe(fn:(v:number)=>void):()=>void; close():void
}
export function localBus():Bus{
 const listeners=new Set<(v:number)=>void>()
 let timer:NodeJS.Timeout|undefined
 return {
  version:Date.now(),
  publish(){
   this.version++
   timer??=setTimeout(()=>{
    timer=undefined
    for(const fn of listeners)fn(this.version)
   },500)
  },
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
  close(){clearTimeout(timer);listeners.clear()}
 }
}
export function streams(bus:Bus){
 const clients=new Set<ServerResponse>()
 // A client that stopped reading is dropped at once, so nothing piles up. It reconnects by itself.
 const push=(res:ServerResponse,text:string)=>{if(!res.write(text)){clients.delete(res);res.destroy()}}
 const ping=setInterval(()=>{for(const res of clients)push(res,': ping\n\n')},15000)
 const unsubscribe=bus.subscribe(v=>{
  for(const res of clients)push(res,'event: change\ndata: '+JSON.stringify({v})+'\n\n')
 })
 return {get size(){return clients.size},add(res:ServerResponse){
  res.on('error',()=>clients.delete(res))
  res.once('close',()=>clients.delete(res))
  // It may have left while we checked its token. Then 'close' has already passed.
  if(res.destroyed||res.socket?.destroyed)return
  clients.add(res)
  push(res,': connected\n\n')
 },close(){
  clearInterval(ping);unsubscribe()
  for(const res of clients)res.end()
 }}
}
