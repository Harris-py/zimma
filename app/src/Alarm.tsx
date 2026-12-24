import {useEffect,useRef} from 'react'
import {Vibration} from 'react-native'
import {useAudioPlayer,setAudioModeAsync} from 'expo-audio'
import * as Speech from 'expo-speech'
// `started` is called only after the sound has really moved forward, never because we asked for it.
export default function Alarm({ask,started}:{ask?:boolean;started?:()=>void}){
 const player=useAudioPlayer(require('../assets/alarm.wav'))
 const told=useRef(started);told.current=started
 useEffect(()=>{
   let dead=false,at=-1
   setAudioModeAsync({playsInSilentMode:true,interruptionMode:'mixWithOthers'}).catch(()=>{}).then(()=>{
    if(dead)return
    player.volume=1;player.loop=true;player.play()
   })
   // A phone call or the camera can pause it. Start it again.
   const again=setInterval(()=>{try{
    if(!player.playing){player.play();at=-1;return}
    const now=player.currentTime
    if(at>=0&&now!==at)told.current?.()
    at=now
   }catch{/* already released */}},1000)
   Vibration.vibrate([0,550,250,500,800],true)
   return ()=>{dead=true;clearInterval(again);Vibration.cancel();try{player.pause()}catch{}}
 },[player])
 useEffect(()=>{
  if(!ask)return
  let dead=false,next:ReturnType<typeof setTimeout>,loud:ReturnType<typeof setTimeout>
  const volume=(v:number)=>{try{player.volume=v}catch{/* already released */}}
  async function start(){
   const voices=await Speech.getAvailableVoicesAsync().catch(()=>[])
   const has=(code:string)=>voices.some(v=>v.language.toLowerCase().startsWith(code))
   function speak(){
    if(dead)return
    volume(.25)
    // Many iPhones have no Urdu voice. The Hindi voice says the same words the same way.
    if(has('ur'))Speech.speak('آپ ٹھیک ہیں؟',{language:'ur-PK'})
    else if(has('hi'))Speech.speak('आप ठीक हैं?',{language:'hi-IN'})
    Speech.speak('Are you OK?',{language:'en'})
    loud=setTimeout(()=>volume(1),3500)
    next=setTimeout(speak,8000)
   }
   speak()
  }
  start().catch(()=>volume(1))
  return ()=>{dead=true;clearTimeout(next);clearTimeout(loud);volume(1);Speech.stop().catch(()=>{})}
 },[ask,player])
 return null
}
