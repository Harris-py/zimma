import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {Emergency,Junction,Oversight,Profile,Referral,Route,SignalRun,Slip,State,BloodRequest} from '../../shared/types.ts'
import {center,places} from '../src/db.ts'
import {roads} from '../src/roads.ts'
import {blank,iso} from '../src/view.ts'
import {start,type Login} from './help.ts'

const ago=(sec:number)=>new Date(Date.now()-sec*1000).toISOString()
async function setup(){
 const api=await start({gateway:{url:undefined}})
 const [c,crew,other,h,j,k,desk,gov]=await Promise.all(['control','amb1','amb2','hosp1','hosp2','hosp3','signals','gov'].map(api.login))
 await api.db.query('update units set on_duty=false')
 for(const u of [crew,other])await api.call('unit',u.token,{onDuty:true,lat:center.lat,lng:center.lng})
 const row=async(who:{token:string},id:string)=>(await api.state(who.token)).emergencies.find(e=>e.id===id)
 const ref=async(who:{token:string},id:string)=>(await api.state(who.token)).referrals!.find(r=>r.id===id)!
 const status=async(path:string,token:string,body?:object,method?:'PUT'|'POST')=>(await api.req(path,token,body,method)).statusCode
 const upload=(path:string,token:string,fields:Record<string,string>)=>api.app.inject({method:'POST',url:'/api/emergencies/'+path+'/media',headers:{authorization:'Bearer '+token,'content-type':'multipart/form-data; boundary=b'},
  payload:Buffer.concat([Buffer.from(Object.entries(fields).map(([n,v])=>`--b\r\nContent-Disposition: form-data; name="${n}"\r\n\r\n${v}\r\n`).join('')+
   '--b\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'),Buffer.from('ffd8ffe00000ffd9','hex'),Buffer.from('\r\n--b--\r\n')])})
 const ask=(targets:Login[],o:object={})=>({needs:['general'],urgency:1,age:'adult',note:'n',treatment:'t',targets:targets.map(t=>t.me.hospitalId),...o})
 return {...api,c,crew,other,h,j,k,desk,gov,row,ref,status,upload,ask}
}
const card=(o:object={}):Profile=>({...blank,share:true,...o})

