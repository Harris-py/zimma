import {useEffect,useState,type ReactNode} from 'react'
import {View,Alert,Linking} from 'react-native'
import {router} from 'expo-router'
import * as Location from 'expo-location'
import {serverAddress} from '../src/domain'
import {place} from '../src/signals'
import {testServer} from '../src/api'
import {message} from '../src/session'
import {guard} from '../src/guard'
import {canTrack,permissions,task,track} from '../src/device'
import {useApp} from '../src/runtime'
import {wantsVoice} from '../src/aloud'
import {known,type Key} from '../src/words'
import {Button,Page,T,c,Hint,Field,Pick,Row,Toggle,type IconName} from '../src/ui'

export function ServerForm(){
 const {s,t}=useApp()
 const [url,set]=useState(s.data.base),[info,show]=useState(''),[busy,wait]=useState(false)
 async function apply(test:boolean){
  wait(true)
  try{
   const base=serverAddress(url)
   if(test){await testServer(base);show('Connected to the server.')}
   else{s.configure(base);show('Address saved.')}
  }catch(e){show(message(e))}finally{wait(false)}
 }
 return <View style={{gap:12}}>
 <Field plain label={t('Server address')} placeholder="http://192.168.1.10:4200" autoCapitalize="none" autoCorrect={false} keyboardType="url" value={url} onChangeText={v=>{set(v);show('')}}/>
 <Hint>{t('Use a trusted server. It receives your reports and saved card.')}</Hint>
 <Button label={t('Test connection')} disabled={busy} onPress={()=>apply(true)}/>
 <Button label={t('Save and connect')} fill={c.ink} disabled={busy} onPress={()=>apply(false)}/>
 {busy?<Hint>{t('Checking…')}</Hint>:!!info&&<T medium accessibilityLiveRegion="polite">{known(t,info)}</T>}
 </View>
}
function Home(){
 const {s,t}=useApp()
 const [landmark,name]=useState(s.data.home?.landmark??''),[floor,level]=useState(s.data.home?.floor??''),[saved,done]=useState(false)
 const long=place(landmark,floor).length>120
 return <View style={{gap:12}}><Hint>{t('Saved only on this phone. In an emergency you choose when to send it.')}</Hint>
 <Field label={t('Landmark')} placeholder={t('Blue gate beside the pharmacy')} maxLength={120} value={landmark} onChangeText={v=>{name(v);done(false)}}/>
 <Field label={t('Floor')} placeholder={t('2nd floor')} maxLength={40} value={floor} onChangeText={v=>{level(v);done(false)}}/>
 {long&&<Hint color={c.amber}>{t('Keep it under 120 letters.')}</Hint>}
 <Button label={t('Save')} fill={c.ink} disabled={long} onPress={()=>{s.save({home:place(landmark,floor)?{landmark:landmark.trim(),floor:floor.trim()}:undefined}).then(()=>done(!s.storageError))}}/>
 {saved&&<T medium>{t('Saved.')}</T>}</View>
}
export function Delete(){
 const {erase,t}=useApp()
 return <Button label={t('Delete my data on this phone')} onPress={()=>Alert.alert(t('Delete saved data?'),t('This removes your card, device identity, location and settings. Server records stay on the server.'),[{text:t('Keep'),style:'cancel'},{text:t('Delete'),style:'destructive',onPress:erase}])}/>
}
export default function Settings(){
 const {s,t,lang,active,recheck}=useApp()
 const [on,set]=useState(false),[part,open]=useState<string|undefined>(s.data.base?undefined:'server')
 useEffect(()=>{if(canTrack&&active)Location.hasStartedLocationUpdatesAsync(task).then(set).catch(()=>set(false))},[active])
 async function change(v:boolean){
  try{await track(v);if(v)s.allow(0,true);set(await Location.hasStartedLocationUpdatesAsync(task));recheck()}catch(e){Alert.alert(t('Location service'),known(t,message(e)))}
 }
 const row=(id:string,label:Key,icon:IconName,body:ReactNode,detail?:string)=><View><Row icon={icon} label={t(label)} detail={detail} open={part===id} onPress={()=>open(part===id?undefined:id)}/>{part===id&&<View style={{paddingTop:8,paddingBottom:20}}>{body}</View>}</View>
 return <Page title={t('Settings')}>
 <Pick options={[['en','English'],['ur','اردو']] as const} value={lang} change={l=>s.speak(l)}/>
 <View>
 <Row icon="hurt" label={t('Protection')} onPress={()=>router.push('/sensors')}/>
 <View style={{paddingVertical:8}}><Toggle label={t('Speak updates aloud')} value={wantsVoice(s.data)} change={aloud=>{s.save({aloud})}}/><Hint>{t('Also vibrates when something changes. Stops if you say it is not safe to talk.')}</Hint></View>
 {row('home','My home','home',<Home/>,s.data.home&&place(s.data.home.landmark,s.data.home.floor))}
 {row('server','Server','send',<ServerForm/>,t(!s.data.base?'No server set.':s.loading?'Connecting.':!s.online?'Offline.':s.state?.networkOn?'Control room reachable.':'Control room is off.'))}
 {row('allow','Permissions','check',<View style={{gap:14}}>{permissions.map((p,i)=><View key={p.title}><Toggle label={t(p.title)} value={!!s.data.access?.[i]} change={async v=>{try{
 if(!v){if(i===0&&canTrack){await track(false);set(false)}s.allow(i,false);return}
 const result=await p.ask();s.allow(i,result.granted);recheck();if(!result.granted)Alert.alert(t('Off. Check phone settings.'))
 }catch{Alert.alert(t('Unavailable on this phone.'))}}}/><Hint>{t(p.info)}</Hint></View>)}
 <Button label={t('Open phone settings')} onPress={()=>Linking.openSettings().catch(()=>Alert.alert(t('Cannot open settings.')))}/></View>)}
 {row('closed','While the app is closed','clock',<View style={{gap:12}}><Hint>{t(guard?'Protection keeps watching if it is on. See Protection.':'Motion checks stop. A check already received by the server still counts down. Unsent alerts retry when you reopen Zimma.')}</Hint>
 {canTrack?<><Hint>{t('Allow location all the time to save your last position. Android shows a service notification while tracking.')}</Hint><Toggle label={t('Background location')} value={on} change={change}/></>:<Hint>{t('Background location needs a separate Android build. It is off in Expo Go and on iPhone.')}</Hint>}</View>)}
 <Row icon="text" label={t('History')} onPress={()=>router.push('/history')}/>
 </View>
 <Hint>{t('Place names and map data: OpenStreetMap contributors')}</Hint>
 <Delete/>
 </Page>
}
