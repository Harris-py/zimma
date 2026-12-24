// A small stand-in for the server with the FEATURES.md calls, for tests and for looking at screens. Not the real server.
import {createServer,type IncomingMessage} from 'node:http'
import type {AddressInfo} from 'node:net'
import type {Emergency} from '../../shared/types'
export async function fake({features=true,port=0}={}){
 const list:Emergency[]=[],calls:{path:string;body:any}[]=[],files=new Map<string,{type:string;body:Buffer}>()
 const state={down:false,networkOn:true,sms:null as string|null,noProfile:false,profile:undefined as any}
 const read=(req:IncomingMessage)=>new Promise<Buffer>(done=>{const b:Buffer[]=[];req.on('data',x=>b.push(x));req.on('end',()=>done(Buffer.concat(b)))})
 const now=()=>new Date().toISOString()
 const server=createServer(async(req,res)=>{
  const raw=await read(req),path=(req.url??'').split('?')[0].replace('/api/','')
  if(state.down)return void req.socket.destroy()
  const send=(code:number,data:unknown)=>{res.writeHead(code,{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'});res.end(JSON.stringify(data))}
  if(req.method==='OPTIONS')return send(200,{})
  let body:any={};try{body=JSON.parse(raw.toString()||'{}')}catch{/* a file */}
  if(req.method!=='GET')calls.push({path,body})
  if(path==='health')return send(200,{ok:true})
  if(path==='config')return send(200,{demoMode:true,networkOn:state.networkOn,smsNumber:state.sms,checkSeconds:30,center:[74.3436,31.5497]})
  if(path==='device')return send(200,{token:'t'})
  if(path==='places')return send(200,{hospitals:[{id:'1',name:'Mayo Hospital (demo)',lat:31.571,lng:74.315},{id:'2',name:'Jinnah Hospital (demo)',lat:31.485,lng:74.297}]})
  if(path==='state')return send(200,{v:1,me:{id:'p',role:'person',label:''},now:now(),demoMode:true,networkOn:state.networkOn,emergencies:list,units:[],hospitals:[]})
  if(path==='me/profile'){if(state.noProfile)return send(400,{error:'Check the required fields.'});if(req.method==='PUT')state.profile=body;return send(200,body)}
  if(path.startsWith('media/')){const f=files.get(path.slice(6));if(!f)return send(404,{error:'Not found.'});res.writeHead(200,{'content-type':f.type,'access-control-allow-origin':'*'});return void res.end(f.body)}
  if(path==='emergencies'){
   const old=list.find(e=>e.clientId===body.clientId);if(old)return send(200,old)
   const card=state.profile?.family?.[body.forFamily],match=card&&card.name===body.forFamilyName?card:undefined
   const check=['fall','crash'].includes(body.kind)
   const e={...body,profile:match,id:'e'+(list.length+1),code:'Z-10'+list.length,status:check?'checking':'open',at:now(),sim:false,exact:true,source:'app',people:body.people??1,reports:1,suspect:false,needsHuman:false,media:[],volunteers:0,
    log:[{at:now(),text:'Help requested',who:'phone'}],checkUntil:check?new Date(Date.now()+(body.kind==='fall'?10000:30000)).toISOString():undefined} as Emergency
   list.push(e);return send(200,e)
  }
  const [,id,verb,promptId,sub]=path.split('/'),e=list.find(x=>x.id===id)
  if(!e)return send(404,{error:'Not found.'})
  if(!verb)return send(200,e)
  if(e.status==='closed')return send(409,{error:'Closed.'})
  if(verb==='ok'){e.status='false_alarm';return send(200,e)}
  if(verb==='send-now'){e.status='open';return send(200,e)}
  if(verb==='safe'){e.saysSafe={by:'person',at:now()};return send(200,e)}
  if(verb==='going'){e.volunteers++;return send(200,e)}
  if(verb==='family-link')return send(200,{url:'/?family=abc'})
  if(verb==='media'){const m={id:'m'+files.size,kind:/photo_front/.test(raw.toString('latin1'))?'photo_front' as const:/name="kind"\r\n\r\nvoice/.test(raw.toString('latin1'))?'voice' as const:'photo_back' as const,url:'',at:now()};e.media.push(m);return send(200,m)}
  if(verb==='location'){
   if(body.lat!==undefined&&body.at>=e.locationAt)Object.assign(e,{lat:body.lat,lng:body.lng,locationAt:body.at})
   if(features&&body.landmark)e.landmark=body.landmark
   if(features&&body.battery!==undefined)e.battery=body.battery
   return send(200,e)
  }
  if(features&&verb==='dangers'){e.dangers=body.tags;return send(200,e)}
  if(features&&verb==='answers'){const {at,...x}=body;if(!e.answers||at>=e.answers.at)e.answers={...e.answers,...x,by:'person',at};return send(200,e)}
  if(features&&verb==='ring'&&promptId==='heard'){if(body.refused===false){e.ring=undefined;return send(200,e)}if(!e.ring)return send(409,{error:'Not ringing.'});if(body.refused)e.ring={...e.ring,refused:true};else e.ring={...e.ring,heardAt:now()};return send(200,e)}
  if(features&&verb==='prompts'&&sub==='reply'){const p=e.prompts?.find(x=>x.id===promptId);if(!p)return send(404,{error:'Not found.'});p.answer??=body.answer;p.answeredAt??=now();return send(200,e)}
  send(404,{error:'Not found.'})
 })
 await new Promise<void>(done=>server.listen(port,'127.0.0.1',done))
 server.unref()
 return {base:'http://127.0.0.1:'+(server.address() as AddressInfo).port,list,calls,files,state,now,stop:()=>{server.closeAllConnections();return new Promise(done=>server.close(done))}}
}