test('features F1 to F6, cards, dangers, times',async t=>{
 const x=await setup()
 t.after(()=>x.app.close())
 const {call,state,create,row,status,c,crew,other,h,j,k,desk,gov,db}=x
 const person=await x.device(),stranger=await x.device()
 const partner=await x.partner(c.token,'Everything',{scopes:['emergencies','units','hospitals','referrals','signals']})
 await call('connections/'+partner.id,c.token,{hospitalIds:[k.me.hospitalId]},'PATCH')
 const share=(await call<{url:string}>('share',c.token,{hours:1})).url.split('share=')[1]
 // Everybody who should NOT see something, as full JSON.
 async function views(family?:string){
  const out:Record<string,string>={}
  for(const [name,token] of Object.entries({stranger,other:other.token,h:h.token,j:j.token,k:k.token,desk:desk.token,gov:gov.token}))out[name]=JSON.stringify(await state(token))
  out.share=JSON.stringify(await call('share/'+share))
  if(family)out.family=JSON.stringify(await call('family/'+family))
  out.feed=JSON.stringify(await db.query('select data from changes'))+JSON.stringify(await x.v1(partner,'GET','hospitals/'+k.me.hospitalId+'/nearby'))+JSON.stringify(await x.v1(partner,'GET','hospitals/'+k.me.hospitalId+'/requests'))
  return out
 }
 const none=(all:Record<string,string>,what:RegExp)=>{for(const [who,json] of Object.entries(all))assert.doesNotMatch(json.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,''),what,who) /* random ids can hold any number */}

 await t.test('F1 seen: only after a tap, once, and never by a unit that was not asked',async()=>{
  const e=await create(person),path='emergencies/'+e.id
  assert.equal(e.seen,undefined)
  await state(c.token)
  assert.equal((await call(path,person)).seen,undefined)
  const first=(await call(path+'/seen',c.token,{})).seen!.controlAt
  assert.ok(first)
  assert.equal((await call(path+'/seen',c.token,{})).seen!.controlAt,first)
  assert.equal((await call(path,person)).seen!.controlAt,first)
  await db.query('delete from offers where incident_id=$1 and unit_id=$2',[e.id,other.me.unitId])
  assert.equal(await status(path+'/seen',other.token,{}),403)
  assert.equal(await status(path+'/seen',h.token,{}),403)
  assert.equal(await status(path+'/seen',person,{}),403)
  await call(path+'/seen',crew.token,{})
  assert.ok((await call(path,person)).seen!.unitAt)
  none(await views(),/controlAt|unitAt/)
  await call(path+'/close',c.token,{reason:'done'})
 })
 let id='',family=''
 await t.test('F2 answers: merged, stale ones ignored, medical circle only',async()=>{
  await call('me/profile',person,card({name:'P',allergies:['ALLERGYMARK']}),'PUT')
  const e=await create(person),path='emergencies/'+e.id
  id=e.id
  family=(await call<{url:string}>(path+'/family-link',person,{})).url.split('family=')[1]
  assert.equal(e.answers,undefined)
  assert.equal(await status(path+'/answers',person,{at:iso()}),400)
  await call(path+'/answers',person,{awake:'yes',breathing:'no',at:ago(20)})
  const kept=await call(path+'/answers',person,{breathing:'yes',at:ago(60)})
  assert.deepEqual([kept.answers!.awake,kept.answers!.breathing,kept.answers!.by],['yes','no','person'])
  assert.equal(await status(path+'/answers',crew.token,{awake:'no',at:iso()}),403)
  assert.equal(await status(path+'/answers',h.token,{awake:'no',at:iso()}),403)
  assert.equal(await status(path+'/answers',stranger,{awake:'no',at:iso()}),404)
  await call(path+'/respond',crew.token,{yes:true})
  const now=await call(path+'/answers',crew.token,{awake:'no',at:iso()})
  assert.deepEqual([now.answers!.awake,now.answers!.breathing,now.answers!.by],['no','no','crew'])
  assert.equal(now.log.filter(l=>/Awake|Breathing/.test(l.text)).length,3)
  none(await views(family),/"answers"|"awake"|Breathing normally|Awake:/)
 })
 await t.test('F3 ring: after a yes, only the unit or control, claims nothing, stops, and can be refused',async()=>{
  const path='emergencies/'+id
  assert.equal(await status(path+'/ring',other.token,{on:true}),403)
  const sent=(await call(path+'/ring',crew.token,{on:true})).ring!
  assert.ok(Math.abs(Date.parse(sent.until)-Date.now()-60000)<3000)
  assert.equal(sent.heardAt,undefined)
  assert.ok((await call(path,person)).ring)
  await call(path+'/ring/heard',person,{})
  assert.ok((await row(crew,id))!.ring!.heardAt)
  none(await views(family),/"ring"|heardAt|phone to ring/)
  await call(path+'/ring',c.token,{on:false})
  assert.equal((await row(crew,id))!.ring,undefined)
  await call(path+'/ring',crew.token,{on:true})
  const no=(await call(path+'/ring/heard',person,{refused:true})).ring!
  assert.ok(no.refused&&Date.parse(no.until)<=Date.now()+50)
  // It stays silent: the next try is refused at once.
  assert.equal((await call(path+'/ring',crew.token,{on:true})).ring!.refused,true)
  await call(path+'/ring/heard',person,{})
  assert.equal((await call(path+'/ring',crew.token,{on:true})).ring!.refused,true)
  assert.equal((await call(path+'/ring/heard',person,{refused:false})).ring,undefined)
  assert.equal((await call(path+'/ring',crew.token,{on:true})).ring!.refused,undefined)
  const open=await create(stranger)
  assert.equal(await status('emergencies/'+open.id+'/ring',c.token,{on:true}),409)
  await call('emergencies/'+open.id+'/close',c.token,{reason:'x'})
 })
 await t.test('F5 cards: fixed list, first answer counts, "not safe" keeps the phone silent',async()=>{
  const path='emergencies/'+id
  assert.equal(await status(path+'/prompts',c.token,{card:'how_are_you'}),400)
  assert.equal(await status(path+'/prompts',h.token,{card:'safe_to_talk'}),403)
  assert.equal(await status(path+'/prompts',other.token,{card:'safe_to_talk'}),403)
  await db.query('update incidents set silent=false,ring_until=null,ring_refused=false where id=$1',[id])
  await call(path+'/ring',crew.token,{on:true})
  await call(path+'/prompts',c.token,{card:'safe_to_talk'})
  const p=(await call(path+'/prompts',c.token,{card:'safe_to_talk'})).prompts!
  assert.equal(p.length,1)
  assert.equal(p[0].answer,undefined)
  const reply=path+'/prompts/'+p[0].id+'/reply'
  assert.equal(await status(reply,stranger,{answer:'no'}),404)
  assert.equal(await status(reply,person,{answer:'maybe'}),400)
  await call(reply,person,{answer:'no'})
  const after=await call(reply,person,{answer:'yes'})
  assert.equal(after.prompts![0].answer,'no')
  assert.ok(after.ring!.refused)
  assert.equal((await call(path+'/ring',crew.token,{on:true})).ring!.refused,true)
  assert.equal((await row(c,id))!.prompts![0].answer,'no')
  // A later yes to the card is not the same as turning the sound on.
  const again=(await call(path+'/prompts',c.token,{card:'safe_to_talk'})).prompts!.at(-1)!
  await call(path+'/prompts/'+again.id+'/reply',person,{answer:'yes'})
  assert.equal((await call(path+'/ring',crew.token,{on:true})).ring!.refused,true)
  none(await views(family),/safe_to_talk|"prompts"/)
 })
 await t.test('F6 landmark and battery: exact viewers only, limited, optional',async()=>{
  const path='emergencies/'+id+'/location',at=()=>new Date(Date.now()+1).toISOString(),p={lat:31.55123,lng:74.35123}
  assert.equal(await status(path,person,{...p,at:at(),landmark:'x'.repeat(121)}),400)
  assert.equal(await status(path,person,{...p,at:at(),landmark:'<b>x</b>'}),400)
  await call(path,person,{...p,at:at(),battery:9,landmark:'BLUEGATEMARK 2nd floor'})
  for(const who of [c,crew])assert.deepEqual([(await row(who,id))!.battery,(await row(who,id))!.landmark],[9,'BLUEGATEMARK 2nd floor'])
  await call(path,person,{...p,at:at()})
  const words=await call(path,person,{at:ago(600),landmark:'BLUEGATEMARK only words'})
  assert.deepEqual([words.landmark,words.lat,words.battery],['BLUEGATEMARK only words',p.lat,9])
  assert.equal(await status(path,person,{at:at()}),400)
  assert.equal(await status(path,person,{lat:31.5,at:at(),landmark:'x'}),400)
  await call(path,person,{at:at(),landmark:'BLUEGATEMARK 2nd floor'})
  assert.equal((await row(crew,id))!.landmark,'BLUEGATEMARK 2nd floor')
  none(await views(family),/BLUEGATE|"battery"|"landmark"/)
 })
 await t.test('F4 location link: moves the pin, reads nothing, ends, and never texts an emergency number',async()=>{
  const e=await call('control/emergency',c.token,{kind:'ill',lat:31.42,lng:74.22,note:'CALLERNOTE'}),path='emergencies/'+e.id
  assert.equal(await status(path+'/locate-link',crew.token,{}),403)
  const link=await call<{url:string;expiresAt:string;sms:string}>(path+'/locate-link',c.token,{number:'0300 1234567'}),token=link.url.split('locate=')[1]
  assert.equal(link.sms,'not_configured')
  assert.ok(Math.abs(Date.parse(link.expiresAt)-Date.now()-1800000)<5000)
  assert.equal((await call<{sms:string}>(path+'/locate-link',c.token,{number:'1122'})).sms,'failed')
  assert.ok(!JSON.stringify(await db.query('select * from sms_log')).includes(token))
  assert.ok(!JSON.stringify(await db.query('select * from locate_links')).includes(token))
  const page=await call<object>('locate/'+token)
  assert.deepEqual(Object.keys(page).sort(),['code','expiresAt'])
  // A phone with a slow clock still moves the pin.
  assert.deepEqual(await call('locate/'+token,'',{lat:31.43111,lng:74.23111,at:ago(3600),landmark:'Shop'}),{ok:true})
  const now=(await row(c,e.id))!
  assert.deepEqual([now.lat,now.lng,now.landmark],[31.43111,74.23111,'Shop'])
  assert.ok(now.locate!.sentAt&&now.locate!.sharedAt)
  assert.equal((await call(path+'/location',c.token,{lat:31.42,lng:74.22,at:iso()})).lat,31.42)
  assert.equal(await status(path+'/location',crew.token,{lat:1,lng:1,at:iso()}),403)
  none(await views(),/"locate"|sharedAt|CALLERNOTE|Location link/)
  assert.equal(await status('locate/guess',''),404)
  await call(path+'/close',c.token,{reason:'x'})
  assert.equal(await status('locate/'+token,''),410)
  assert.equal(await status('locate/'+token,'',{lat:1,lng:1,at:iso()}),410)
  const second=await call('control/emergency',c.token,{kind:'ill',lat:31.41,lng:74.21}),old=(await call<{url:string}>('emergencies/'+second.id+'/locate-link',c.token,{})).url.split('locate=')[1]
  await db.query("update locate_links set expires=now()-interval '1 second'")
  assert.equal(await status('locate/'+old,''),410)
  await call('emergencies/'+second.id+'/close',c.token,{reason:'x'})
 })
 await t.test('B20 dangers: control, asked and assigned crews, never a hospital that has not said yes, or partners',async()=>{
  const e=await create(person),path='emergencies/'+e.id+'/dangers'
  assert.equal(await status(path,person,{tags:['flood']}),400)
  assert.equal(await status(path,crew.token,{tags:['fire']}),403)
  await call(path,person,{tags:['fire','trapped','fire']})
  assert.deepEqual((await row(c,e.id))!.dangers,['fire','trapped'])
  assert.deepEqual((await row(other,e.id))!.dangers,['fire','trapped'])
  const all=await views();delete all.other
  none(all,/"dangers"|trapped/)
  await call('emergencies/'+e.id+'/assign',c.token,{unitId:other.me.unitId})
  assert.deepEqual((await row(other,e.id))!.dangers,['fire','trapped'])
  assert.equal((await row(crew,e.id))!.dangers,undefined)
  await call(path,c.token,{tags:[]})
  assert.equal((await row(c,e.id))!.dangers,undefined)
  await call('emergencies/'+e.id+'/close',c.token,{reason:'x'})
 })
 await t.test('B22 times come from the server, for the person and control only',async()=>{
  const path='emergencies/'+id
  await call(path+'/seen',c.token,{});await call(path+'/arrived',crew.token,{})
  const asked=await call(path+'/ask-hospitals',crew.token,x.ask([h,j]))
  await call('referrals/'+asked.requestId+'/answer',h.token,{yes:true,confirmedBy:'Dr'})
  await call(path+'/leave',crew.token,{})
  none(await views(family),/"times"|handedOver|hospitalYes/)
  assert.equal((await row(crew,id))!.times,undefined)
  await call('referrals/'+asked.requestId+'/arrived',h.token,{})
  for(const e of [await call(path,person),(await row(c,id))!]){
   assert.equal(e.status,'closed')
   assert.deepEqual(Object.keys(e.times!).sort(),['accepted','arrived','handedOver','hospitalYes','seen'])
  }
 })
 await t.test('B16, B17 cards: somebody else never carries my card, family stays home, "none" is never guessed',async()=>{
  const me=card({name:'ME',blood:'O-',allergies:['MYALLERGY'],medicines:[],noneKnown:['conditions'],hospitalFileNo:'FILE7',watch:['insulin'],support:['deaf','wheelchair'],bloodFrom:'report',
   family:[card({name:'MOTHER',relation:'Mother',blood:'B+',allergies:[],noneKnown:['allergies']}),card({name:'SECONDCHILD',allergies:[]}),card({name:'PRIVATEUNCLE',share:false})]})
  assert.deepEqual(await call('me/profile',person,me,'PUT'),me)
  assert.deepEqual(await call('me/profile',person),me)
  assert.equal((await req7(card({family:Array(7).fill(card())}))),400)
  assert.equal((await req7(card({hospitalFileNo:'x'.repeat(65)}))),400)
  assert.equal((await req7({...card(),noneKnown:['everything']})),400)
  assert.equal((await req7({...card(),support:['everything']})),400)
  const seenBy=async(o:object,who=person)=>{
   const e=await create(who,o)
   await call('emergencies/'+e.id+'/assign',c.token,{unitId:crew.me.unitId})
   const out=[e,(await row(c,e.id))!,(await row(crew,e.id))!]
   const json=JSON.stringify(await Promise.all([state(c.token),state(crew.token),state(h.token),call('emergencies/'+e.id,who)]))
   await call('emergencies/'+e.id+'/close',c.token,{reason:'x'})
   return {out,json}
  }
  const own=await seenBy({kind:'ill'})
  for(const e of own.out){assert.equal(e.profile!.name,'ME');assert.deepEqual(e.profile!.noneKnown,['conditions']);assert.deepEqual(e.profile!.support,['deaf','wheelchair']);assert.equal('family' in e.profile!,false)}
  assert.doesNotMatch(own.json,/MOTHER|SECONDCHILD|PRIVATEUNCLE/)
  await call('me/profile',person,me,'PUT')
  const strange=await seenBy({kind:'other_person'})
  for(const e of strange.out)assert.equal(e.profile,undefined)
  for(const kind of ['other_person','ill']){
   const mum=await seenBy({kind,forFamily:0,forFamilyName:'MOTHER'})
   for(const e of mum.out){assert.equal(e.profile!.name,'MOTHER');assert.deepEqual(e.profile!.noneKnown,['allergies'])}
   const open=(l:Emergency[])=>JSON.stringify(l)
   assert.doesNotMatch(open(mum.out),/MYALLERGY|"ME"|SECONDCHILD|PRIVATEUNCLE/)
  }
  const mumLog=(await seenBy({kind:'ill',forFamily:0,forFamilyName:'MOTHER'})).out[1].log
  const child=await seenBy({kind:'other_person',forFamily:1,forFamilyName:'SECONDCHILD'})
  assert.equal(child.out[1].profile!.noneKnown,undefined)
  assert.equal((await seenBy({kind:'ill',forFamily:2,forFamilyName:'PRIVATEUNCLE'})).out[1].profile,undefined)
  // A wrong number still sends help, with no card at all.
  const second=await x.device()   // each phone may only send 20 a minute
  await call('me/profile',second,me,'PUT')
  const lost=[...[5,99,-1,'x',null].map(forFamily=>({forFamily,forFamilyName:'MOTHER'})),{forFamily:0},{forFamily:0,forFamilyName:''},{forFamily:0,forFamilyName:7},{forFamily:0,forFamilyName:'mother'}]
  for(const o of lost)for(const e of (await seenBy({kind:'ill',...o},second)).out){
   assert.equal(e.profile,undefined,JSON.stringify(o))
   assert.ok(e.log.some(l=>l.text==='Card not matched.'))
  }
  assert.ok(!mumLog.some(l=>l.text==='Card not matched.'))
  // The list was put in another order after the phone chose "0, MOTHER".
  await call('me/profile',second,{...me,family:[me.family![1],me.family![0]]},'PUT')
  const moved=await seenBy({kind:'other_person',forFamily:0,forFamilyName:'MOTHER'},second)
  for(const e of moved.out)assert.equal(e.profile,undefined)
  assert.doesNotMatch(JSON.stringify(moved.out),/SECONDCHILD|ALLERGY/)
  assert.equal((await seenBy({kind:'other_person',forFamily:1,forFamilyName:'MOTHER'},second)).out[2].profile!.name,'MOTHER')
  await call('me/profile',person,me,'PUT')
  // A helper who joins somebody else's report keeps their own card, contacts and family out of it.
  await call('me/profile',stranger,card({name:'HELPERNAME',allergies:['HELPERALLERGY'],contacts:[{name:'C',phone:'03005556677'}]}),'PUT')
  const e=await create(person,{kind:'hurt'}),same=await create(stranger,{kind:'other_person',lat:e.lat,lng:e.lng})
  assert.equal(same.id,e.id)
  assert.equal(same.profile,undefined)
  const s=await state(c.token)
  assert.doesNotMatch(JSON.stringify(s.emergencies.find(y=>y.id===e.id)),/HELPER/)
  assert.ok(!s.sms!.some(m=>m.emergencyId===e.id&&m.text.includes('HELPERNAME')))
  await call('emergencies/'+e.id+'/close',c.token,{reason:'x'})
  // The same rule for a partner whose unit accepted.
  await x.unit(partner,'V1')
  const patient=async(o:object)=>{
   const e=await create(person,o)
   await x.v1(partner,'POST','emergencies/'+e.id+'/respond',{unit_external_id:'V1',yes:true,at:iso()})
   const [d]=await db.query<{data:any}>("select data from changes where data->>'zimma_id'=$1 and type='emergency.updated' order by seq desc limit 1",[e.id])
   await call('emergencies/'+e.id+'/close',c.token,{reason:'x'})
   return d.data.patient
  }
  assert.deepEqual(await patient({kind:'ill'}),{blood:'O-',allergies:['MYALLERGY']})
  assert.equal(await patient({kind:'other_person'}),undefined)
  assert.deepEqual(await patient({kind:'other_person',forFamily:0,forFamilyName:'MOTHER'}),{blood:'B+',allergies:[],allergies_state:'none_known'})
  assert.deepEqual(await patient({kind:'other_person',forFamily:1,forFamilyName:'SECONDCHILD'}),{blood:'unknown',allergies:[],allergies_state:'not_filled'})
  assert.doesNotMatch(JSON.stringify(await db.query('select data from changes')),/MOTHER|SECONDCHILD|UNCLE|FILE7/)
 })
 async function req7(b:object){return status('me/profile',person,b,'PUT')}
})

