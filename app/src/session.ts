import type {Emergency,Profile,State,YesNo} from '../../shared/types'
import type {Lang} from './words'
import {Api,HttpError,type Config} from './api'
import {closed,delay,type Danger,type Extra,type Fix,type Home,type Pending} from './domain'
import {helperCard,restoreCard} from './medical'
import {live,ringing,silent,type Question} from './signals'

export interface Saved{
 access?:boolean[];deviceId:string;base:string;welcomed:boolean;profile:Profile;dirty?:boolean;
 pending?:Pending;last?:Emergency;config?:Config;home?:Home;lang?:Lang;protect?:boolean;near?:boolean;aloud?:boolean;mode?:'vehicle'|'drop'
}
export function message(error:unknown){
 return error instanceof Error && !/network|abort|fetch|timeout|JSON/i.test(error.message)?error.message:'Cannot reach the server.'
}
export class Session {
 api:Api
 state?:State
 online=false
 loading=true
 storageError=false
 error=''
 // Server clock minus phone clock. Unknown until the first state arrives.
 offset?:number
 // The server answered but does not have our emergency (for example, its data was reset).
 missing=false
 // After an emergency ends, protection waits until this time, so picking the phone up does not set it off again.
 rest=0
 private trip=Infinity
 private again=false
 private listeners=new Set<()=>void>()
 private version=0
 private configAt=0
 private retry?:ReturnType<typeof setTimeout>
 private failures=0
 private sending=false
 private syncing=false
 private polling=false
 private telling=false
 private revision=0
 stopped=false
 constructor(public data:Saved,private store:(value:Saved)=>Promise<void>){
  this.data={...data,profile:restoreCard(data.profile??{})}
  const p=data.pending
  if(p?.deadline&&!p.id&&!p.action&&(Date.now()>=p.deadline||Date.now()<p.created))
    this.data.pending={...p,action:'send-now'}
  this.api=new Api(data.base,data.deviceId)
 }
 subscribe=(f:()=>void)=>{this.listeners.add(f);return ()=>{this.listeners.delete(f)}}
 snapshot=()=>this.version
 emit(){this.version++;this.listeners.forEach(f=>f())}
 // Nothing is being asked for, so protection may watch. A closed emergency still on the screen does not stop it.
 get idle(){return !this.data.pending||!!this.data.last&&closed(this.data.last)}
 // Time left before protection watches again. Nothing while an emergency is going on.
 // The pause is 5 seconds. More than that means the phone's clock was set back, and that must not keep protection off.
 guard(now=Date.now()){
  if(!this.idle)return
  const left=this.rest-now
  return left>5000?0:Math.max(0,left)
 }
 save(patch:Partial<Saved>){
  const before=this.idle
  this.data={...this.data,...patch}
  if(!before&&this.idle)this.rest=Date.now()+5000
  this.emit()
  return this.store(this.data).then(()=>{if(this.storageError){this.storageError=false;this.emit()}}).catch(()=>{this.storageError=true;this.emit()})
 }
 // Keep the sample with the shortest round trip. Replace it if a clock was changed.
 private clock(server:number,from:number,to:number){
  const trip=to-from,offset=server-(from+to)/2
  if(!Number.isFinite(offset))return
  if(this.offset===undefined||trip<=this.trip||Math.abs(offset-this.offset)>(trip+this.trip)/2+250){this.offset=offset;this.trip=trip}
 }
 update(patch:Partial<Pending>){
   if(this.data.pending)return this.save({pending:{...this.data.pending,...patch}})
 }
 allow(index:number,enabled:boolean){
  const access=[...this.data.access??[]]
  access[index]=enabled
  this.save({access})
 }
 configure(base:string){
   if(base!==this.data.base){
    this.api=new Api(base,this.data.deviceId)
    this.state=undefined;this.online=false;this.loading=true;this.syncing=false;this.missing=false
    this.offset=undefined;this.trip=Infinity
    this.save({base,config:undefined,dirty:!!this.data.profile.checkedAt})
   }
   this.refresh();this.flush()
 }
 setProfile(profile:Profile){
   this.save({profile,dirty:true})
   this.refresh()
 }
 start(pending:Pending){
   if(!this.idle)return
   this.finish()
   this.error='';this.failures=0;this.missing=false
   this.save({pending,last:undefined})
   this.flush()
 }
 finish(){
   if(this.data.last && closed(this.data.last)){
    this.revision++
    this.save({pending:undefined,last:undefined})
   }
 }
 // After the server lost the emergency: ask again with the same clientId, or clear the phone.
 resend(){
  const p=this.data.pending
  if(!this.missing||!p)return
  this.missing=false;this.revision++;this.failures=0
  // Tell the new record what the person already told the old one.
  const given=Object.fromEntries(Object.entries(p.given??{}).map(([k,v])=>[k,{...v,state:undefined}]))
  this.save({pending:{...p,given,landmark:p.landmark&&{...p.landmark,state:undefined},dangers:p.dangers&&{...p.dangers,state:undefined},swapped:undefined,replies:undefined,ringDone:undefined,ringTold:undefined,
   silent:silent(p,this.data.last),id:undefined,attempted:false,late:undefined,going:undefined,muted:true,action:p.deadline?'send-now':undefined},last:undefined})
  this.flush()
 }
 abandon(){
  if(!this.missing)return
  this.missing=false;this.revision++;this.error=''
  this.save({pending:undefined,last:undefined})
 }
 decide(action:'ok'|'send-now'){
   const p=this.data.pending
   if(!p||this.data.last&&this.data.last.status!=='checking')return
   // "Send now" can be taken back only until the server has the emergency.
   if(p.action&&!(action==='ok'&&p.action==='send-now'&&!p.id))return
   if(action==='ok'&&!p.attempted&&!p.id){
     this.error=''
     this.save({pending:undefined,last:undefined})
     return
   }
   this.update({action})
   this.flush()
 }
 accept(e:Emergency){
  const p=this.data.pending
  if(!p||!e.id||!e.status||p.id&&p.id!==e.id)return
  if(this.data.last&&closed(this.data.last)&&!closed(e))return
  const serverDeadline=e.checkUntil&&this.offset!==undefined?Date.parse(e.checkUntil)-this.offset:p.deadline
  const deadline=serverDeadline&&p.deadline&&p.id&&Math.abs(serverDeadline-p.deadline)<250?p.deadline:serverDeadline
  const late=p.action==='ok'&&!['checking','false_alarm','closed'].includes(e.status)
  if(e.status!=='checking')this.error=''
  const was=this.data.last?.unit?.id,swap=was&&e.unit&&e.unit.id!==was?{swapped:e.unit.id}:{} // the person must look for another ambulance
  const card=p.body.forFamily===undefined?{}:{noCard:!e.profile}
  const next={...p,...card,...(late?{late}:{}),...swap,deadline,id:e.id,action:e.status==='checking'?p.action:undefined}
  // Never cache a second copy of the medical card or file URLs.
  const last={...e,profile:undefined,media:e.media.map(m=>({...m,url:''}))}
  if(JSON.stringify(last)!==JSON.stringify(this.data.last)||JSON.stringify(next)!==JSON.stringify(p))
    this.save({pending:next,last})
 }
 async refresh(){
  if(this.stopped)return
  if(this.syncing){this.again=true;return}
  this.syncing=true;this.again=false
  const api=this.api, revision=this.revision
  try{
    if(!this.data.config||Date.now()-this.configAt>60000){
      api.config().then(config=>{if(api===this.api&&!this.stopped){this.configAt=Date.now();if(JSON.stringify(config)!==JSON.stringify(this.data.config))this.save({config})}}).catch(()=>{})
    }
    const from=Date.now()
    const state=await api.state()
    if(api!==this.api||this.stopped)return
    const back=!this.online
    this.online=true;this.state=state
    this.clock(Date.parse(state.now),from,Date.now())
    // A kill between POST and the first secure write can leave only the server copy.
    if(!this.data.pending&&!this.sending&&revision===this.revision){
      const active=state.emergencies.find(e=>e.clientId&&!closed(e)&&!e.sim)
      if(active?.clientId){
        const {clientId,kind,lat,lng,locationAt,demo}=active
        const offset=this.offset??0,created=Date.parse(active.at)-offset
        this.save({pending:{body:{clientId,kind,lat,lng,locationAt,demo},id:active.id,attempted:true,created,
          unknown:active.note?.startsWith('Location unknown. Phone the sender.'),offered:true,
          deadline:active.checkUntil?Date.parse(active.checkUntil)-offset:undefined}})
      }
    }
    const current=state.emergencies.find(e=>{
      const p=this.data.pending
      return p?.id?e.id===p.id:!!e.clientId&&e.clientId===p?.body.clientId // our first reply may have been lost
    })
    if(revision===this.revision&&!this.sending){
      this.missing=!!this.data.pending?.id&&!current
      if(current)this.accept(current)
    }
    if(back)this.flush()
    const profile=this.data.profile
    if(this.data.dirty){
      try{
       await api.profile(profile)
       if(api===this.api&&!this.stopped&&profile===this.data.profile)this.save({dirty:false})
      }catch{/* keep the local revision for retry */}
    }
  }catch{
    if(api===this.api)this.online=false
  }finally{
    if(api===this.api){this.syncing=false;this.loading=false;this.emit();if(this.again)this.refresh()}
  }
 }
 // Never hold a request for a profile PUT. A stale list can attach the wrong allergies.
 private withCard(p:Pending){
  const {body}=p
  if(body.forFamily===undefined)return body
  const {profile,dirty}=this.data
  if(!dirty&&profile.share&&helperCard(profile,body))return body
  this.update({noCard:true})
  return {...body,forFamily:undefined,forFamilyName:undefined}
 }
 async flush(){
  if(this.sending||this.stopped)return
  clearTimeout(this.retry)
  let p=this.data.pending
  if(!p||p.id&&!p.action)return
  this.sending=true
  const api=this.api,clientId=p.body.clientId
  let reached=false
  try{
    if(!p.id){
     await api.login()
     if(this.stopped||api!==this.api||this.data.pending?.body.clientId!==p.body.clientId)return
     // A lost POST response is ambiguous. After OK, never create a new check just to cancel it.
     if(p.attempted&&this.data.pending.action==='ok'){
       const state=await api.state()
       if(this.stopped||api!==this.api)return
       const match=state.emergencies.find(e=>e.clientId?e.clientId===p!.body.clientId:e.kind===p!.body.kind&&Date.parse(e.locationAt)===Date.parse(p!.body.locationAt)&&
         e.sensor?.peakG===p!.body.sensor?.peakG&&e.sensor?.freeFallMs===p!.body.sensor?.freeFallMs)
       if(!match){this.save({pending:undefined,last:undefined});this.error='';return}
       this.accept(match)
     }else{
       if(!p.attempted)this.update({attempted:true})
       const e=await api.create(this.withCard(p))
       if(this.stopped||api!==this.api)return
       if(!e.id||!e.status)throw Error('No confirmation received.')
       this.accept(e)
     }
    }
    p=this.data.pending
    if(p?.action&&p.id&&this.data.last?.status==='checking'){
      const e=await api.action(p.id,p.action)
      if(this.stopped||api!==this.api)return
      this.accept(e)
    }
    this.error='';this.failures=0;this.online=true
  }catch(error){
    this.error=message(error)
    reached=error instanceof HttpError
    this.online=reached
    if(!this.stopped&&this.data.pending)this.retry=setTimeout(()=>this.flush(),delay(this.failures++))
  }finally{
    this.sending=false;this.revision++;this.emit()
    if(api!==this.api||this.data.pending&&this.data.pending.body.clientId!==clientId)this.flush()
    else if(!this.error||reached)this.refresh()
  }
 }
 // Every 3 s in an active emergency, so a ring or a question card shows quickly.
 async poll(){
  const id=this.data.pending?.id
  if(!id||this.polling||this.sending||this.stopped)return
  this.polling=true
  const api=this.api,revision=this.revision
  try{
   const e=await api.emergency(id)
   if(api===this.api&&!this.stopped&&revision===this.revision&&!this.sending)this.accept(e)
   if(!this.online)this.refresh()
  }catch{/* refresh decides what is offline or missing */}finally{this.polling=false}
  await this.tell()
 }
 answer(question:Question,value:YesNo){
  this.update({given:{...this.data.pending?.given,[question]:{value,at:Date.now()}}})
  return this.tell()
 }
 // The first tap counts. A "no" to "safe to talk" stops all sound at once, before anything is sent.
 reply(id:string,value:'yes'|'no'){
  const p=this.data.pending,card=this.data.last?.prompts?.find(c=>c.id===id)
  if(!p||!card||card.answer||p.replies?.[id])return
  this.update({replies:{...p.replies,[id]:{value,at:Date.now()}},...(card.card==='safe_to_talk'&&value==='no'?{silent:true,muted:true,noisy:undefined}:{})})
  return this.tell()
 }
 describe(value:string){
  this.update({landmark:{value,at:Date.now()}})
  return this.tell()
 }
 warn(value:Danger[]){
  this.update({dangers:{value,at:Date.now()}})
  return this.tell()
 }
 stopRing(until:string,quiet:boolean){
  this.update({ringDone:until,muted:true,...(quiet?{silent:true,noisy:undefined}:{})})
  return this.tell()
 }
 // The siren does not start by itself. Only the crew's ring can be heard again.
 soundOn(){
  this.update({silent:false,noisy:{value:true,at:Date.now()}})
  return this.tell()
 }
 // Call this only when sound really came out.
 async heard(until:string){
  const ring=this.data.last?.ring
  if(this.data.pending?.ringTold===until||ring?.until!==until||ring.heardAt)return
  if(await this.post('ring/heard',{}))this.update({ringTold:until})
 }
 async locate(point:Fix,battery?:number){
  const id=this.data.pending?.id
  if(!id)return
  const body={lat:point.lat,lng:point.lng,at:point.locationAt,accuracyM:point.accuracyM}
  try{await this.api.action(id,'location',{...body,battery})}
  catch(e){
   // The place matters more than the battery.
   if(battery===undefined||!(e instanceof HttpError)||e.status!==400)throw e
   await this.api.action(id,'location',body)
  }
 }
 // The record after the call, 'lost' if this server refuses or does not know it, nothing if it should be tried again.
 private async post(verb:string,body:unknown):Promise<Emergency|'lost'|undefined>{
  const api=this.api,id=this.data.pending?.id
  if(!id)return
  try{
   const e=await api.action(id,verb,body)
   if(api!==this.api||this.stopped||this.data.pending?.id!==id)return
   this.revision++ // an older answer still on its way must not undo this one
   this.accept(e)
   return e
  }catch(error){
   if(error instanceof HttpError&&error.status>=400&&error.status<500&&![401,408,429].includes(error.status)&&this.data.pending?.id===id)return 'lost'
  }
 }
 // Sends what is waiting, oldest first. Nothing here can hold back the alert.
 async tell(){
  if(this.telling||this.stopped||!live(this.data.last)||!this.data.pending?.id)return
  this.telling=true
  const iso=(at:number)=>new Date(at+(this.offset??0)).toISOString()
  const same=(a:Extra<unknown>|undefined,b:Extra<unknown>)=>a?.at===b.at&&a.value===b.value
  try{
   const until=ringing(this.data.last,Date.now(),this.offset)?.until
   if(until&&silent(this.data.pending,this.data.last)&&this.data.pending.ringTold!=='no '+until){
    if(!await this.post('ring/heard',{refused:true}))return
    this.update({ringTold:'no '+until})
   }
   for(;;){
    const r=Object.entries(this.data.pending?.replies??{}).find(([,x])=>!x.state)
    if(!r)break
    const e=await this.post('prompts/'+encodeURIComponent(r[0])+'/reply',{answer:r[1].value})
    if(!e)return
    this.update({replies:{...this.data.pending?.replies,[r[0]]:{...r[1],state:e==='lost'?'lost':'sent'}}})
   }
   for(;;){
    const g=(Object.entries(this.data.pending?.given??{}) as [Question,Extra<YesNo>][]).filter(([,x])=>!x.state).sort((a,b)=>a[1].at-b[1].at)[0]
    if(!g)break
    const e=await this.post('answers',{[g[0]]:g[1].value,at:iso(g[1].at)})
    if(!e)return
    const now=this.data.pending?.given
    if(same(now?.[g[0]],g[1]))this.update({given:{...now,[g[0]]:{...g[1],state:e==='lost'||!e.answers?'lost':'sent'}}})
   }
   const d=this.data.pending?.dangers
   if(d&&!d.state){
    const e=await this.post('dangers',{tags:d.value})
    if(!e)return
    if(same(this.data.pending?.dangers,d))this.update({dangers:{...d,state:e!=='lost'&&(e.dangers||!d.value.length)?'sent':'lost'}})
   }
   const l=this.data.pending?.landmark
   if(l&&!l.state){
    // A typed landmark must never move the pin or overwrite a newer GPS fix.
    const e=await this.post('location',{at:iso(l.at),landmark:l.value})
    if(!e)return
    if(same(this.data.pending?.landmark,l))this.update({landmark:{...l,state:e!=='lost'&&e.landmark===l.value?'sent':'lost'}})
   }
   // Last, so an older "No" that was still waiting cannot make the phone silent again.
   const n=this.data.pending?.noisy
   if(n&&!n.state){
    const e=await this.post('ring/heard',{refused:false})
    if(!e)return
    if(same(this.data.pending?.noisy,n))this.update({noisy:{...n,state:e==='lost'?'lost':'sent'}})
   }
  }finally{this.telling=false}
 }
 speak(lang:Lang){this.save({lang})}
 stop(){this.stopped=true;clearTimeout(this.retry)}
}
