// Made-up motion traces: what the rules do today, right or wrong. These are models, not recordings from a phone.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,center,createReport} from '../src/domain'
import {detect,type Motion,type Mode,type Sample} from '../src/motion'
import {Session} from '../src/session'
import {fake} from './fake'

const G=9.81
type Trace=Sample[]
// Readings every 20 ms. Each part is [g, milliseconds, speed].
function trace(...parts:[number|((ms:number)=>number),number,number?][]):Trace{
 const out:Trace=[];let ms=0
 for(const [g,time,speed] of parts)for(let at=0;at<time;at+=20,ms+=20)out.push({ms,g:typeof g==='number'?g:g(at),spin:1,speed})
 return out
}
const join=(a:Trace,b:Trace)=>[...a,...b.map(s=>({...s,ms:s.ms+a.at(-1)!.ms+20}))]
const moving=(low:number,high:number)=>(ms:number)=>ms/20%2?low:high
interface Drop{cm:number;depth:number;turn?:number;arm?:number;phase?:number;exact?:boolean;still?:number;damp?:number}
// A phone falls and lands on a spring that gives way by about `depth` cm. `turn` is how fast it tumbles (radians a second),
// `arm` how far the sensor is from the middle (cm), `damp` 1 means no bounce. A reading is the average of 20 ms, or one exact moment.
function drop({cm,depth,turn=0,arm=6,phase=0,exact=false,still=4000,damp=.3}:Drop):Trace{
 const h=cm/100,d=depth/100,dt=1e-4,k=2*G*(h+d)/d**2,c=2*damp*Math.sqrt(k),air=turn**2*arm/100/G
 const raw:number[]=Array(5000+phase*10).fill(1) // held still for half a second
 let x=h,v=0,landed=false
 for(let i=0;i<(1000+still)*10;i++){
  const push=x<0?Math.max(0,-k*x-c*v):0
  landed||=x<0
  v+=(push-G)*dt;x+=v*dt
  raw.push(x<0?push/G:landed?0:air)
 }
 const out:Trace=[]
 for(let i=0;(i+1)*200<=raw.length;i++)out.push({ms:i*20,spin:turn,g:exact?raw[i*200]:raw.slice(i*200,(i+1)*200).reduce((a,b)=>a+b)/200})
 return out
}
const phases=[0,4,8,12,16]

// The app while it is open. Counts every event, so one fall that asks twice is seen.
function app(t:Trace,mode:Mode='drop'){
 let m:Motion={};const events:NonNullable<Motion['event']>[]=[]
 for(const s of t){m=detect(m,s,mode);if(m.event)events.push(m.event)}
 return events
}
// The rules of Detector.kt written again, for when Zimma is closed. Falls.kt (a person falling) is a learned model and is not copied here.
function closedApp(t:Trace){
 let last=0,low=0,fall=0,end=0,move=0,impact=0,level=1,still=0,at=0,dropped=false
 const events:{kind:string;ms:number}[]=[]
 for(const {ms:raw,g,speed} of t){
  const ms=raw+1000
  if(ms<=last)continue
  if(last&&ms-last>100){low=0;end=0;still=0}
  last=ms
  if(impact&&ms-impact>10000){impact=0;move=0}
  if(impact){if(speed!==undefined&&speed<5){impact=0;move=0;dropped=false;events.push({kind:'crash',ms:raw});continue}}
  else if(move&&ms-move<5000&&g>4)impact=ms
  else if(speed!==undefined&&speed>25)move=ms
  else if(speed!==undefined&&speed<5)move=0
  if(g<.4){low||=ms;end=0}else if(low){fall=ms-low;end=ms;low=0}
  if(end&&ms-end<=500&&fall>=100&&g>2.5){dropped=true;at=ms;still=0}
  if(!dropped)continue
  if(ms-at>10000){dropped=false;continue}
  if(ms-at<700)continue
  if(!still||Math.abs(g-level)>.12){still=ms;level=g}
  if(ms-still<2000)continue
  dropped=false;events.push({kind:'fall',ms:raw})
 }
 return events
}
const asks=(t:Trace)=>({drop:app(t).length,vehicle:app(t,'vehicle').length,closed:closedApp(t).length})