test('hospital view, photos, signals, blood, oversight',async t=>{
 const calls:[number,object,object][]=[]
 const x=await setup()
 t.after(()=>x.app.close())
 const {call,state,create,row,ref,status,upload,ask,c,crew,other,h,j,k,desk,gov,db}=x
 const person=await x.device()
 const share=(await call<{url:string}>('share',c.token,{hours:1})).url.split('share=')[1]
 const own=async(who:Login)=>(await state(who.token)).own!
 const outside=async(owner?:Login)=>Object.fromEntries(await Promise.all([...Object.entries({person,c:c.token,crew:crew.token,other:other.token,h:h.token,j:j.token,k:k.token,desk:desk.token,gov:gov.token})
  .filter(([,token])=>token!==owner?.token).map(async([n,token])=>[n,JSON.stringify(await state(token))]),(async()=>['share',JSON.stringify(await call('share/'+share))])(),
  (async()=>['feed',JSON.stringify(await db.query('select data from changes'))])()])) as Record<string,string>
 const none=(all:Record<string,string>,what:RegExp)=>{for(const [who,json] of Object.entries(all))assert.doesNotMatch(json.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,''),what,who) /* random ids can hold any number */}
 const seen=async(who:Login,of:Login)=>(await state(who.token)).hospitals.find(f=>f.id===of.me.hospitalId)!
 const p=await x.partner(c.token,'Hospital software',{scopes:['referrals','signals','hospitals']})
 const v1=(m:'GET'|'POST'|'PUT',path:string,b?:object)=>x.v1(p,m,'hospitals/'+k.me.hospitalId+'/'+path,b)

 await t.test('1 rules: others see only the word, never the rule, number or reason',async()=>{
  await call('hospital/info',h.token,{services:['burns','trauma','general','cardiac']},'PUT')
  await call('hospital/rules',h.token,{need:'burns',take:'not_now',keep:7654,reason:'RULEREASON'},'PUT')
  const r=(await own(h)).rules!.find(r=>r.need==='burns')!
  assert.deepEqual([r.take,r.keep,r.reason,r.by,r.old],['not_now',7654,'RULEREASON',h.me.label,false])
  assert.equal(await status('hospital/rules',h.token,{need:'children',take:'yes'},'PUT'),409)
  const all=await outside(h)
  none(all,/RULEREASON|7654|not_now/)
  delete all.j;delete all.k   // they have these keys for themselves
  none(all,/"(rules|keep|kit|flow|onCall|take|nearby|bloodRequests|disaster|reserveLimit)":(?!\d)/)
  // hosp1 is a safety net: it is never hidden. hosp3 is not.
  assert.equal((await seen(crew,h)).byNeed!.burns,'call_first')
  await call('hospital/info',k.token,{services:['burns','trauma','general']},'PUT')
  assert.equal((await seen(crew,k)).byNeed!.burns,'can_be_asked')
  await db.query('update facilities set safety_net=false where id=$1',[k.me.hospitalId])
  await call('hospital/rules',k.token,{need:'burns',take:'not_now'},'PUT')
  const hidden=await seen(crew,k)
  assert.ok(!hidden.services.includes('burns')&&!('burns' in hidden.byNeed!))
  await call('hospital/rules',k.token,{need:'burns',take:'call_first'},'PUT')
  assert.equal((await seen(crew,k)).byNeed!.burns,'call_first')
  // Two hours without a touch: old for them, Call first for others. An end time still ahead keeps the rule.
  await call('hospital/rules',k.token,{need:'trauma',take:'yes'},'PUT')
  assert.equal((await seen(crew,k)).byNeed!.trauma,'can_be_asked')
  await db.query("update rules set updated_at=now()-interval '3 hours' where facility_id=$1",[k.me.hospitalId])
  assert.equal((await seen(crew,k)).byNeed!.trauma,'call_first')
  assert.ok((await own(k)).rules!.every(r=>r.old))
  await call('hospital/rules',k.token,{need:'trauma',take:'not_now',until:new Date(Date.now()+3600000).toISOString()},'PUT')
  await db.query("update rules set updated_at=now()-interval '3 hours' where facility_id=$1",[k.me.hospitalId])
  assert.ok(!('trauma' in (await seen(crew,k)).byNeed!))
  await db.query("update rules set until=now()-interval '1 second' where facility_id=$1 and need='trauma'",[k.me.hospitalId])
  assert.equal((await seen(crew,k)).byNeed!.trauma,'call_first')
  // The number kept back works like the reserve.
  await call('hospital/rules',k.token,{need:'trauma',take:'yes',keep:24},'PUT')
  assert.equal((await seen(crew,k)).byNeed!.trauma,'call_first')
  for(const need of ['trauma','general','burns'])await call('hospital/rules',k.token,{need,take:'yes',keep:0},'PUT')
 })
 await t.test('2 kit, broken beds, and flow that counts Zimma patients by itself',async()=>{
  await call('hospital/kit',h.token,{item:'mri',state:'down'},'PUT')
  assert.equal((await own(h)).kit!.find(i=>i.item==='mri')!.state,'down')
  assert.equal(await status('hospital/kit',h.token,{item:'laser',state:'down'},'PUT'),400)
  const beds=await call<NonNullable<State['own']>>('hospital/beds',h.token,{bed:'ventilator',total:9,occupied:3,reserve:1,down:2},'PUT')
  assert.deepEqual([beds.beds.find(b=>b.bed==='ventilator')!.usable,beds.beds.find(b=>b.bed==='ventilator')!.down],[4,2])
  assert.equal(await status('hospital/beds',h.token,{bed:'ventilator',total:9,occupied:8,reserve:1,down:2},'PUT'),409)
  await call('hospital/flow',h.token,{inEr:31337,waiting:4,waitingIcu:3,arrivedToday:10,sentToday:2,longestWaitMin:null},'PUT')
  const f=(await own(h)).flow!
  assert.deepEqual([f.inEr,f.waiting,f.waitingIcu,f.arrivedToday,f.sentToday,f.longestWaitMin],[31337,4,3,10,2,undefined])
  const all=await outside(h)
  none(all,/31337/)
  delete all.j;delete all.k
  none(all,/"(inEr|waitingIcu|longestWaitMin|down)":/)
 })
 await t.test('3 on call: stays inside, hand-over keeps the last one',async()=>{
  const day={shift:'morning',dms:'ONCALLONE',cmo:['ONCALLTWO'],unitMedical:'M1',unitSurgical:'S1'}
  await call('hospital/on-call',h.token,day,'PUT')
  await call('hospital/on-call',h.token,{...day,dms:'ONCALLFIXED'},'PUT')
  const o=(await call<NonNullable<State['own']>>('hospital/on-call',h.token,{...day,shift:'evening',dms:'ONCALLNEXT'},'PUT')).onCall!
  assert.deepEqual([o.dms,o.previous!.dms,o.previous!.shift],['ONCALLNEXT','ONCALLFIXED','morning'])
  assert.ok(o.since&&o.previous!.since)
  none(await outside(h),/ONCALL/)
 })
 await t.test('4 nearby and ready: rounded, no private fields, an offer that ends',async()=>{
  await call('me/profile',person,card({name:'PATIENTNAME',allergies:['ALLERGYMARK']}),'PUT')
  const e=await create(person,{lat:31.55432,lng:74.33123,note:'PATIENTNOTE'}),far=await create(person,{lat:31.9,lng:74.9})
  const list=(await state(h.token)).nearby!,n=list.find(y=>y.id===e.id)!
  assert.deepEqual([n.lat,n.lng,n.ready],[31.55,74.33,false])
  assert.ok(!list.some(y=>y.id===far.id))
  assert.doesNotMatch(JSON.stringify(list),/PATIENT|ALLERGY|"(answers|profile|media|note|landmark)"/)
  assert.equal(await status('emergencies/'+far.id+'/ready',h.token,{ready:true}),409)
  await call('emergencies/'+e.id+'/ready',h.token,{ready:true})
  assert.equal((await state(h.token)).nearby!.find(y=>y.id===e.id)!.ready,true)
  assert.equal((await row(crew,e.id))!.ready,undefined)   // asked, not yet accepted
  await call('emergencies/'+e.id+'/respond',crew.token,{yes:true})
  assert.deepEqual((await row(crew,e.id))!.ready!.map(r=>r.hospitalId),[h.me.hospitalId])
  assert.ok((await row(c,e.id))!.ready)
  const all=await outside(h);delete all.c;delete all.crew
  none(all,/"ready":(true|\[)|readyUntil/)
  // Reaching the reserve ends it, and so do 15 minutes. "not now" for the need stops it at the start.
  const er=(await own(h)).beds.find(b=>b.bed==='er')!
  await call('hospital/beds',h.token,{bed:'er',total:er.total,occupied:er.total-er.reserve,reserve:er.reserve},'PUT')
  assert.equal((await row(crew,e.id))!.ready,undefined)
  assert.equal(await status('emergencies/'+e.id+'/ready',h.token,{ready:true}),409)
  await call('hospital/beds',h.token,{bed:'er',total:er.total,occupied:er.occupied,reserve:er.reserve},'PUT')
  assert.ok((await row(crew,e.id))!.ready)
  await db.query("update ready_offers set at=now()-interval '16 minutes'")
  assert.equal((await row(crew,e.id))!.ready,undefined)
  for(const y of [e,far])await call('emergencies/'+y.id+'/close',c.token,{reason:'x'})
 })
 await t.test('5 injury photos: only ticked ones, only while the answer is waiting or yes, every look logged',async()=>{
  const e=await create(person),id=e.id,path='emergencies/'+id
  assert.equal((await upload(id,crew.token,{kind:'injury'})).statusCode,403)
  await call(path+'/respond',crew.token,{yes:true});await call(path+'/arrived',crew.token,{})
  assert.equal((await upload(id,person,{kind:'injury'})).statusCode,400)
  assert.equal((await upload(id,crew.token,{kind:'photo'})).statusCode,400)
  assert.equal((await upload(id,other.token,{kind:'injury'})).statusCode,403)
  const add=async()=>{const r=await upload(id,crew.token,{kind:'injury',body_part:'left arm'});assert.equal(r.statusCode,200,r.body);return r.json() as {id:string;url:string}}
  const [a,b]=[await add(),await add()]
  await add();await add()
  assert.equal((await upload(id,crew.token,{kind:'injury'})).statusCode,409)
  const file=async(who:{token:string},m=a)=>(await x.app.inject({url:m.url+'?token='+who.token})).statusCode
  assert.equal((await row(crew,id))!.injuries!.length,4)
  const link=await call(path+'/family-link',person,{}) as unknown as {url:string}
  assert.equal((await req(path+'/ask-hospitals',crew.token,ask([h],{mediaIds:['00000000-0000-4000-8000-000000000000']}))),400)
  const r=(await call(path+'/ask-hospitals',crew.token,ask([h,j],{mediaIds:[a.id]}))).requestId!
  assert.deepEqual((await ref(h,r)).injuries!.map(m=>m.id),[a.id])
  assert.equal((await ref(h,r)).injuries![0].bodyPart,'left arm')
  assert.deepEqual([await file(h),await file(j),await file(h,b),await file(k),await file(other),await file({token:person}),await file(crew),await file(c)],[200,200,404,404,404,404,200,200])
  await file(h)
  assert.equal((await db.query('select 1 from media_views v join accounts q on q.id=v.account_id where v.media_id=$1 and q.id=$2',[a.id,h.me.id])).length,2)
  assert.equal((await row(c,id))!.log.filter(l=>l.text.startsWith('Injury photo opened by '+h.me.label)).length,1)
  assert.ok(!JSON.stringify(await state(j.token)).includes('Injury photo opened'))
  // Advice: goes to the crew only, closes the photos, and the crew may then ask others.
  assert.deepEqual(await call('referrals/'+r+'/answer',j.token,{advise:{needs:['burns'],text:'ADVICETEXT'}}),{result:'advised'})
  assert.deepEqual([await file(j),await file(h)],[404,200])
  assert.equal((await ref(j,r)).injuries,undefined)
  assert.deepEqual((await ref(crew,r)).targets!.find(y=>y.hospitalId===j.me.hospitalId)!.advice,{needs:['burns'],text:'ADVICETEXT'})
  const leaks=await outside();delete leaks.crew
  none(leaks,/ADVICETEXT/)
  await call('referrals/'+r+'/answer',h.token,{yes:false,reason:'Full'})
  assert.equal(await file(h),404)
  assert.equal((await ref(crew,r)).status,'escalated')
  assert.equal(await req(path+'/ask-hospitals',crew.token,ask([h])),409)
  assert.equal((await call(path+'/ask-hospitals',crew.token,ask([k,j],{needs:['burns'],mediaIds:[b.id]}))).requestId,r)
  assert.deepEqual([await file(k),await file(k,b),await file(h)],[200,200,404])
  // Somebody else's yes closes it for the ones still waiting.
  await call('referrals/'+r+'/answer',k.token,{yes:true,confirmedBy:'Dr K'})
  assert.deepEqual([await file(j),await file(k)],[404,200])
  assert.deepEqual((await row(k,id))!.injuries!.map(m=>m.id).sort(),[a.id,b.id].sort())
  const left=await outside();for(const n of ['c','crew','k'])delete left[n]
  none(left,new RegExp(a.id+'|'+b.id+'|left arm'))
  assert.ok(!JSON.stringify(await call('family/'+link.url.split('family=')[1])).includes(a.id))
  // 6 bring to, police, slip
  assert.equal(await req('referrals/'+r+'/bring-to',h.token,{spot:'resus'}),409)
  await call('referrals/'+r+'/bring-to',k.token,{spot:'resus',gate:'GATEMARK'})
  for(const who of [crew,c])assert.deepEqual((await row(who,id))!.bringTo,{spot:'resus',gate:'GATEMARK'})
  assert.equal((await call<Referral>('referrals/'+r+'/police',k.token,{yes:true})).policeCase,true)
  const slip=await call<Slip>('referrals/'+r+'/slip',k.token)
  assert.deepEqual([slip.code,slip.allergies,slip.allergiesNoneKnown,slip.text],[e.code,['ALLERGYMARK'],false,'Blood group is what the person told us. Cross-match.'])
  assert.equal(await req('referrals/'+r+'/slip',h.token),404)
  none(await outside(k),/policeCase|police_case/)
  const gate=await outside();for(const n of ['c','crew','k'])delete gate[n]
  none(gate,/GATEMARK/)
  const before=(await own(k)).flow!
  await call(path+'/leave',crew.token,{})
  await call('referrals/'+r+'/arrived',k.token,{})
  const after=(await own(k)).flow!
  assert.deepEqual([after.inEr,after.arrivedToday],[before.inEr+1,before.arrivedToday+1])
  assert.equal(await file(crew),404)
  assert.equal(await file(k),200)
  await db.query("update requests set arrived_at=now()-interval '2 days' where id=$1",[r])
  assert.equal(await file(k),404)
 })
 async function req(path:string,token:string,body?:object){return status(path,token,body)}

 await t.test('7 disaster mode: only the headline is public, only the same person or control ends it',async()=>{
  assert.equal(await status('hospital/casualties',h.token,{severity:'red',area:'resus'}),409)
  assert.equal(await status('hospital/disaster',h.token,{on:true,confirmedBy:'DMSNAME'}),400)
  await call('hospital/disaster',h.token,{on:true,confirmedBy:'DMSNAME One',reason:'DISASTERREASON'})
  await call('hospital/casualties',h.token,{severity:'red',area:'resus',police:true})
  const d=(await own(h)).disaster!
  assert.deepEqual([d.confirmedBy,d.casualties.length,d.casualties[0].severity,d.casualties[0].handedOver],['DMSNAME One',1,'red',false])
  await call('hospital/casualties/'+d.casualties[0].id,h.token,{handedOver:true},'PUT')
  assert.equal(await status('hospital/casualties/'+d.casualties[0].id,j.token,{handedOver:false},'PUT'),404)
  for(const who of [c,crew,j]){const s=await seen(who,h);assert.deepEqual([s.majorIncident,s.status,s.byNeed!.general],[true,'call_first','call_first'])}
  const all=await outside(h)
  none(all,/DMSNAME|DISASTERREASON|casualties|severity/)
  assert.doesNotMatch(all.person+all.share+all.gov+all.desk,/majorIncident/)
  assert.equal(await status('hospital/disaster',h.token,{on:false,confirmedBy:'Somebody'}),403)
  assert.equal(await status('hospital/disaster',crew.token,{on:false,confirmedBy:'x'}),403)
  await call('hospital/disaster',h.token,{on:false,confirmedBy:' dmsname  one '})
  assert.equal((await own(h)).disaster,undefined)
  assert.equal((await seen(crew,h)).majorIncident,undefined)
  await call('hospital/disaster',h.token,{on:true,confirmedBy:'A',reason:'r'})
  await call('hospital/disaster',c.token,{on:false,confirmedBy:'Control',hospitalId:h.me.hospitalId})
  assert.equal((await seen(crew,h)).majorIncident,undefined)
 })
 await t.test('8 signal desk: sees unit, line and times only; clears by hand; goes back by itself',async()=>{
  const s=(await fetchJson('signals')) as {junctions:{id:string;lat:number;lng:number}[]}
  const [near]=s.junctions.map(y=>({...y,d:Math.hypot(y.lat-31.51,y.lng-74.34)})).sort((a,b)=>a.d-b.d)
  await call('unit',crew.token,{lat:near.lat-.01,lng:near.lng})
  const e=await create(person,{lat:near.lat+.01,lng:near.lng,kind:'hurt',note:'PATIENTNOTE'})
  await call('emergencies/'+e.id+'/assign',c.token,{unitId:crew.me.unitId})
  await x.tick()
  const run=async()=>(await state(desk.token)).signalRuns!.find(r=>r.emergencyId===e.id) as SignalRun
  const r=await run(),me=r.junctions.find(y=>y.id===near.id)!
  assert.equal(me.state,'asked')
  assert.ok(me.etaSec>0)
  assert.equal(r.route.source,'straight')
  const json=JSON.stringify(await state(desk.token))
  assert.doesNotMatch(json,/PATIENT|ALLERGY|"(kind|code|profile|media|note|needs|answers|people)":/)
  assert.deepEqual(Object.keys(r).sort(),['emergencyId','junctions','leg','route','unit'])
  assert.deepEqual([(await state(desk.token)).emergencies,(await state(desk.token)).hospitals,(await state(desk.token)).units],[[],[],[]])
  const route=await call<Route>('emergencies/'+e.id+'/route',crew.token)
  assert.deepEqual([route.source,route.traffic,route.line.length],['straight',false,2])
  assert.equal(await status('emergencies/'+e.id+'/route',other.token),403)
  assert.equal(await status('emergencies/'+e.id+'/route',h.token),403)
  assert.equal(await status('signals/'+near.id,c.token,{emergencyId:e.id,state:'clearing'}),403)
  assert.equal((await call<Junction>('signals/'+near.id,desk.token,{emergencyId:e.id,state:'clearing'})).state,'clearing')
  await call('signals/'+near.id,desk.token,{emergencyId:e.id,state:'clearing'})
  for(const who of [crew,c])assert.ok((await row(who,e.id))!.nextSignal)
  const all=await outside(crew);delete all.c
  none(all,/nextSignal/)
  await db.query("update signal_runs set at=now()-interval '4 minutes' where junction_id=$1",[near.id])
  await x.tick()
  assert.equal((await run()).junctions.find(y=>y.id===near.id)!.state,'normal')
  await call('signals/'+near.id,desk.token,{emergencyId:e.id,state:'clearing'})
  await call('unit',crew.token,{lat:near.lat+.005,lng:near.lng})
  await x.tick()
  assert.equal((await run()).junctions.find(y=>y.id===near.id)!.state,'passed')
  assert.equal(await status('signals/'+near.id,desk.token,{emergencyId:e.id,state:'clearing'}),409)
  await call('emergencies/'+e.id+'/close',c.token,{reason:'x'})
  await x.tick()
  assert.equal((await db.query('select 1 from signal_runs')).length,0)
  const mine=(await x.feed(p)).filter(y=>y.type.startsWith('signal.')&&y.data.signal.id===near.id)
  assert.deepEqual(mine.map(y=>y.type),['signal.wanted','signal.cleared','signal.done','signal.cleared','signal.done'])
  assert.deepEqual(Object.keys(mine[0].data).sort(),['signal','unit'])
  assert.ok(!JSON.stringify(mine).includes(e.id))
 })
 async function fetchJson(name:string){const {readFileSync}=await import('node:fs');return JSON.parse(readFileSync(new URL('../../data/'+name+'.json',import.meta.url),'utf8'))}
 await t.test('9 routes: kept, cut as the unit moves, once a second, and a straight line when it fails',async()=>{
  let fail=false
  const r=roads(async(a,b)=>{calls.push([Date.now(),a,b]);if(fail)throw new Error('down');return {line:[[a.lng,a.lat],[a.lng,b.lat],[b.lng,b.lat]],km:4,min:10}})
  const a={lat:31.5,lng:74.3},b={lat:31.52,lng:74.32}
  const first=await r.find('one',a,b)
  assert.deepEqual([first.source,first.km,first.min,first.line.length],['osrm',4,10,3])
  const half=await r.find('one',{lat:31.51,lng:74.3},b)
  assert.ok(half.km<4&&half.km>2&&half.source==='osrm')
  assert.equal(calls.length,1)
  assert.deepEqual(Object.keys(calls[0][1]).sort(),['lat','lng'])
  await Promise.all([r.find('two',a,b),r.find('two',a,b),r.find('three',a,b)])
  assert.equal(calls.length,3)
  assert.ok(calls[1][0]-calls[0][0]>=990&&calls[2][0]-calls[1][0]>=990)
  // Too many at once: the rest get a straight line at once.
  const many=await Promise.all([4,5,6,7,8,9].map(n=>r.find('n'+n,a,b)))
  assert.ok(many.some(y=>y.source==='straight')&&many.some(y=>y.source==='osrm'))
  fail=true
  await new Promise(y=>setTimeout(y,1000))
  assert.equal((await r.find('bad',a,b)).source,'straight')
  const n=calls.length
  await r.find('bad',a,b)
  assert.equal(calls.length,n)
  const on=r.ahead('one',a,b,1000)!
  assert.ok(on.lng===74.3&&on.lat>31.508&&on.lat<31.51)
 })
 await t.test('10 blood: first yes covering the need wins, partial stays open, stock moves on sent and received',async()=>{
  const bag=async(who:Login)=>(await own(who)).blood.find(b=>b.group==='B+')!.bags
  for(const [who,bags] of [[h,5],[j,9977],[k,3]] as const)await call('hospital/blood',who.token,{group:'B+',bags},'PUT')
  const bank=places.bloodBanks[0].id,body={group:'B+',component:'red_cells',bags:6,neededBy:new Date(Date.now()+3600000).toISOString(),urgency:1,targets:[j.me.hospitalId,k.me.hospitalId,bank]}
  assert.equal(await status('blood-requests',crew.token,body),403)
  assert.equal(await status('blood-requests',h.token,{...body,targets:[h.me.hospitalId]}),400)
  assert.equal(await status('blood-requests',h.token,{...body,targets:['nowhere']}),400)
  const q=await call<BloodRequest>('blood-requests',h.token,body),path='blood-requests/'+q.id
  assert.deepEqual([q.state,q.left,q.targets!.find(y=>y.id===bank)!.reply],['open',6,'phone'])
  assert.deepEqual(await call(path+'/answer',k.token,{yes:true,bags:2}),{result:'accepted'})
  assert.deepEqual([(await blood(h,q.id)).state,(await blood(j,q.id)).left],['open',4])
  const race=await Promise.all([call(path+'/answer',j.token,{yes:true}),call(path+'/answer',j.token,{yes:true})])
  assert.deepEqual(race,[{result:'accepted'},{result:'accepted'}])
  assert.equal((await blood(h,q.id)).state,'promised')
  assert.equal((await blood(j,q.id)).targets,undefined)
  assert.equal((await blood(j,q.id)).mine!.bags,4)
  await call(path+'/sent',k.token,{});await call(path+'/sent',j.token,{})
  assert.equal(await status(path+'/sent',j.token,{}),409)
  assert.equal(await status(path+'/cancel',h.token,{}),409)
  assert.deepEqual([await bag(k),await bag(j),(await blood(h,q.id)).state],[1,9973,'sent'])
  assert.equal(await status(path+'/received',j.token,{}),409)
  assert.equal((await call<BloodRequest>(path+'/received',h.token,{})).state,'received')
  assert.equal(await status(path+'/received',h.token,{}),409)
  assert.equal(await bag(h),11)
  // Refusals with reasons only to the one who asked. Words, never counts.
  const second=await call<BloodRequest>('blood-requests',h.token,{...body,targets:[j.me.hospitalId,k.me.hospitalId]})
  await call('blood-requests/'+second.id+'/answer',k.token,{yes:false,reason:'BLOODREFUSAL'})
  assert.ok(JSON.stringify(await state(h.token)).includes('BLOODREFUSAL'))
  const all=await outside(h);none(all,/BLOODREFUSAL/)
  delete all.j;none(all,/(?<![\w-])9973(?![\w-])/)   // the number itself, not four digits inside an id
  assert.deepEqual([(await seen(h,j)).blood!['B+'],(await seen(j,k)).blood!['B+']],['can_be_asked','call_first'])
  for(const who of [c,crew])assert.equal((await seen(who,j)).blood,undefined)
  for(const n of ['person','c','crew','desk','gov','share','feed'])assert.ok(!all[n].includes('bloodRequests')&&!all[n].includes(second.code),n)
  await call('blood-requests/'+second.id+'/cancel',h.token,{})
  assert.deepEqual(await call('blood-requests/'+second.id+'/answer',j.token,{yes:true}),{result:'closed'})
 })
 async function blood(who:Login,id:string){return (await state(who.token)).bloodRequests!.find(b=>b.id===id)!}
 await t.test('11 oversight: totals only, small groups hidden, one number it can set',async()=>{
  const see=async()=>(await state(gov.token)).oversight as Oversight
  await db.query("update requests set created_at=now()-interval '30 days'")
  assert.deepEqual([(await see()).week.requests,(await see()).week.byHospital],[null,[]])
  const refer=()=>call<Referral>('referrals',h.token,{...ask([j]),reason:'r',gate:'stable'})
  for(let n=0;n<4;n++){const r=await refer();await call('referrals/'+r.id+'/answer',j.token,{yes:false,reason:n?'No bed':'RAREREASON'})}
  assert.equal((await see()).day.requests,null)
  for(let n=0;n<3;n++){const r=await refer();await call('referrals/'+r.id+'/answer',j.token,{yes:false,reason:' no BED'})}
  const o=(await see()).day
  assert.deepEqual([o.requests,o.unanswered,o.byHospital.length],[7,7,1])
  assert.deepEqual([o.byHospital[0].asked,o.byHospital[0].no,o.byHospital[0].reasons],[7,7,[{reason:'no bed',count:6}]])
  assert.deepEqual(o.byService.map(s=>[s.need,s.requests]),[['general',7]])
  assert.ok(o.nearestFirstPct===null||o.nearestFirstPct>=0&&o.nearestFirstPct<=100)
  const s=await state(gov.token)
  assert.deepEqual([s.emergencies,s.units,s.hospitals],[[],[],[]])
  assert.doesNotMatch(JSON.stringify(s),/RAREREASON|PATIENT|ALLERGY|"(reserve|occupied|beds|rules|keep|own|referrals)":/)
  assert.equal(await status('oversight/reserve-limit',c.token,{percent:10},'PUT'),403)
  await call('oversight/reserve-limit',gov.token,{percent:10},'PUT')
  const done=await call<NonNullable<State['own']>>('hospital/beds',j.token,{bed:'er',total:30,occupied:20,reserve:15},'PUT')
  assert.deepEqual([done.beds.find(b=>b.bed==='er')!.reserve,done.reserveLimit],[3,10])
  assert.equal((await seen(crew,j)).status,'can_be_asked')
  await call('oversight/reserve-limit',gov.token,{percent:100},'PUT')
 })
 await t.test('12 a hospital\'s own software: near me, requests, answers, service state, only when tied',async()=>{
  assert.equal((await v1('GET','nearby')).http,403)
  await call('connections/'+p.id,c.token,{hospitalIds:[k.me.hospitalId]},'PATCH')
  await call('unit',crew.token,{lat:center.lat,lng:center.lng})
  const e=await create(person,{lat:31.54321,lng:74.35321,note:'PATIENTNOTE'}),path='emergencies/'+e.id
  const near=await v1('GET','nearby'),n=near.items.find((y:any)=>y.zimma_id===e.id)
  assert.deepEqual([n.lat,n.lng,n.ready],[31.54,74.35,false])
  assert.doesNotMatch(JSON.stringify(near),/PATIENT|ALLERGY/)
  assert.equal((await v1('POST','ready/'+e.id,{ready:true,at:iso()})).result,'ok')
  await call(path+'/assign',c.token,{unitId:crew.me.unitId});await call(path+'/arrived',crew.token,{})
  assert.equal((await row(crew,e.id))!.ready![0].hospitalId,k.me.hospitalId)
  const last=(await x.feed(p)).at(-1)?.seq??0
  const r=(await call(path+'/ask-hospitals',crew.token,ask([k,j],{note:'CLINICALNOTE'}))).requestId!
  const asked=(await v1('GET','requests')).items.find((y:any)=>y.request_id===r)
  assert.deepEqual([asked.status,asked.note],['waiting','CLINICALNOTE'])
  const news=await x.feed(p,last)
  assert.deepEqual(news.filter(y=>y.type.startsWith('request.')).map(y=>[y.type,y.data.request_id,y.data.status]),[['request.opened',r,'waiting']])
  assert.ok(!JSON.stringify(news).includes('CLINICALNOTE'))
  assert.equal((await v1('POST','requests/'+r+'/answer',{at:iso()})).http,400)
  assert.equal((await v1('POST','requests/'+r+'/answer',{yes:true,at:iso()})).http,409)
  assert.equal((await v1('POST','requests/'+r+'/answer',{yes:true,confirmed_by:'Dr K',at:iso()})).result,'accepted')
  assert.equal((await v1('POST','requests/'+r+'/answer',{yes:true,confirmed_by:'Dr K',at:iso()})).result,'accepted')
  assert.equal((await row(crew,e.id))!.hospital!.id,k.me.hospitalId)
  assert.equal((await x.feed(p,last)).filter(y=>y.type.startsWith('request.')).length,1)   // its own yes does not come back
  await call(path+'/leave',crew.token,{})
  assert.equal((await x.feed(p,last)).at(-1)!.data.status,'on_the_way')
  await call('referrals/'+r+'/arrived',k.token,{})
  // Another hospital's yes: closed for us, and the note is gone.
  const two=await call<Referral>('referrals',h.token,{...ask([k,j]),note:'CLINICALNOTE',reason:'r',gate:'stable'})
  await call('referrals/'+two.id+'/answer',j.token,{yes:true,confirmedBy:'Dr J'})
  const shut=(await v1('GET','requests')).items.find((y:any)=>y.request_id===two.id)
  assert.deepEqual([shut.status,shut.note],['closed',undefined])
  assert.equal((await v1('PUT','services/general',{take:'not_now',at:iso()})).result,'ok')
  assert.ok(!('general' in (await seen(crew,k)).byNeed!))
  assert.equal((await v1('PUT','services/general',{take:'yes',at:ago(60)})).result,'stale')
  assert.equal((await v1('PUT','services/flying',{take:'yes',at:iso()})).http,404)
  assert.equal((await v1('PUT','beds',{bed:'icu',total:4321,occupied:4000,reserve:1234,at:iso()})).result,'ok')
  assert.equal((await own(k)).beds.find(b=>b.bed==='icu')!.total,4321)
  // Random record ids can hold "4321" by chance. They are not a leak.
  const log=JSON.stringify(await call('connections/'+p.id+'/messages',c.token)).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g,'')
  assert.doesNotMatch(log,/4321|1234|CLINICALNOTE|not_now/)
  assert.equal((await x.v1(p,'GET','hospitals/'+h.me.hospitalId+'/requests')).http,403)
  const q=await x.partner(c.token,'No referrals',{scopes:['emergencies']})
  await call('connections/'+q.id,c.token,{hospitalIds:[j.me.hospitalId]},'PATCH')
  assert.equal((await x.v1(q,'GET','hospitals/'+j.me.hospitalId+'/requests')).http,403)
 })
 await t.test('13 a new connection first gets what is already open, in order',async()=>{
  const all=[await create(person),await create(person,{lat:31.7}),await create(person,{lat:31.75})]
  await call('emergencies/'+all[1].id+'/assign',c.token,{unitId:other.me.unitId})
  const check=await create(person,{kind:'fall',lat:31.8})
  const q=await x.partner(c.token,'Late',{scopes:['emergencies']}),got=await x.feed(q)
  assert.deepEqual(got.filter(y=>all.some(e=>e.id===y.data.zimma_id)).map(y=>[y.type,y.data.zimma_id,y.data.exact]),all.map(e=>['emergency.opened',e.id,false]))
  assert.equal(got.find(y=>y.data.zimma_id===all[1].id)!.data.status,'assigned')
  assert.ok(!JSON.stringify(got).includes(check.id))
  const narrow=await x.partner(c.token,'Grows',{scopes:['units']})
  assert.equal((await x.feed(narrow)).length,0)
  await call('connections/'+narrow.id,c.token,{scopes:['units','emergencies']},'PATCH')
  await call('connections/'+narrow.id,c.token,{scopes:['units','emergencies']},'PATCH')
  assert.equal((await x.feed(narrow)).length,got.length)
 })
 await t.test('14 the simulator moves the new parts, and only its own',async()=>{
  await db.query("update accounts set human_seen=now()-interval '1 hour' where role in ('hospital','signals')")
  const real=async()=>JSON.stringify(await db.query(`select r.* from rules r join facilities f on f.id=r.facility_id where not simulated order by 1,2`))+
   JSON.stringify(await db.query('select k.* from kit k join facilities f on f.id=k.facility_id where not simulated order by 1,2'))+JSON.stringify(await db.query('select w.* from flow w join facilities f on f.id=w.facility_id where not simulated order by 1'))+
   JSON.stringify(await db.query('select b.* from blood_stock b join facilities f on f.id=b.facility_id where not simulated order by 1,2'))+
   JSON.stringify(await db.query('select id,answers,battery,landmark,seen_control,ring_until from incidents where not sim order by 1'))
  const before=await real(),stock=async()=>(await db.query<{n:number}>('select sum(bags)::int n from blood_stock'))[0].n
  await call('sim',c.token,{speed:20,auto:true,running:true,perMinute:0})
  await call('sim/burst',c.token,{count:12})
  for(let n=0;n<150;n++){await x.tick();assert.equal((await db.query('select 1 from beds where usable<0')).length,0)}
  assert.equal(await real(),before)
  assert.ok((await db.query('select 1 from blood_requests where sim')).length>0)
  assert.ok((await db.query("select 1 from rules where by='Duty desk (demo)'")).length>0)
  assert.ok((await db.query("select 1 from incidents where sim and answers is not null")).length>0)
  assert.equal((await db.query("select 1 from incidents where sim and seen_control is not null")).length,0)
  assert.ok(await stock()>=0)
  await call('sim/reset',c.token,{})
  assert.equal((await db.query('select 1 from blood_requests where sim')).length,0)
 })
})

