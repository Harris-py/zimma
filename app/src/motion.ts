import type { Emergency } from '../../shared/types'

export type Mode='drop'|'vehicle'
export interface Sample { ms:number; g:number; spin:number; speed?:number }
export interface Motion {
 last?:number; low?:number; fall?:number; fallEnd?:number; lastFall?:number
 peak?:number; spin?:number; moving?:number; speed?:number; impact?:number; hit?:number
 event?:{kind:'fall'|'crash';sensor:NonNullable<Emergency['sensor']>}
}

// Times are milliseconds on a monotonic clock. Never bridge a pause in sampling.
export function detect(previous:Motion, s:Sample,mode:Mode):Motion {
 const {ms,g,spin,speed}=s
 if(ms===previous.last)return {...previous,event:undefined} // the same reading delivered twice
 const contiguous=previous.last!==undefined && ms>previous.last && ms-previous.last<=100
 const m:Motion=contiguous&&!previous.event?{...previous}:{}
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