test('the copy of the closed app rules still matches Detector.kt',()=>{
 const kt=readFileSync(new URL('../modules/zimma-guard/android/src/main/java/pk/zimma/guard/Detector.kt',import.meta.url),'utf8')
 for(const rule of ['ms - last > 100','g < 0.4','ms - fallEnd <= 500 && fall >= 100 && g > 2.5','ms - droppedAt > 10_000','ms - droppedAt < 700','abs(g - level) > 0.12','ms - stillFrom < 2_000','ms - impact > 10_000','ms - moving < 5_000 && g > 4','speed > 25','speed < 5'])assert.ok(kt.includes(rule),rule)
})
const every=(o:Drop,f:(t:Trace)=>void)=>phases.forEach(phase=>f(drop({...o,phase})))
const top=(t:Trace)=>Math.max(...t.map(s=>s.g))

test('stage demo: 50 cm onto a cushion and left still asks, with room to spare',()=>{
 for(const depth of [5,10,20,30,40])every({cm:50,depth},t=>{
  const [first]=app(t);assert.equal(first?.kind,'fall',depth+' cm');assert.ok(first.sensor.freeFallMs>=300)
  assert.equal(closedApp(t).length,1,depth+' cm, closed')
 })
 // How hard the hit is, with a limit of 2.5 g: ordinary cushion, soft cushion, very soft bed.
 for(const [depth,g] of [[5,13],[10,8.5],[20,5],[40,3]])every({cm:50,depth},t=>assert.ok(top(t)>g,depth+' cm gives '+top(t)))
 every({cm:50,depth:10,damp:1},t=>assert.ok(app(t).length)) // no bounce
 every({cm:50,depth:80},t=>assert.deepEqual(asks(t),{drop:0,vehicle:0,closed:0})) // only something that gives way by 80 cm is too soft
})
test('stage demo: the mode must be Drop test. Vehicle, the mode after a restart, asks nothing',()=>
 every({cm:50,depth:10},t=>assert.equal(app(t,'vehicle').length,0)))
