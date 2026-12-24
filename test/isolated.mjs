// Two real processes. Copy only code and static inputs. No inherited DB, SMS, proxy or routing config.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'

export async function isolated(port,dispatch){
 for(const p of [port,dispatch]){
  const probe=createServer().listen(p,'127.0.0.1')
  await once(probe,'listening')
  await new Promise(resolve=>probe.close(resolve))
 }
 const src=fileURLToPath(new URL('../',import.meta.url)),dir=mkdtempSync(tmpdir()+'/zimma-')+'/'
 const kids=new Set()
 const Z='http://127.0.0.1:'+port,D='http://127.0.0.1:'+dispatch
 const env={PATH:process.env.PATH,ROUTES:'off',PORT:String(port),ZIMMA_URL:Z,SMS_WEBHOOK_KEY:'test-only',
  PARTNER_DEMO_KEY:'zk_FAKE_dev_only_demo_dispatch',PARTNER_DEMO_SECRET:'FAKE_dev_only_signing_secret'}
 function cleanup(){
  for(const p of kids)p.kill('SIGKILL')
  rmSync(dir,{recursive:true,force:true})
 }
 process.once('exit',cleanup)
 for(const path of ['db','data','shared','partner-demo/public','partner-demo/src','server/src','server/package.json','partner-demo/package.json'])
  cpSync(src+path,dir+path,{recursive:true,filter:f=>!f.endsWith('/.data')})
 for(const name of ['server','partner-demo'])symlinkSync(src+name+'/node_modules',dir+name+'/node_modules','dir')
 // Both ends hard-code 4100. Fail closed if the entry points change.
 function replace(path,from,to){
  const source=readFileSync(dir+path,'utf8')
  if(!source.includes(from))throw Error('Check test setup in '+path)
  writeFileSync(dir+path,source.replace(from,to))
 }
 replace('partner-demo/src/main.ts','port: 4100','port: '+dispatch)
 replace('server/src/partner.ts','http://127.0.0.1:4100/hooks/zimma',D+'/hooks/zimma')
 replace('server/src/main.ts',"host:'0.0.0.0'","host:'127.0.0.1'")
 async function run(name){
  const p=spawn(process.execPath,['--import','tsx','src/main.ts'],{cwd:dir+name,env})
  kids.add(p)
  p.once('exit',()=>kids.delete(p))
  let output=''
  p.stdout.on('data',d=>output+=d)
  p.stderr.on('data',d=>output+=d)
  const ready=name==='server'?'listening on port '+port:D
  for(let i=0;i<1200&&kids.has(p);i++){   // a busy laptop needs up to a minute to build the database
   if(output.includes(ready))return p
   await wait(50)
  }
  throw Error(name+' failed to start '+output.slice(-500))
 }
 async function kill(p,signal='SIGTERM'){
  if(!kids.has(p))return
  const done=once(p,'exit')
  p.kill(signal)
  await done
 }
 return {Z,D,run,kill,replace,async close(){
  await Promise.all([...kids].map(p=>kill(p,'SIGKILL')))
  process.removeListener('exit',cleanup)
  cleanup()
 }}
}
