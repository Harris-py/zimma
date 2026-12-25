import type { Emergency } from '../../shared/types'

export type Mode='drop'|'vehicle'
export interface Sample { ms:number; g:number; spin:number; speed?:number }
export interface Motion {
 last?:number; low?:number; fall?:number; fallEnd?:number; lastFall?:number
 peak?:number; spin?:number; moving?:number; speed?:number; impact?:number; hit?:number
 event?:{kind:'fall'|'crash';sensor:NonNullable<Emergency['sensor']>}
}

// Times are milliseconds on a monotonic clock. Never bridge a pause in a drop.
export function detect(previous:Motion, s:Sample,mode:Mode):Motion {
 const {ms,g,spin,speed}=s
 const step=ms-(previous.last??NaN)
 // The same reading twice, or one that arrives late, changes nothing. A bigger step back means the clock was changed: start again.
 if(step<=0&&step>=-100)return previous.event?{last:previous.last}:{...previous,event:undefined}
 // A pause ends a drop. A crash has its own time limits, so a short pause between the hit and the stop must not lose it.
 const m:Motion=previous.event||!(step>0)?{}:step<=100?{...previous}:
  {moving:previous.moving,speed:previous.speed,impact:previous.impact,hit:previous.hit,spin:previous.impact===undefined?undefined:previous.spin}
 m.last=ms
 m.peak=Math.max(m.peak??0,g)
 if(mode==='drop'){
   if(g<0.4){
     m.low??=ms
     m.spin=Math.max(m.spin??0,spin)
     m.fallEnd=undefined
   }else if(m.low!==undefined){
     m.lastFall=ms-m.low
     m.fall=m.lastFall
     m.fallEnd=ms
     m.low=undefined
   }
   if(m.fallEnd!==undefined && ms-m.fallEnd<=500 && (m.fall??0)>=100 && g>2.5){
     m.event={kind:'fall',sensor:{peakG:g,freeFallMs:m.fall!,spin:Math.max(spin,m.spin??0)}}
   }
   if(m.fallEnd!==undefined && ms-m.fallEnd>500)m.spin=0
 }else{
   if(m.impact!==undefined && ms-m.impact>10000){m.impact=undefined;m.moving=undefined}
   if(m.impact!==undefined){
     m.hit=Math.max(m.hit!,g)
     if(ms>m.impact && speed!==undefined && speed>=0 && speed<5){
       m.event={kind:'crash',sensor:{peakG:m.hit,spin:m.spin??0,speedKmh:m.speed,freeFallMs:0}}
     }
   }else if(m.moving!==undefined && ms>m.moving && ms-m.moving<5000 && g>4){
     m.impact=ms;m.hit=g;m.spin=spin
   }else if(speed!==undefined && speed>25){m.moving=ms;m.speed=speed}
   else if(speed!==undefined && speed>=0 && speed<5)m.moving=undefined
 }
 return m
}

// Motion access is independent of camera, location and microphone access.
// A missing or refused gyroscope must not disable accelerometer detection.
interface MotionSensor{
 isAvailableAsync():Promise<boolean>
 requestPermissionsAsync():Promise<{granted:boolean}>
}
export async function motionAllowed(sensor:MotionSensor){
 try{return await sensor.isAvailableAsync()&&(await sensor.requestPermissionsAsync()).granted}
 catch{return false}
}