test('stage demo: from 20 cm even a soft cushion asks, from 5 cm it does not',()=>{
 every({cm:20,depth:20},t=>assert.ok(app(t).length))
 every({cm:5,depth:10},t=>assert.equal(app(t).length,0))
})
test('MISSED: a phone that spins fast in the air does not look weightless',()=>{
 // With the sensor 6 cm from the middle, 8 radians a second (1.3 turns) is the limit. Drop it flat, without a flick.
 every({cm:50,depth:10,turn:7,damp:1},t=>assert.ok(app(t).length))
 every({cm:50,depth:10,turn:9,damp:1},t=>assert.deepEqual(asks(t),{drop:0,vehicle:0,closed:0}))
})
test('hard floor: asks if the sensor averages, can be missed if it only looks at one moment',()=>{
 every({cm:50,depth:.2},t=>assert.ok(app(t).length))
 const seen=phases.filter(phase=>app(drop({cm:50,depth:.2,exact:true,phase,damp:1})).length).length
 assert.ok(seen<phases.length,'the hit is shorter than the 20 ms between two readings')
 every({cm:50,depth:10,exact:true},t=>assert.ok(app(t).length)) // a cushion is safe either way
})
test('slides off a 75 cm table: asks, also when Zimma is closed',()=>every({cm:75,depth:.2,turn:6},t=>{
 const tip=trace([1,200],[ms=>1-ms/400,200]),all=join(tip,t.slice(25))
 assert.ok(app(all).length);assert.equal(closedApp(all).length,1)
}))
test('dropped and picked up at once: Drop test asks at the hit, closed does not ask',()=>every({cm:75,depth:.2,still:300},t=>{
 const all=join(t,trace([moving(.8,1.3),12000],[1,4000]))
 assert.ok(app(all).length);assert.equal(closedApp(all).length,0)
}))
test('tossed and caught: a soft catch asks nothing. A hard catch asks only in Drop test',()=>{
 const toss=(g:number)=>trace([1,200],[2,160],[.05,400],[g,80],[moving(.8,1.3),12000])
 assert.deepEqual(asks(toss(2.2)),{drop:0,vehicle:0,closed:0})
 assert.deepEqual(asks(toss(3.5)),{drop:1,vehicle:0,closed:0})
})
test('running with the phone in a pocket: no question. Sprinting can set off Drop test',()=>{
 const run=(air:number)=>trace(...Array.from({length:40},()=>[[.25,air],[1.6,40],[3.2,60],[1.5,100]] as [number,number][]).flat(),[1,5000])
 assert.deepEqual(asks(run(80)),{drop:0,vehicle:0,closed:0})
 const sprint=asks(run(120));assert.ok(sprint.drop>0)
 assert.equal(sprint.closed,1) // FALSE ALARM if the runner stops dead and stands still for 2 seconds
 const on=trace(...Array.from({length:40},()=>[[.25,120],[1.6,40],[3.2,60],[1.5,100]] as [number,number][]).flat(),[moving(.8,1.3),11000],[1,3000])
 assert.equal(closedApp(on).length,0) // walks on
})
test('put down hard on a desk: asks nothing',()=>assert.deepEqual(asks(trace([1,300],[.7,120],[4.5,20],[1.4,40],[1,5000])),{drop:0,vehicle:0,closed:0}))
const drive=(...parts:Parameters<typeof trace>)=>{const t=trace([1,3000,40],...parts);return {app:app(t,'vehicle').length,closed:closedApp(t).length}}
const yes={app:1,closed:1},no={app:0,closed:0}
test('speed breaker at 40 km/h: asks nothing, unless the hit is over 4 g and the car then stops',()=>{
 assert.deepEqual(drive([.5,100,40],[2.8,100,38],[1,1000,30],[1,4000,0]),no)
 assert.deepEqual(drive([.5,100,40],[4.5,40,38],[1,12000,35],[1,3000,0]),no)
 assert.deepEqual(drive([.5,100,40],[4.5,40,38],[1,4000,20],[1,3000,0]),yes) // FALSE ALARM: a red light just after it
})
test('hard braking without a hit: asks nothing',()=>assert.deepEqual(drive([1.4,1500,20],[1.4,500,3],[1,5000,0]),no))
test('crash: asks when the car stops within 10 seconds. MISSED if it rolls for longer',()=>{
 assert.deepEqual(drive([8,60,40],[1,9000,15],[1,3000,0]),yes)
 assert.deepEqual(drive([8,60,40],[1,10500,15],[1,3000,0]),no)
})
test('MISSED: a bump over 4 g uses up the 10 seconds of a real crash after it',()=>{
 assert.deepEqual(drive([8,60,40],[1,3000,15],[1,3000,0]),yes)
 assert.deepEqual(drive([4.5,40,40],[1,8000,40],[8,60,40],[1,3000,15],[1,3000,0]),no) // the same crash, 8 s after a pothole
})
test('MISSED: a crash when the speed is not known',()=>{
 const t=trace([1,3000],[8,60],[1,5000]);assert.equal(app(t,'vehicle').length,0);assert.equal(closedApp(t).length,0)
})
test('a pause in the readings: a drop is lost, a crash is not',()=>{
 const t=drop({cm:50,depth:10,damp:1}),cut=t.filter(s=>s.ms<=600||s.ms>=740)
 assert.deepEqual(asks(cut),{drop:0,vehicle:0,closed:0}) // MISSED: the pause is in the air
 const crash=trace([1,3000,40],[8,60,40],[1,3000,15],[1,3000,0])
 for(const [from,to] of [[3100,3400],[3100,5000],[2500,2900]]){
  const holes=crash.filter(s=>s.ms<=from||s.ms>=to)
  assert.equal(app(holes,'vehicle').length,1);assert.equal(closedApp(holes).length,1)
 }
 // A long pause still ends it: the limits of 5 and 10 seconds hold.
 assert.equal(app(crash.map(s=>s.ms>3100?{...s,ms:s.ms+10000}:s),'vehicle').length,0)
 const slow=trace([1,3000,40],[8,60,15],[1,3000,0])
 assert.equal(app(slow,'vehicle').length,1)
 assert.equal(app(slow.map(s=>s.ms>=3000?{...s,ms:s.ms+5000}:s),'vehicle').length,0)
})
test('one-second batches: the time of the reading counts, not when it arrives',()=>{
 // Only the times inside the readings are used, so a batch that comes late changes nothing.
 const t=drop({cm:50,depth:10}).map(s=>({...s,ms:s.ms+3_600_000}))
 let m:Motion={};const found:number[]=[]
 for(let i=0;i<t.length;i+=50)for(const s of t.slice(i,i+50)){m=detect(m,s,'drop');if(m.event)found.push(i/50)}
 assert.equal(found[0],Math.floor(t.findIndex(s=>s.g>2.5)/50))
 // A whole batch lost in the middle of the fall loses the fall.
 assert.equal(app(drop({cm:50,depth:10,damp:1}).filter(s=>s.ms<700||s.ms>=1700)).length,0)
})
test('one reading out of order or twice does not lose a fall or ask again',()=>{
 const t=drop({cm:50,depth:10,damp:1}),i=t.findIndex(s=>s.g<.1)+6
 const swapped=[...t];[swapped[i],swapped[i+1]]=[swapped[i+1],swapped[i]]
 assert.equal(app(swapped).length,1);assert.equal(closedApp(swapped).length,1)
 const plain=app(t).length
 assert.equal(app(t.flatMap(s=>[s,s])).length,plain)
})
test('the clock of the readings jumps: watching goes on, and a jump is never a fall',()=>{
 const t=drop({cm:50,depth:10})
 const back=[...trace([1,1000]).map(s=>({...s,ms:s.ms+9e6})),...t]
 assert.ok(app(back).length)
 assert.equal(closedApp(back).length,0) // MISSED when closed: it waits until the old time is reached. Android's sensor clock should not go back
 const air=t.find(s=>s.g<.1)!.ms+60
 for(const jump of [9e6,-9e6])assert.equal(app(trace([1,200],[.1,60]).concat(trace([4,100],[1,1000]).map(s=>({...s,ms:s.ms+air+jump})))).length,0)
})

