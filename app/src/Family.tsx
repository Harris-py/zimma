// Somebody in the family asked for help. Shown on Home, on top of everything else there.
import {useState} from 'react'
import {View} from 'react-native'
import type {Loved} from '../../shared/types'
import {dial} from './device'
import {useApp} from './runtime'
import {Button,Hint,Icon,T,c,st,time} from './ui'
import type {Say} from './words'
const demoName=(name:string)=>name.endsWith(' (demo)')?name:name+' (demo)'
export function lovedLine(e:Loved,t:Say){
 if(e.status==='closed')return t('The report is closed. Please call them to check.')
 if(e.status==='to_hospital')return t('They are being taken to hospital.')
 if(e.status==='on_scene')return t('The ambulance crew is with them.')
 return e.unit?t('An ambulance is coming, about {n} min.',{n:e.unit.etaMin}):t('Help was asked for. Control is finding an ambulance.')
}
export default function Family(){
 const {s,t,lang}=useApp(),[hidden,hide]=useState<string[]>([])
 return <>{(s.state?.family??[]).filter(e=>!hidden.includes(e.id)).map(e=>{
  const over=e.status==='closed',name=e.name||t('Someone in your family'),{phone}=e
  return <View key={e.id} accessibilityLiveRegion="assertive" style={{gap:10,borderRadius:24,padding:18,backgroundColor:c.soft,borderWidth:2,borderColor:over?c.line:c.red}}>
  <View style={[st.row,{gap:12}]}><Icon name={over?'check':'hurt'} size={32} color={over?c.green:c.red}/><T bold size={26} style={st.grow}>{t(over?'{name} asked for help':'{name} needs help',{name})}</T></View>
  <T medium size={18}>{lovedLine(e,t)}</T>
  {!!e.place&&<T color={c.muted}>{(lang==='ur'&&e.place.ur)||e.place.en}</T>}
  {!!e.hospital&&<T color={c.muted}>{demoName(e.hospital)}</T>}
  {!s.online&&<Hint color={c.amber}>{t('Offline. Showing the last confirmed update.')}</Hint>}
  <Hint>{(e.demo?t('TEST')+' · ':'')+t('Report {code}',{code:e.code})} · {time(e.at)}</Hint>
  {!!phone&&<Button icon="phone" label={t('Call {name}',{name})} fill={over?c.raise:c.red} onPress={()=>dial(phone,t)}/>}
  {over&&<Button quiet label={t('Close')} onPress={()=>hide(x=>[...x,e.id])}/>}
  </View>})}</>
}