test('A crew at its own screen gets no simulated requests while the simulation runs by itself',async()=>{
  const x=await start()
  try{
    const u=await x.login('amb1')
    await x.db.query("update accounts set human_seen=now() where id=$1",[u.me.id])
    await x.db.query('update units set on_duty=true,seen_at=now()')
    const real=await x.create(await x.device()),sim=await x.create(await x.device())
    const mine=async(id:string)=>(await x.db.query<{n:number}>("select count(*)::int n from offers o join units u on u.id=o.unit_id where o.incident_id=$1 and u.user_id=$2",[id,u.me.id]))[0].n
    for(const [auto,want] of [[true,0],[false,1]] as const){
      await x.db.query('update simulation set running=true,auto=$1',[auto])
      await x.db.query('update units set lat=$1,lng=$2 where user_id=$3',[real.lat,real.lng,u.me.id])
      await x.db.query('delete from offers');await x.db.query('update incidents set sim=(id=$1)',[sim.id])
      for(const e of [real,sim])await x.db.query('select offer_nearest($1)',[e.id])
      assert.equal(await mine(real.id),1);assert.equal(await mine(sim.id),want)
    }
  }finally{await x.app.close()}
})
test('Tapping "Can take" makes an old bed count count again; a full hospital still says Call first',async()=>{
  const x=await start()
  try{
    const h=await x.login('hosp1'),others=async()=>(await x.db.query<{status:string}>("select status from need_public where facility_id=$1 and need='orthopaedic'",[h.me.hospitalId]))[0]?.status
    await x.db.query("update beds set updated_at=now()-interval '3 hours' where facility_id=$1",[h.me.hospitalId])
    await x.db.query("update rules set updated_at=now()-interval '3 hours' where facility_id=$1",[h.me.hospitalId])
    assert.equal(await others(),'call_first')
    await x.call('hospital/rules',h.token,{need:'orthopaedic',take:'yes',keep:0},'PUT')
    assert.equal(await others(),'can_be_asked')
    await x.db.query('update beds set held=0,occupied=total-down where facility_id=$1',[h.me.hospitalId])
    assert.equal(await others(),'call_first')
  }finally{await x.app.close()}
})