async function until(ok:()=>unknown){for(let i=0;i<100;i++){if(ok())return;await new Promise(r=>setTimeout(r,20))}throw Error('Timed out')}
const report=(id:string)=>createReport(id,'fall',{...center,locationAt:new Date().toISOString()})
async function phone(f:(s:Session,srv:Awaited<ReturnType<typeof fake>>)=>Promise<void>){
 const srv=await fake(),s=new Session({deviceId:'d',base:srv.base,welcomed:true,profile:blank,protect:true},async()=>{})
 try{await f(s,srv)}finally{s.stop();await srv.stop()}
}
test('two falls within 30 seconds: one question, one emergency, the first countdown stays',()=>phone(async(s,srv)=>{
 s.start(report('a'));await until(()=>s.data.last);const deadline=s.data.pending!.deadline
 s.start(report('b'));await s.refresh()
 assert.equal(s.data.pending?.body.clientId,'a');assert.ok(Math.abs(s.data.pending!.deadline!-deadline!)<300);assert.equal(srv.list.length,1)
}))
test("a second fall in the 5 seconds after I'm OK is not watched, after that it is",()=>phone(async s=>{
 s.start(report('a'));await until(()=>s.data.last);s.decide('ok');await until(()=>s.idle)
 assert.ok(s.guard()!>0);assert.equal(s.guard(s.rest),0) // MISSED for 5 seconds, on purpose
}))
test('a fall while an emergency is open does not touch it',()=>phone(async(s,srv)=>{
 s.start(report('a'));await until(()=>s.data.last);srv.list[0].status='assigned';await s.poll()
 assert.equal(s.guard(),undefined);s.start(report('b'))
 assert.equal(s.data.pending?.body.clientId,'a');assert.equal(s.data.last?.status,'assigned');assert.equal(srv.list.length,1)
}))
test('the phone clock is set back or forward: protection comes back and the countdown is put right',()=>phone(async(s,srv)=>{
 const now=Date.now
 try{
  s.start(report('a'));await until(()=>s.data.last);await until(()=>s.offset!==undefined)
  for(const jump of [-3_600_000,3_600_000]){
   Date.now=()=>now()+jump;await s.refresh();await until(()=>Math.abs(s.offset!+jump)<300)
   const left=s.data.pending!.deadline!-Date.now();assert.ok(left>5000&&left<=10300,'left '+left)
  }
  Date.now=now;await s.refresh();s.decide('ok');await until(()=>s.idle)
  assert.ok(s.guard()!>0)
  assert.equal(s.guard(now()-3_600_000),0);assert.equal(s.guard(now()+3_600_000),0)
 }finally{Date.now=now}
 assert.equal(srv.list.length,1)
}))
