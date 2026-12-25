import type {FastifyInstance} from 'fastify'
import {createReadStream,existsSync,statSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import {root} from './db.ts'
import {Problem} from './view.ts'

// Helps another phone on the same Wi-Fi or hotspot join the demo: the address to scan, and the Android app file if this computer has one.
const file=root+'zimma.apk'
const home=/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/
function wifi(){
 const all=Object.entries(networkInterfaces()).flatMap(([name,list])=>(list??[]).filter(a=>a.family==='IPv4'&&!a.internal&&home.test(a.address)).map(a=>({name,ip:a.address})))
 // en0, en1, wlan0 or eth0 first. A VPN or a virtual machine also has an address, but phones cannot reach it.
 return (all.find(a=>/^(en|wl|eth)/.test(a.name))??all[0])?.ip
}
export function join(app:FastifyInstance,publicUrl?:string){
 app.get('/api/join',async()=>{
  const ip=wifi(),at=app.server.address()
  const url=publicUrl&&!/\/\/(localhost|127\.)/.test(publicUrl)?publicUrl:ip&&at&&typeof at==='object'?`http://${ip}:${at.port}`:undefined
  return {url,apk:existsSync(file)?statSync(file).size:undefined}
 })
 app.get('/zimma.apk',async(_req,reply)=>{
  if(!existsSync(file))throw new Problem('Not found.',404)
  return reply.header('Content-Length',statSync(file).size).header('Content-Disposition','attachment; filename="Zimma.apk"')
   .type('application/vnd.android.package-archive').send(createReadStream(file))
 })
}
