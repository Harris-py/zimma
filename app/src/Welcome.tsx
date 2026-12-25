import {useState} from 'react'
import {View,Alert} from 'react-native'
import {permissions} from './device'
import {Button,Page,T,c,st,Icon} from './ui'
import {useApp} from './runtime'

export default function Welcome({finish}:{finish:()=>void}){
 const {s,recheck,t}=useApp()
 const [step,set]=useState(-1),[busy,wait]=useState(false)
 const item=permissions[step]
 function next(){if(step===permissions.length-1)finish();else set(step+1)}
 async function allow(){
  wait(true)
  try{const {granted}=await item.ask();s.allow(step,granted);if(!granted)Alert.alert(t('Access off'),t('You can allow access later in phone settings.'))}
  catch{Alert.alert(t('Unavailable'),t('You can continue without this feature.'))}
  if(!step)recheck()
  wait(false);next()
 }
 if(!item)return <Page footer={<>
 <Button big label="English" fill={c.ink} onPress={()=>{s.speak('en');next()}}/>
 <Button big label="اردو" fill={c.ink} onPress={()=>{s.speak('ur');next()}}/></>}>
 <View style={{flex:1,justifyContent:'center',gap:14}}><T bold size={52}>Zimma</T><T size={24} color={c.muted}>Choose your language</T><T size={26} color={c.muted}>اپنی زبان چنیں</T></View></Page>
 return <Page back={()=>set(step-1)} footer={<><Button big label={t('Allow access')} fill={c.ink} onPress={allow} disabled={busy}/><Button quiet label={t('Skip')} onPress={next} disabled={busy}/></>}>
 <View accessible accessibilityLabel={t('Step {n} of {all}',{n:step+1,all:permissions.length})} style={[st.row,{gap:6,paddingTop:12}]}>{permissions.map((v,i)=><View key={v.title} style={{flex:1,height:4,borderRadius:2,backgroundColor:i<=step?c.red:c.line}}/>)}</View>
 <View style={{flex:1,justifyContent:'center',gap:16}}>
 <Icon name={item.icon} size={64}/>
 <T bold size={42} accessibilityRole="header">{t(item.title)}</T>
 <T size={19} color={c.muted}>{t(item.info)}</T></View>
 <T center color={c.muted} size={14}>{t('Demo only. Use sample details.')}</T>
 </Page>
}
