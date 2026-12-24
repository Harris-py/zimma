// Development fixtures only. The real API is authoritative for permissions and races.
import type {State,Emergency,Referral,Me,Sim,Sms,Unit,Hospital,Kind,Need,Bed,OwnBlood,Profile,OwnRule,Kit,KitItem,Flow,OnCall,Disaster,BloodRequest,Junction,Totals,Media,InjuryPhoto,Card,Answers,Spot,Slip} from '../../shared/types'
import places from '../../data/lahore.json'
import type {Account,Client,Body} from './api'
import {ApiError,Expired} from './errors'
import {referralProblem} from './rules'
import {connectCall,publicRoute} from './mockConnect'
import {blood,beds,center,demoName,done,km,estimate,needs} from './model'
import {placeName,drive,advance,near,mediaData,shrink} from './mockWorld'
import {toldOf} from './brief'

const store='zimma.fixtures.v3'
const ago=(min=0)=>new Date(Date.now()-min*60000).toISOString()
const iso=()=>ago()
const random=()=>Math.random().toString(36).slice(2)
const hospitals:Hospital[]=[19,26,16,18,28,7,3,12,13,23,22,31].map((i,n)=>({...places.hospitals[i],name:demoName(places.hospitals[i].name),safetyNet:n<2,teams:[] as string[],status:n%4===2?'call_first':'can_be_asked',services:['general',...needs.slice(1).filter((_,j)=>(n+j)%3!==0)]}))
const accounts:Account[]=[{account:'control',role:'control',label:'Control room'},...hospitals.slice(0,6).flatMap((h,i):Account[]=>[
  {account:'amb'+(i+1),role:'ambulance',label:'Unit '+(i+1)+' (demo)'},{account:'hosp'+(i+1),role:'hospital',label:h.name}
]),{account:'signals',role:'signals',label:'Signal desk (demo)'},{account:'gov',role:'overseer',label:'Government viewer (demo)'}]
function me(token?:string):Me{
  const a=accounts.find(a=>a.account===token)
  if(!a)throw new Expired('Sign in again.')
  return {...a,id:a.account,unitId:a.role==='ambulance'?token:undefined,hospitalId:a.role==='hospital'?hospitals[Number(token?.slice(4))-1].id:undefined}
}
const spot=()=>({lat:center.lat+(Math.random()-.5)*.07,lng:center.lng+(Math.random()-.5)*.09})
function call(n:number,props:Partial<Emergency>={}):Emergency{
  const time=props.at??iso()
  return {id:random(),code:'Z-'+(1200+n),kind:(['ill','fall','hurt','crash','other_person'] as Kind[])[n%5],...spot(),
    status:'open',at:time,locationAt:time,accuracyM:14,sim:true,demo:true,source:'sim',exact:true,people:1,reports:1,needsHuman:false,suspect:false,volunteers:0,media:[],log:[{at:time,text:'Help requested.',who:'Zimma'}],...props}
}
type Own=NonNullable<State['own']>&{rules:OwnRule[];kit:Kit[];flow:Flow;onCall:OnCall}
type Sent=BloodRequest&{fromId:string}
type Data={v:number;seq:number;calls:Emergency[];units:Unit[];hospitals:Hospital[];own:Record<string,Own>;refs:Referral[];sim:Sim;sms:Sms[];last:number;tick:number;declined:string[];
  offers:{emergencyId:string;hospitalId:string;until:string}[];blood:Sent[];signals:Record<string,Record<string,Junction['state']>>;limit:number}
