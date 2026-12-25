// While help is not sent yet: one step at a time to get it out, and phones nearby that can carry it.
import {useEffect,useState} from 'react'
import {View} from 'react-native'
import {useApp} from './runtime'
import {allowNear} from './device'
import {guard,nextStep,type Links,type Relayed,type Step,type Way} from './guard'
import type {Key} from './words'
import {Button,Hint,T,c} from './ui'
const steps:Record<Step,{text:Key;button?:Key;open?:Way}>={
 airplane:{text:'Airplane mode is on. Turn it off.',button:'Open airplane mode',open:'airplane'},
 internet:{text:'Turn on Wi-Fi or mobile data.',button:'Turn on internet',open:'internet'},
 allow:{text:'A Zimma phone nearby can carry your request. Allow Bluetooth.',button:'Allow'},
 bluetooth:{text:'A Zimma phone nearby can carry your request. Turn on Bluetooth.',button:'Turn on Bluetooth',open:'bluetooth'},
 near:{text:'Looking for a Zimma phone nearby to carry your request.'},
 nowhere:{text:'Connected, but the server does not answer.'}}
export function Connect({told}:{told?:(way:Relayed)=>void}){
 const {s,t}=useApp(),p=s.data.pending,id=p?.body.clientId,wanted=!!p&&!p.id&&p.action!=='ok'
 const [links,set]=useState<Links>(),[way,go]=useState<Relayed>('off')
 useEffect(()=>{
  if(!guard||!id||!wanted)return
  const g=guard
  const look=()=>{try{
   set(g.links())
   // From now on the server may already have it, so "cancel" must ask the server first.
   if(g.relay(id,JSON.stringify(s.data.pending!.body))&&!s.data.pending!.attempted)s.update({attempted:true})
   const now=g.relayed(id)
   go(now);told?.(now)
  }catch{/* the normal sending goes on */}}
  look()
  const timer=setInterval(look,1500)
  return ()=>clearInterval(timer)
 },[id,wanted,s,told])
 if(!guard||!links||!wanted)return null
 const step=steps[nextStep(links)],good=way==='carried'||way==='delivered'
 return <View style={{gap:10,padding:16,borderRadius:16,backgroundColor:c.soft}}>
 <T medium size={19} color={good?c.green:c.ink} accessibilityLiveRegion="polite">{t(way==='delivered'?'A phone nearby brought your request to the control room.':way==='carried'?'A phone nearby has your request. It sends it as soon as it has internet.':step.text)}</T>
 {good?<Hint>{t('Nobody can read it on that phone.')}</Hint>
 :step.button&&<Button fill="white" color={c.ink} label={t(step.button)} onPress={()=>{if(step.open)guard?.connect(step.open);else allowNear().catch(()=>{})}}/>}
 </View>
}
