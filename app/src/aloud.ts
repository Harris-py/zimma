// Spoken updates and vibration, for people who cannot see or cannot watch the screen.
import {useEffect,useRef} from 'react'
import {AccessibilityInfo,Vibration} from 'react-native'
import * as Speech from 'expo-speech'
import type {Lang} from './words'
export {news,wantsVoice} from './spoken'

// English when the phone has no Urdu voice, so it never stays silent without a reason.
export async function speak(text:(lang:Lang)=>string,lang:Lang){
 // TalkBack and VoiceOver already read the screen. Two voices at once help nobody.
 if(await AccessibilityInfo.isScreenReaderEnabled().catch(()=>false))return
 const voices=lang==='ur'?await Speech.getAvailableVoicesAsync().catch(()=>[]):[]
 const use:Lang=voices.some(v=>v.language.toLowerCase().startsWith('ur'))?'ur':'en'
 await Speech.stop().catch(()=>{})
 Speech.speak(text(use),{language:use==='ur'?'ur-PK':'en'})
}
export const buzz={news:[0,400,150,400],ahead:[0,60],here:[0,250,120,250,120,250]}
// Says each new thing once. `on` is false while it is not safe to make noise, or while a voice note records.
export function useAloud(line:{id:string;say:(lang:Lang)=>string}|undefined,on:boolean,lang:Lang,pattern=buzz.news){
 const last=useRef<string>(undefined),latest=useRef(line);latest.current=line
 useEffect(()=>{
  const now=latest.current
  if(!on||!now||last.current===now.id)return
  last.current=now.id
  Vibration.vibrate(pattern)
  speak(now.say,lang).catch(()=>{})
 },[line?.id,on,lang,pattern])
 useEffect(()=>{if(!on)Speech.stop().catch(()=>{})},[on])
 useEffect(()=>()=>{Speech.stop().catch(()=>{});Vibration.cancel()},[])
}