const photo=(url:string,kind:Media['kind'],min=3):Media=>({id:random(),kind,url,at:ago(min)})
const card=(p:Partial<Profile>):Profile=>({name:'Demo person',phone:'0300 0000000',blood:'unknown',allergies:[],conditions:[],medicines:[],notes:'',contacts:[],share:true,...p})
function ownOf(h:Hospital,n:number):Own{
  const t=ago(20)
  return {services:h.services,dutyDoctor:'Dr Sana (demo)',reserveLimit:20,
    beds:(Object.keys(beds) as Bed[]).map((bed,i)=>{const total=[24,12,8,6][i];return {bed,total,occupied:Math.round(total*(h.status==='call_first'?.9:.5+i*.08)),held:0,reserve:i?1:2,usable:0,status:h.status,updatedAt:t,down:i===2?1:0,old:false}}),
    blood:blood.map(group=>({group:group as OwnBlood['group'],bags:Math.max(0,({'B+':12,'O+':11,'A+':8,'AB+':3,'B-':2,'O-':1,'A-':1,'AB-':0} as Record<string,number>)[group]-n%3),updatedAt:t})),
    roster:[{team:'emergency',name:'Dr Sana (demo)',onDuty:true},{team:'anaesthesia',name:'Dr Hamza (demo)',onDuty:true},{team:'surgery',name:'Dr Bilal (demo)',onDuty:false}],
    rules:h.services.map((need,i)=>({need,take:i===2?'call_first':'yes',keep:i===1?1:0,by:h.name,updatedAt:i===3?ago(150):t,old:i===3})),
    kit:(['ct','mri','xray','ultrasound','cath_lab','lab_24h','blood_bank','burns_unit','neonatal','dialysis','oxygen'] as KitItem[]).map((item,i)=>({item,state:i===1?'down':(i+n)%6===5?'none':'working',updatedAt:i===8?ago(160):t,old:i===8})),
    flow:{inEr:14+n,waiting:5,waitingIcu:2,arrivedToday:31+n,sentToday:3,longestWaitMin:35,updatedAt:t,old:false},
    onCall:{shift:'morning',dms:'Dr Farah (demo)',cmo:['Dr Usman (demo)','Dr Ayesha (demo)'],unitMedical:'Unit 2',unitSurgical:'Unit 3',since:ago(190),previous:{shift:'night',dms:'Dr Kamran (demo)',cmo:['Dr Nida (demo)'],unitMedical:'Unit 1',unitSurgical:'Unit 4',since:ago(670)}}}
}
export function seed():Data{
  const units:Unit[]=Array.from({length:18},(_,i):Unit=>({id:'amb'+(i+1),kind:i===7||i===10?'motorbike':i===8?'transport':'ambulance',partner:i>=6&&i<11?'Demo Dispatch':undefined,label:'Unit '+(i+1)+' (demo)',service:'City Rescue (demo)',lat:center.lat+.05*Math.sin(i*5)*(.3+i%5*.17),lng:center.lng+.06*Math.cos(i*5)*(.3+i%5*.17),onDuty:true,busy:false,sim:i>=6,seenAt:iso()}))
  const own:Record<string,Own>={}
  hospitals.forEach((h,n)=>{own[h.id]=ownOf(h,n)})
  const line=(min:number,text:string,who='Zimma')=>({at:ago(min),text,who})
  const ali=call(1,{...center,kind:'fall',source:'sensor',sim:false,at:ago(2),needsHuman:true,note:'Fall near the main entrance. A guard is with him.',sensor:{peakG:3.5,freeFallMs:385,spin:2.4},battery:38,landmark:'Blue gate, next to the bakery',volunteers:1,
    answers:{awake:'yes',breathing:'yes',bleeding:'unsure',by:'person',at:ago(1)},media:[photo('demo:street','photo_back'),photo('demo:arm','photo_front'),{...photo('demo:voice','voice',.5),seconds:7,heard:{state:'done',text:'میرے بھائی کا بہت خون بہہ رہا ہے، جلدی ایمبولینس بھیجیں۔',signs:[{k:'bleeding',said:'میرے بھائی کا بہت خون بہہ رہا ہے'}]}}],
    profile:card({name:'Ali Khan (demo)',age:45,blood:'O+',bloodFrom:'report',allergies:['Penicillin'],watch:['blood_thinner'],conditions:['High blood pressure'],medicines:['Warfarin 5 mg'],hospitalFileNo:'MH-20418',checkedAt:ago(43200),contacts:[{name:'Sara Khan (demo)',phone:'0300 0000001'}],myHospital:{id:hospitals[0].id,name:hospitals[0].name,phone:'042 0000000'}})})
  const dd=call(2,{kind:'crash',source:'partner',sim:false,at:ago(4),people:2,reports:3,dangers:['crash','trapped'],partner:{name:'Demo Dispatch',theirId:'DD-4471'},answers:{awake:'no',breathing:'yes',bleeding:'yes',by:'control',at:ago(3)}})
  const on=call(3,{kind:'ill',at:ago(6),profile:card({name:'Nadia Aslam (demo)',age:62,blood:'B+',bloodFrom:'self',noneKnown:['allergies'],watch:['insulin'],support:['blind','wheelchair'],conditions:['Diabetes'],medicines:['Insulin'],checkedAt:ago(9000)}),answers:{awake:'yes',breathing:'yes',bleeding:'no',by:'person',at:ago(5)}})
  const there=call(4,{kind:'crash',at:ago(16),media:[photo('demo:road','photo_back',15)],injuries:[{id:random(),kind:'injury',url:'demo:leg',at:ago(6),bodyPart:'leg'},{id:random(),kind:'injury',url:'demo:arm',at:ago(6),bodyPart:'arm'}],profile:card({name:'Bilal Ahmed (demo)',age:27,blood:'A+',bloodFrom:'self'}),answers:{awake:'yes',breathing:'yes',bleeding:'yes',by:'crew',at:ago(7)}})
  const going=call(5,{kind:'fall',at:ago(27),media:[photo('demo:road','photo_back',26)],injuries:[{id:random(),kind:'injury',url:'demo:arm',at:ago(14),bodyPart:'arm'}],profile:card({name:'Hina Tariq (demo)',age:34,blood:'O-',bloodFrom:'self',allergies:['Latex','Aspirin'],watch:['pregnant'],contacts:[{name:'Tariq Mehmood (demo)',phone:'0300 0000002'}]}),answers:{awake:'yes',breathing:'yes',bleeding:'no',by:'crew',at:ago(15)}})
  const ask=(e:Emergency,u:Unit,min:number,props:Partial<Referral>):Referral=>{
    const r:Referral={id:random(),code:'R-'+(100+Number(e.code.slice(-1))),direction:'out',from:u.label,fromKind:'ambulance',emergencyId:e.id,status:'open',at:ago(min),needs:['trauma','orthopaedic'],urgency:1,age:'adult',blood:e.profile?.blood,note:'',reason:'',treatment:'Splint and pressure bandage. Oxygen.',injuries:e.injuries,...props}
    e.requestId=r.id;return r
  }
  const give=(e:Emergency,i:number,status:Emergency['status'],min:number)=>{const u=units[i];u.busy=true;u.emergencyId=e.id;e.status=status;e.unit={id:u.id,label:u.label,service:u.service,lat:u.lat,lng:u.lng,km:0,etaMin:0};e.log.push(line(min,'Ambulance assigned.','Control room'));e.seen={controlAt:ago(min+1),unitAt:ago(min)};e.times={seen:ago(min+1),accepted:ago(min)}}
  give(on,11,'assigned',5);give(there,12,'on_scene',14);give(going,13,'to_hospital',25)
  Object.assign(units[12],{lat:there.lat,lng:there.lng})
  there.log.push(line(8,'Crew arrived.',units[12].label),line(1,'Crew asked hospitals.',units[12].label));there.times!.arrived=ago(8)
  Object.assign(units[13],{lat:going.lat,lng:going.lng});going.hospital={id:hospitals[0].id,name:hospitals[0].name,confirmedBy:'Dr Usman (demo)'}
  going.log.push(line(18,'Crew arrived.',units[13].label),line(12,'Hospital accepted.',hospitals[0].name),line(3,'Crew left for hospital.',units[13].label))
  Object.assign(going.times!,{arrived:ago(18),hospitalYes:ago(12)})
  const target=(i:number,reply:string)=>({hospitalId:hospitals[i].id,name:hospitals[i].name,reply})
  const refs:Referral[]=[
    ask(there,units[12],1,{targets:[target(0,'pending'),target(1,'pending')]}),
    ask(going,units[13],13,{status:'departed',answeredAt:ago(12),confirmedBy:'Dr Usman (demo)',goingTo:hospitals[0].name,urgency:2,needs:['orthopaedic','maternity'],prep:['resus_bay'],bringTo:{spot:'resus',gate:'2'},targets:[target(0,'accepted')]}),
    {id:random(),code:'R-101',direction:'out',from:hospitals[2].name,fromKind:'hospital',status:'open',at:ago(2),needs:['icu'],urgency:2,age:'elderly',blood:'B+',note:'Transfer requested',reason:'ICU needed',treatment:'Oxygen',gate:'no_treatment_here',condition:'Breathing with oxygen',tests:'Chest X-ray: infection',familyAgrees:true,escort:'nurse',targets:[target(1,'pending')]},
    ...[8,3,2,2,1,1,1,5].map((h,i):Referral=>({id:random(),code:'R-0'+(80+i),direction:'out',from:units[14].label,fromKind:'ambulance',status:'arrived',at:ago(h*60+30),answeredAt:ago(h*60+25),arrivedAt:ago(h*60),needs:[(['general','cardiac','trauma'] as Need[])[i%3]],urgency:2,age:'adult',note:'',reason:'',treatment:'Oxygen',confirmedBy:'Dr Usman (demo)',goingTo:hospitals[0].name,targets:[target(0,'accepted')]}))]
  const ask2=(from:number,to:number,props:Partial<Sent>):Sent=>({id:random(),code:'B-'+(20+from),direction:'out',from:hospitals[from].name,fromId:hospitals[from].id,group:'O-',component:'red_cells',bags:3,left:3,neededBy:ago(-50),urgency:1,state:'open',at:ago(4),sim:true,targets:[{id:hospitals[to].id,name:hospitals[to].name,reply:'pending'}],...props})
  return {v:1,seq:6,calls:[ali,dd,on,there,going,call(6,{kind:'ill',at:ago(1)})],units,own,hospitals,refs,declined:[],offers:[{emergencyId:dd.id,hospitalId:hospitals[1].id,until:ago(-12)}],signals:{},limit:20,
    blood:[ask2(1,0,{group:'B+'}),ask2(0,1,{bags:4,left:1,state:'sent',targets:[{id:hospitals[1].id,name:hospitals[1].name,reply:'yes',bags:3,step:'sent'},{id:places.bloodBanks[0].id,name:places.bloodBanks[0].name,reply:'phone'}]})],
    sms:[{id:random(),at:ago(2),direction:'in',number:'0300 0000000',text:'HELP 31.5497,74.3436 fall. Penicillin allergy',status:'received',emergencyId:ali.id},{id:random(),at:ago(2),direction:'out',number:'0300 0000000',text:'We got your message. Help is being arranged. Reply SAFE if you are fine.',status:'not_configured',emergencyId:ali.id}],
    sim:{running:false,perMinute:6,speed:1,auto:true,created:4,active:4,closed:0},last:Date.now(),tick:Date.now()}
}
function read():Data{
  const json=localStorage.getItem(store)
  if(json)return JSON.parse(json)
  const db=seed();tidy(db);save(db);return db
}
function save(d:Data){d.v++;localStorage.setItem(store,JSON.stringify(d));window.dispatchEvent(new Event(store))}

