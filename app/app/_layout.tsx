import {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Alert,BackHandler,Linking,Platform,View} from 'react-native'
import {Slot,router} from 'expo-router'
import {useFonts} from 'expo-font'
import {randomUUID} from 'expo-crypto'
import * as Secure from 'expo-secure-store'
import {Session,type Saved} from '../src/session'
import {Context,useRuntime} from '../src/runtime'
import {disk,locationKey,track} from '../src/device'
import {blank,closed,invited} from '../src/domain'
import {testServer} from '../src/api'
import {configure} from '../src/guard'
import {Button,T} from '../src/ui'
import {clearNotes} from '../src/device'
import {clearUploads} from '../src/uploads'
import Welcome from '../src/Welcome'
import {say,ur} from '../src/words'
import EmergencyScreen from '../src/Emergency'

async function load(){
 let data=await disk.read<Saved>()
 if(!data){
  data={deviceId:randomUUID(),welcomed:false,profile:blank,base:process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/,'')??''}
  await disk.write(data)
 }else if(!data.base)data.base=process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/,'')??''
 return new Session(data,d=>disk.write(d))
}
export default function Layout(){
 const [fonts,error]=useFonts({
 Regular:require('@expo-google-fonts/geist/400Regular/Geist_400Regular.ttf'),
 Medium:require('@expo-google-fonts/geist/500Medium/Geist_500Medium.ttf'),
 Bold:require('@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf'),
 Urdu:require('@expo-google-fonts/noto-nastaliq-urdu/500Medium/NotoNastaliqUrdu_500Medium.ttf'),
 UrduBold:require('@expo-google-fonts/noto-nastaliq-urdu/700Bold/NotoNastaliqUrdu_700Bold.ttf')})
 const [session,set]=useState<Session>(),[failed,fail]=useState(false)
 function init(){fail(false);load().then(set).catch(()=>fail(true))}
 useEffect(()=>{init()},[])
 async function erase(){
  try{
   await track(false)
   configure({on:false,busy:false,base:'',deviceId:''})
   session?.stop()
   await Secure.deleteItemAsync(locationKey)
   await disk.write(null)
   set(await load())
  }catch{Alert.alert(say(session?.data.lang)('Could not delete all data. Please try again.'));if(session)session.stopped=false}
 }
 function reset(){
  Alert.alert('Reset saved data?','This removes the card, settings and any unsent request on this phone.',[{text:'Cancel',style:'cancel'},
  {text:'Reset',style:'destructive',onPress:()=>{disk.write(null).then(init).catch(()=>Alert.alert('Could not reset. Please try again.'))}}])
 }
 if(failed)return <View style={{flex:1,padding:24,justifyContent:'center',gap:20}}><T>Cannot read secure storage. Unlock the phone and try again.</T><T>{ur['Cannot read secure storage. Unlock the phone and try again.']}</T><Button label="Retry" onPress={init}/><Button label="Reset saved data" onPress={reset}/></View>
 if(!session||!fonts&&!error)return <ActivityIndicator style={{flex:1}}/>
 return <Root key={session.data.deviceId} s={session} erase={erase}/>
}
// "Connect this phone" on the Add a phone page opens zimma://connect. The person always confirms.
function useInvite(s:Session){
 useEffect(()=>{
  function ask(link?:string|null){
   const base=invited(link),t=say(s.data.lang)
   if(!base||base===s.data.base)return
   // Never move a phone to another server while its emergency is open. If the old address is dead (new Wi-Fi), let the person choose.
   if(s.data.pending&&s.online){Alert.alert(t('Finish the open emergency first.'));return}
   Alert.alert(t('Connect to this Zimma server?'),base+'\n\n'+t('Use a trusted server. It receives your reports and saved card.'),[{text:t('Cancel'),style:'cancel'},{text:t('Connect'),onPress:()=>{
    testServer(base).then(()=>{if(s.data.pending&&s.online)return;s.configure(base);Alert.alert(t('Connected to the server.'))}).catch(()=>Alert.alert(t('Not connected'),t('Cannot reach this server. Use the same Wi-Fi, then scan again.')))
   }}])
  }
  Linking.getInitialURL().then(ask).catch(()=>{})
  const live=Linking.addEventListener('url',e=>ask(e.url))
  return ()=>live.remove()
 },[s])
}
function Root({s,erase}:{s:Session;erase:()=>Promise<void>}){
 const runtime=useRuntime(s,erase)
 useEffect(()=>{s.stopped=false;s.flush();return ()=>s.stop()},[s])
 useInvite(s)
 const pending=!!s.data.pending,started=useRef(false)
 useEffect(()=>{
  const restarted=!started.current
  started.current=true
  if(!pending){clearUploads();if(!restarted)clearNotes().catch(()=>{});return}
  // Return to Home afterwards, and do not let the Back key close the alarm.
  // On a restart Home is already the first screen, and the router may not be ready yet.
  if(!restarted){
   if(router.canDismiss())router.dismissAll()
   router.replace('/')
  }
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(s.data.last&&closed(s.data.last))s.finish();return true})
  return ()=>back.remove()
 },[pending])
 const cover=pending?<EmergencyScreen/>:s.data.welcomed?null:
 <Welcome finish={()=>s.save({welcomed:true})}/>
 const dir=runtime.lang==='ur'?'rtl':'ltr'
 // The router stays mounted underneath so it never loses its place.
 return <Context.Provider value={runtime}>
 <View {...(Platform.OS==='web'?{dir}:{})} style={{flex:1,direction:dir}}>
 <View style={{flex:1,display:cover?'none':'flex'}}><Slot/></View>
 {cover}</View>
 </Context.Provider>
}