const bedFor=(list:Need[]):Bed=>list.includes('ventilator')?'ventilator':list.includes('icu')?'icu':'er'
const live=(r:OwnRule|undefined)=>r&&(!r.until||Date.parse(r.until)>Date.now())?r:undefined
// The one word others see for each service. The rule, the number and the reason stay inside.
export function tidy(d:Data){
  for(const h of d.hospitals){
    const own=d.own[h.id]
    for(const b of own.beds){
      b.held=d.refs.filter(r=>['accepted','departed'].includes(r.status)&&bedFor(r.needs)===b.bed&&r.targets?.some(x=>x.hospitalId===h.id&&x.reply==='accepted')).length
      b.reserve=Math.min(b.reserve,Math.floor(b.total*d.limit/100));b.usable=Math.max(0,b.total-b.occupied-b.held-(b.down??0));b.status=b.usable>b.reserve?'can_be_asked':'call_first'
    }
    own.reserveLimit=d.limit
    h.byNeed={}
    for(const need of new Set<Need>(['general',...own.services])){
      const r=live(own.rules.find(r=>r.need===need)),b=own.beds.find(b=>b.bed===bedFor([need]))!
      if(r?.take==='not_now'&&!h.safetyNet)continue
      h.byNeed[need]=own.disaster||r?.take==='call_first'||r?.take==='not_now'||b.usable<=b.reserve+(r?.keep??0)?'call_first':'can_be_asked'
    }
    h.services=own.services.filter(n=>h.byNeed![n]);h.status=h.byNeed.general??'call_first';h.majorIncident=own.disaster?true:undefined
    h.blood=Object.fromEntries(own.blood.map(b=>[b.group,b.bags>=4&&!own.disaster?'can_be_asked':'call_first']))
  }
}
const legOf=(d:Data,e:Emergency)=>{
  const u=d.units.find(u=>u.id===e.unit?.id),h=d.hospitals.find(h=>h.id===e.hospital?.id)
  if(!u||!(e.status==='assigned'||e.status==='to_hospital'&&h))return
  return {u,to:e.status==='assigned'?e:h!,leg:e.status==='assigned'?'to_patient' as const:'to_hospital' as const,key:e.id+e.status+(e.status==='to_hospital'?h!.id:'')}
}
function driving(d:Data,e:Emergency){
  const g=legOf(d,e)
  return g&&{...g,...drive(g.key,g.u,g.to,d.signals[e.id])}
}
const fine=<T extends {url:string}>(list?:T[])=>list?.map(m=>({...m,url:mediaData(m.url)}))
const wants:Record<Kind,Need[]>={crash:['trauma','general'],fall:['trauma','orthopaedic','general'],hurt:['trauma','general'],ill:['cardiac','general'],other_person:['general']}
const round=(n:number)=>+n.toFixed(2)
function nearby(d:Data,h:Hospital):State['nearby']{
  const own=d.own[h.id],open=own.services.filter(n=>live(own.rules.find(r=>r.need===n))?.take!=='not_now')
  return d.calls.filter(e=>['open','assigned','on_scene'].includes(e.status)&&!e.hospital&&km(e,h)<=10&&(e.needs??wants[e.kind]).some(n=>open.includes(n))).map(e=>{
    const p={lat:round(e.lat),lng:round(e.lng)},far=km(p,h)*1.35,offer=d.offers.find(o=>o.emergencyId===e.id&&o.hospitalId===h.id&&Date.parse(o.until)>Date.now())
    return {id:e.id,code:e.code,kind:e.kind,status:e.status,...p,place:placeName(p,false),km:Math.round(far*10)/10,etaMin:Math.ceil(far*60/28),needs:e.needs??wants[e.kind],sim:e.sim,ready:!!offer,readyUntil:offer?.until}
  }).sort((a,b)=>a.km-b.km)
}
function totals(d:Data,days:number):Totals{
  const names=d.hospitals.slice(0,6),n=days===1?1:6
  return {requests:38*n,medianYesSec:74,unanswered:3*n,nearestFirstPct:86,simulated:38*n,
    byHospital:names.map((h,i)=>{const yes=(6+i%3)*n,no=(1+i%3)*n,advised=i%2*n,noAnswer=(i%4===3?2:0)*n;return {id:h.id,name:h.name,asked:yes+no+advised+noAnswer,yes,no,advised,noAnswer,medianYesSec:50+i*17,reasons:no>=5?[{reason:'No ICU bed',count:no}]:[]}}),
    byService:(['trauma','cardiac','icu','burns','children'] as Need[]).map((need,i)=>({need,requests:(12-i*2)*n,medianYesSec:i===3&&days===1?null:[66,58,141,160,72][i],unanswered:i===2?2*n:0}))}
}
export function state(d:Data,m:Me):State{
  const base:State={v:d.v,me:m,now:iso(),networkOn:true,demoMode:true,emergencies:[],hospitals:[],units:[]}
  // These two see no emergency, no patient and no hospital's answers.
  if(m.role==='signals')return {...base,signalRuns:d.calls.flatMap(e=>{const g=driving(d,e);return g?[{emergencyId:e.id,unit:{id:g.u.id,label:g.u.label,service:g.u.service,lat:g.u.lat,lng:g.u.lng},leg:g.leg,route:g.route,junctions:g.junctions}]:[]})}
  if(m.role==='overseer')return {...base,oversight:{day:totals(d,1),week:totals(d,7),reserveLimit:d.limit}}
  const open=d.calls.filter(e=>!done(e)),count=(s:Emergency['status'])=>open.filter(e=>e.status===s).length,sims=d.calls.filter(e=>e.sim)
  const refs=d.refs.flatMap((r):Referral[]=>{
    const e=d.calls.find(e=>e.id===r.emergencyId),etaMin=r.status==='departed'?e?driving(d,e)?.route.min:8:undefined
    if(r.from===m.label)return [{...r,etaMin,policeCase:undefined,injuries:undefined}]
    const mine=r.targets?.find(t=>t.hospitalId===m.hospitalId)
    if(!mine)return []
    const yes=mine.reply==='accepted',see=yes||mine.reply==='pending'
    return [{...r,etaMin,status:r.status==='escalated'?'open':r.status,prep:yes?r.prep:undefined,outcome:yes?r.outcome:undefined,bringTo:yes?r.bringTo:undefined,policeCase:yes?r.policeCase:undefined,injuries:see?fine(r.injuries):undefined,direction:'in',targets:undefined,myReply:mine.reply as Referral['myReply']}]
  })
  const emergencies=d.calls.filter(e=>m.role==='control'||m.role==='ambulance'&&(e.status==='open'||e.unit?.id===m.unitId)||refs.some(r=>r.emergencyId===e.id)).map((e):Emergency=>{
    const offered=!!m.unitId&&!!d.units.find(u=>u.id===m.unitId&&u.onDuty&&u.kind!=='transport')&&e.status==='open'&&!d.declined.includes(m.id+e.id)
    const crew=!!e.unit&&e.unit.id===m.unitId,r=d.refs.find(r=>r.id===e.requestId),route=m.role==='hospital'?undefined:driving(d,e)
    if(m.role==='control'||crew||e.hospital&&e.hospital.id===m.hospitalId)return {...e,offered,place:placeName(e,true),media:fine(m.role==='hospital'?e.media.map(({heard:_,...x})=>x):e.media)!,injuries:fine(e.injuries),bringTo:r?.bringTo,
      unit:e.unit&&route?{...e.unit,km:route.route.km,etaMin:route.route.min}:e.unit,nextSignal:route?.junctions.find(j=>j.state!=='passed'),
      ready:m.role==='hospital'?undefined:d.offers.filter(o=>o.emergencyId===e.id&&Date.parse(o.until)>Date.now()).map(o=>({hospitalId:o.hospitalId,until:o.until,name:d.hospitals.find(h=>h.id===o.hospitalId)!.name}))}
    const p={lat:round(e.lat),lng:round(e.lng)}
    return {id:e.id,code:e.code,kind:e.kind,status:e.status,at:e.at,sim:e.sim,demo:e.demo,locationAt:e.locationAt,source:e.source,people:e.people,reports:e.reports,suspect:e.suspect,needsHuman:false,volunteers:0,log:[],media:[],dangers:e.dangers,requestId:e.requestId,...p,offered,exact:false,place:placeName(p,false)}
  })
  const s:State={...base,emergencies,hospitals:d.hospitals.map(({blood:stock,...h})=>({...h,blood:m.role==='hospital'?stock:undefined,teams:[...new Set(d.own[h.id].roster.filter(p=>p.onDuty).map(p=>p.team))]})),units:d.units.filter(u=>m.role==='control'||u.id===m.unitId),referrals:refs}
  if(m.hospitalId){
    s.own=d.own[m.hospitalId];s.nearby=nearby(d,d.hospitals.find(h=>h.id===m.hospitalId)!)
    s.bloodRequests=d.blood.flatMap(({fromId,targets,...b}):BloodRequest[]=>{
      if(fromId===m.hospitalId)return [{...b,targets}]
      const t=targets?.find(t=>t.id===m.hospitalId)
      return t?[{...b,direction:'in',mine:{reply:t.reply as 'yes',bags:t.bags,step:t.step}}]:[]
    })
  }
  if(m.role==='control'){
    s.sim={...d.sim,created:sims.length,closed:sims.filter(done).length,active:sims.filter(e=>!done(e)).length}
    s.sms=d.sms
    s.stats={live:open.length,waiting:count('open'),atScene:count('on_scene'),checking:0,onTheWay:count('assigned'),toHospital:count('to_hospital'),closedToday:d.calls.length-open.length,falseAlarms:0,needsHuman:open.filter(e=>e.needsHuman).length,unitsBusy:d.units.filter(u=>u.busy).length,unitsFree:d.units.filter(u=>u.onDuty&&!u.busy).length,medianAcceptSec:42,medianHospitalSec:74}
  }
  return s
}
const note=(e:Emergency,text:string,who:string)=>e.log.push({at:iso(),who,text})
function assign(e:Emergency,u:Unit,who:string){
  if(!u||u.busy||e.status!=='open'||!u.onDuty||u.kind==='transport')throw Error('This unit or call is no longer available.')
  u.busy=true;u.emergencyId=e.id;e.status='assigned';e.needsHuman=false;e.times={...e.times,accepted:iso()}
  e.unit={id:u.id,label:u.label,service:u.service,lat:u.lat,lng:u.lng,km:km(u,e),etaMin:estimate(km(u,e))}
  note(e,'Ambulance assigned.',who)
}
function close(d:Data,e:Emergency){
  e.status='closed';delete e.ring
  const u=d.units.find(u=>u.id===e.unit?.id)
  if(u){u.busy=false;delete u.emergencyId}
}
function burst(d:Data,n:number){
  for(let i=0;i<n&&d.calls.filter(e=>!done(e)).length<40;i++)d.calls.push(call(++d.seq))
  // Browser storage is small. Keep the newest closed ones only.
  const old=d.calls.filter(e=>e.sim&&done(e)).slice(0,-60);if(old.length)d.calls=d.calls.filter(e=>!old.includes(e))
}
const older=(at:string,sec:number)=>Date.now()-Date.parse(at)>sec*1000
function reply(d:Data,r:Referral,h:Hospital,b:Body){
  if(r.status!=='open'&&r.status!=='escalated')throw Error('Already answered.')
  const t=r.targets!.find(t=>t.hospitalId===h.id)!,e=d.calls.find(e=>e.id===r.emergencyId)
  if(b.yes){
    if(!d.own[h.id].beds.find(x=>x.bed===bedFor(r.needs))!.usable)throw Error('No usable bed.')
    r.status='accepted';r.answeredAt=iso();r.confirmedBy=String(b.confirmedBy);r.goingTo=h.name;t.reply='accepted'
    r.targets!.forEach(x=>{if(x.reply==='pending')x.reply='no_answer'})
    if(e){e.hospital={id:h.id,name:h.name,confirmedBy:r.confirmedBy};e.times={...e.times,hospitalYes:iso()};note(e,'Hospital accepted.',h.name)}
    return
  }
  if(b.advise){t.reply='advised';t.advice=b.advise as {needs:Need[];text?:string}}
  else {t.reply='declined';t.reason=String(b.reason??'')}
  if(r.targets!.every(t=>['declined','advised','no_answer'].includes(t.reply)))r.status='escalated'
}
// The other side of the demo: phones answer, hospitals without a screen reply, blood is promised.
function others(d:Data){
  let changed=false
  for(const e of d.calls.filter(e=>!done(e))){
    if(e.ring&&!e.ring.heardAt&&older(e.ring.until,-117)){e.ring.heardAt=iso();changed=true}
    for(const p of e.prompts??[])if(!p.answer&&older(p.at,5)){p.answer=p.card==='inside_building'?'no':'yes';p.answeredAt=iso();changed=true}
  }
  for(const r of d.refs.filter(r=>r.status==='open'))for(const t of r.targets??[]){
    const n=d.hospitals.findIndex(h=>h.id===t.hospitalId)
    if(n<6||t.reply!=='pending'||r.status!=='open'||!older(r.at,5+n))continue
    const h=d.hospitals[n]
    reply(d,r,h,n%3===1?{yes:false,reason:'No ICU bed'}:n%3===2?{advise:{needs:['neurosurgery'],text:'Needs a brain scan first.'}}:d.own[h.id].beds.find(x=>x.bed===bedFor(r.needs))!.usable?{yes:true,confirmedBy:'Dr Imran (demo)'}:{yes:false,reason:'No space'});changed=true
  }
  return changed
}
function move(d:Data,e:Emergency,metres:number){
  const g=legOf(d,e)
  if(!g)return false
  const p=near(g.u,g.to)?{lat:g.to.lat,lng:g.to.lng}:advance(g.key,g.u,g.to,metres)
  Object.assign(g.u,p,{seenAt:iso()});Object.assign(e.unit!,p,{km:km(p,g.to),etaMin:estimate(km(p,g.to))})
  return near(p,g.to)
}
function step(){
  const d=read(),now=Date.now()
  if(now-d.tick<900)return
  let changed=others(d)
  const moving=d.calls.filter(e=>!done(e)&&legOf(d,e))
  if(!d.sim.running){
    // Without the simulation the units still drive, at about real speed.
    for(const e of moving){const g=legOf(d,e)!;if(!near(g.u,g.to)){move(d,e,14);changed=true}}
    if(changed){d.tick=now;tidy(d);save(d)}
    return
  }
  d.tick=now
  if(d.sim.perMinute&&now-d.last>=60000/(d.sim.perMinute*d.sim.speed)){burst(d,1);d.last=now}
  for(const e of d.calls.filter(e=>!done(e))){
    if(!e.sim){move(d,e,14);continue}
    if(e.status==='open'){
      if(!d.sim.auto||!older(e.at,6))continue
      const u=d.units.filter(u=>u.sim&&u.kind!=='transport'&&!u.busy).sort((a,b)=>km(a,e)-km(b,e))[0]
      if(u)assign(e,u,'Control room')
    }else if(e.status==='assigned'){if(move(d,e,110*d.sim.speed)&&d.sim.auto){e.status='on_scene';e.times={...e.times,arrived:iso()};note(e,'Crew arrived.',e.unit!.label)}}
    else if(e.status==='on_scene'){
      if(!d.sim.auto||e.requestId||!older(e.times?.arrived??e.at,8/d.sim.speed))continue
      const h=[...d.hospitals.slice(6)].sort((a,b)=>km(a,e)-km(b,e))[0]
      e.status='to_hospital';e.hospital={id:h.id,name:h.name,confirmedBy:'Demo doctor'};e.times={...e.times,hospitalYes:iso()};note(e,'Hospital accepted.',h.name);note(e,'Crew left for hospital.',e.unit!.label)
    }else if(e.status==='to_hospital'&&move(d,e,110*d.sim.speed)&&d.sim.auto&&!e.requestId){e.times={...e.times,handedOver:iso()};note(e,'Emergency closed.',e.hospital!.name);close(d,e)}
  }
  tidy(d);save(d)
}
const missing=(what='Not found.')=>new ApiError(what,404)
export function run(path:string,d:Data,m:Me,b:Body,method='POST'):unknown{
  const [,kind,id,op]=path.split('/')
  const own=d.own[m.hospitalId!],h=d.hospitals.find(h=>h.id===m.hospitalId)
  const only=(...roles:Me['role'][])=>{if(!roles.includes(m.role))throw Error('This account cannot do that.')}
  function create(props:Partial<Emergency>){const e=call(++d.seq,props);d.calls.unshift(e);return e}
  if(kind==='sim'){
    only('control')
    if(id==='reset'){
      d.calls.filter(e=>e.sim).forEach(e=>close(d,e))
      d.refs=d.refs.filter(r=>!d.calls.some(e=>e.sim&&e.id===r.emergencyId))
      d.calls=d.calls.filter(e=>!e.sim);d.sim.running=false
    }else if(id==='burst')burst(d,Number(b.count))
    else Object.assign(d.sim,b)
  }else if(kind==='unit'){only('ambulance');Object.assign(d.units.find(u=>u.id===m.unitId)!,b)}
  else if(kind==='signals'){only('signals');(d.signals[String(b.emergencyId)]??={})[decodeURIComponent(id)]=b.state as Junction['state']}
  else if(kind==='oversight'){only('overseer');d.limit=Number(b.percent)}
  else if(kind==='hospital'&&h){
    const stamp={updatedAt:iso(),old:false}
    if(id==='info')Object.assign(own,b)
    else if(id==='blood')Object.assign(own.blood.find(t=>t.group===b.group)!,b,{updatedAt:iso()})
    else if(id==='beds')Object.assign(own.beds.find(t=>t.bed===b.bed)!,b,stamp)
    else if(id==='kit')Object.assign(own.kit.find(t=>t.item===b.item)!,b,stamp)
    else if(id==='flow')Object.assign(own.flow,b,stamp)
    else if(id==='rules'){
      const next:OwnRule={keep:0,...b,by:m.label,...stamp,until:b.until??undefined,reason:b.reason||undefined} as OwnRule,i=own.rules.findIndex(r=>r.need===b.need)
      if(i<0)own.rules.push(next);else own.rules[i]=next
    }else if(id==='on-call'){
      const {handOver,...shift}=b,{previous,...before}=own.onCall
      own.onCall=handOver||b.shift!==before.shift?{...shift as unknown as OnCall,since:iso(),previous:before}:{...own.onCall,...shift}
    }else if(id==='disaster'){
      if(b.on)own.disaster??={since:iso(),confirmedBy:String(b.confirmedBy),reason:String(b.reason),casualties:[]}
      else if(own.disaster&&own.disaster.confirmedBy.trim().toLowerCase()!==String(b.confirmedBy).trim().toLowerCase())throw Error('Only the person who started it, or the control room, can end it.')
      else delete own.disaster
    }else if(id==='casualties'){
      const list=own.disaster?.casualties
      if(!list)throw Error('Switch on disaster mode first.')
      if(op)Object.assign(list.find(c=>c.id===op)!,b)
      else list.unshift({id:random(),severity:b.severity,area:b.area,police:!!b.police,handedOver:false,at:iso()} as Disaster['casualties'][number])
    }else throw missing()
  }else if(kind==='blood-requests'&&h){
    if(!id){
      const banks=places.bloodBanks
      d.blood.unshift({...b,id:random(),code:'B-'+(30+d.blood.length),direction:'out',from:h.name,fromId:h.id,left:Number(b.bags),state:'open',at:iso(),sim:true,
        targets:(b.targets as string[]).map(id=>{const bank=banks.find(x=>x.id===id);return bank?{id,name:bank.name,reply:'phone'}:{id,name:d.hospitals.find(x=>x.id===id)!.name,reply:'pending'}})} as Sent)
    }else{
      const r=d.blood.find(r=>r.id===id)
      if(!r)throw missing('Blood request not found.')
      const t=r.targets?.find(t=>t.id===h.id),stock=own.blood.find(x=>x.group===r.group)!
      if(op==='answer'&&t){t.reply=b.yes?'yes':'no';if(b.yes){t.bags=Number(b.bags);t.step='promised'}}
      if(op==='sent'&&t){t.step='sent';if(r.component==='red_cells')stock.bags=Math.max(0,stock.bags-(t.bags??0))}
      if(op==='received')for(const x of r.targets??[])if(x.step==='sent'&&(!b.from||b.from===x.id)){x.step='received';if(r.component==='red_cells')stock.bags+=x.bags??0}
      const yes=(r.targets??[]).filter(t=>t.reply==='yes')
      r.left=Math.max(0,r.bags-yes.reduce((n,t)=>n+(t.bags??0),0))
      r.state=op==='cancel'?'cancelled':!yes.length?'open':yes.every(t=>t.step==='received')&&!r.left?'received':yes.some(t=>t.step==='sent')?'sent':r.left?'open':'promised'
    }
  }else if(kind==='control'){only('control');return create({...b,sim:false,source:'control',kind:b.kind as Kind})}
  else if(kind==='sms'){
    only('control')
    const number=String(b.number),text=String(b.text),p=text.match(/([\d.]+),([\d.]+)/)
    const prev=d.sms.find(t=>t.number===number&&!older(t.at,600))
    const e=d.calls.find(e=>e.id===prev?.emergencyId)??create({source:'sms',sim:false,needsHuman:!p,lat:p?+p[1]:center.lat,lng:p?+p[2]:center.lng,note:p?text:'Location unknown. Phone the sender.'})
    if(/SAFE/i.test(text)){e.saysSafe={by:'person',at:iso()};note(e,'Reported safe. Control must phone to confirm.','Zimma')}
    d.sms.unshift({id:random(),at:iso(),text,number,direction:'in',status:'received',emergencyId:e.id})
  }else if(kind==='emergencies'||kind==='referrals'){
    const e=d.calls.find(e=>e.id===id||e.requestId===id)
    const dest=d.hospitals.find(h=>h.id===b.hospitalId)
    if(e&&kind==='emergencies'){
      if(op==='route'){const g=driving(d,e);if(!g)throw new ApiError('No unit is driving for this emergency now.',409);return g.route}
      if(op==='seen'){const k=m.role==='control'?'controlAt':m.role==='hospital'?'hospitalAt':'unitAt';e.seen={...e.seen,[k]:e.seen?.[k]??iso()};e.times={...e.times,seen:e.times?.seen??iso()};return {}}
      if(op==='answers'){
        const {at,...given}=b,told={by:m.role==='control'?'control' as const:'crew' as const,at:String(at)},from={...e.answers?.from}
        for(const k of ['awake','breathing','bleeding'] as const){const f=toldOf(e.answers,k);if(f)from[k]=f;if(given[k]&&(!f||f.at<=told.at))from[k]=told;else delete given[k]}
        e.answers={...e.answers,...given,...(e.answers&&e.answers.at>told.at?{by:e.answers.by,at:e.answers.at}:told),from} as Answers;return {}
      }
      if(op==='dangers'){e.dangers=b.tags as Emergency['dangers'];return {}}
      if(op==='ring'){if(b.on)e.ring={until:ago(-2)};else delete e.ring;return {}}
      if(op==='prompts'){(e.prompts??=[]).push({id:random(),card:b.card as Card,at:iso()});return {}}
      if(op==='ready'&&h){
        d.offers=d.offers.filter(o=>!(o.emergencyId===e.id&&o.hospitalId===h.id))
        if(b.ready){if(h.status!=='can_be_asked')throw Error('You are at your reserve, or your numbers are old. Check them first.');d.offers.push({emergencyId:e.id,hospitalId:h.id,until:ago(-15)})}
        return {}
      }
      if(op==='note'||op==='close'){only('control');note(e,String(b.text??b.reason),m.label)}
      if(op==='assign'||op==='respond'&&b.yes)assign(e,d.units.find(u=>u.id===(b.unitId??m.unitId))!,m.label)
      else if(op==='respond')d.declined.push(m.id+e.id)
      if(op==='nobody-there')note(e,'False alarm.',m.label)
      if(op==='close'){e.times={...e.times,handedOver:e.times?.handedOver}}
      if(op==='close'||op==='nobody-there')close(d,e)
      if(op==='arrived'){e.status='on_scene';e.times={...e.times,arrived:iso()};note(e,'Crew arrived.',m.label);const u=d.units.find(u=>u.id===e.unit?.id);if(u)Object.assign(u,{lat:e.lat,lng:e.lng})}
      if(op==='add-patient')return create({lat:e.lat,lng:e.lng,linkedTo:e.id,kind:e.kind,sim:e.sim,source:e.source})
    }
    let r=d.refs.find(r=>r.id===(kind==='emergencies'?e?.requestId:id))
    if(kind==='referrals'&&!id){
      const problem=referralProblem(b,(b.needs as unknown[]).length,(b.targets as unknown[]).length)
      if(problem)throw Error(problem)
    }
    if(kind==='referrals'&&op==='slip'&&r&&method==='GET'){
      const p=e?.profile
      return {code:e?.code??r.code,age:r.age,blood:p&&p.blood!=='unknown'?p.blood:r.blood,allergies:p?.allergies??[],allergiesNoneKnown:!p?.allergies.length&&!!p?.noneKnown?.includes('allergies'),treatment:r.treatment,at:r.arrivedAt??r.answeredAt??r.at,text:'Blood group is what the person told us. Cross-match.'} satisfies Slip
    }
    if(kind==='referrals'&&!id||op==='ask-hospitals'||op==='leave'&&!r){
      if(r&&e)r.status='cancelled'
      const {targets,mediaIds,hospitalId,...rest}=b,ids=(targets??[hospitalId]) as string[]
      r={id:random(),code:'R-'+(++d.seq+101),from:m.label,fromKind:e?'ambulance':'hospital',direction:'out',age:'adult',needs:['general'] as Need[],urgency:1,note:'',treatment:'',reason:'',...rest,status:'open',at:iso(),emergencyId:e?.id,
        injuries:e?.injuries?.filter(p=>(mediaIds as string[]|undefined)?.includes(p.id)),targets:d.hospitals.filter(h=>ids.includes(h.id)).map(h=>({hospitalId:h.id,name:h.name,reply:'pending'}))}
      if(e){e.requestId=r.id;e.needs=r.needs;note(e,'Crew asked hospitals.',m.label)}
      d.refs.unshift(r)
    }
    if(r){
      const current=r.targets?.find(t=>t.reply==='accepted'),to=dest??d.hospitals.find(h=>h.id===current?.hospitalId)
      if(op==='answer'&&h)reply(d,r,h,b)
      if(op==='prep')r.prep=b.done as string[]
      if(op==='bring-to')r.bringTo={spot:b.spot as Spot,gate:b.gate as string|undefined}
      if(op==='police')r.policeCase=!!b.yes
      if(op==='outcome'){if(r.status!=='arrived')throw Error('The patient has not arrived.');r.outcome=String(b.text)}
      if(op==='cancel')r.status='cancelled'
      if(to&&(op==='leave'||op==='depart')){
        if(current&&current.hospitalId!==to.id)current.reply='no_answer'
        r.status='departed';r.goingTo=to.name
        if(current?.hospitalId!==to.id){
          r.bringTo=undefined;r.confirmedBy=undefined
          r.targets=r.targets?.filter(t=>t.hospitalId!==to.id)
          r.targets?.push({hospitalId:to.id,name:to.name,reply:'warned'})
        }
        if(e){e.status='to_hospital';e.hospital={id:to.id,name:to.name,confirmedBy:r.confirmedBy??''};note(e,'Crew left for hospital.',m.label)}
      }
      if(op==='arrived'&&kind==='referrals'&&h){
        if(current){own.beds.find(t=>t.bed===bedFor(r!.needs))!.occupied++;current.reply='accepted'}
        else {const t=r.targets?.find(t=>t.hospitalId===h.id);if(t)t.reply='accepted'}
        r.status='arrived';r.arrivedAt=iso();own.flow.inEr++;own.flow.arrivedToday++
        if(e){e.times={...e.times,handedOver:iso()};note(e,'Arrived at hospital.',h.name);close(d,e)}
      }
    }else if(kind==='referrals')throw missing('Referral not found.')
  }else throw missing()
  return {}
}
function publicCall(path:string,method:string){
  if(!/^\/(share\/|family\/)/.test(path)||method==='DELETE')return
  const d=read()
  return publicRoute(path,method,{emergencies:d.calls,units:d.units,hospitals:state(d,me('control')).hospitals,
    familySafe(id){const e=d.calls.find(e=>e.id===id)!;e.saysSafe={by:'family',at:iso()};note(e,'Family says they are safe. Control must phone to confirm.','Zimma');save(d)}})
}
export const account=me
export const mock:Client={
  async call<T>(path:string,token?:string,body?:Body,method=body?'POST':'GET'){
    const b=body??{}
    if(path==='/accounts')return accounts as T
    if(path==='/places')return places as T
    if(path==='/login'){
      if(b.pin!=='demo')throw Error('Use the demo PIN.')
      return {me:me(String(b.account)),token:b.account} as T
    }
    const open=publicCall(path,method)
    if(open)return open as T
    const d=read(),m=me(token)
    if(path==='/state')return state(d,m) as T
    if(/^\/(connections|imports|share)\b/.test(path)){
      if(m.role!=='control')throw Error('Only the control room can do this.')
      return connectCall(path,method,b) as T
    }
    const result=run(path,d,m,b,method)
    if(method!=='GET'){tidy(d);save(d)}
    return result as T
  },
  async upload<T>(path:string,token:string,form:FormData){
    const voice=form.get('kind')==='voice',url=voice?'demo:voice':await shrink(form.get('file') as File)
    const d=read(),m=me(token),e=d.calls.find(e=>e.id===path.split('/')[2]&&e.unit?.id===m.unitId)
    if(!e)throw missing('Emergency not found.')
    // No computer listens in the sample. The words are always the same.
    if(voice){
      const v:Media={id:random(),kind:'voice',url,at:iso(),seconds:Number(form.get('seconds')),by:'crew',heard:{state:'done',text:'خون بند ہو گیا ہے، مریض ہوش میں ہے۔',signs:[{k:'awake',v:'yes',said:'مریض ہوش میں ہے'},{k:'bleeding',v:'no',said:'خون بند ہو گیا ہے'}]}}
      e.media=[...e.media,v];save(d);return v as T
    }
    if((e.injuries?.length??0)>=4)throw Error('Four photos are enough.')
    const p:InjuryPhoto={id:random(),kind:'injury',url,at:iso(),bodyPart:(form.get('body_part') as string|null)??undefined}
    e.injuries=[...e.injuries??[],p];save(d)
    return p as T
  },
  listen(_token,change){
    window.addEventListener(store,change);window.addEventListener('storage',change)
    const timer=setInterval(step,1000)
    return ()=>{window.removeEventListener(store,change);window.removeEventListener('storage',change);clearInterval(timer)}
  }
}
