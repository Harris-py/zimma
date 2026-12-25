import {useEffect,useRef,useState} from 'react'
import {Alert,Image,Modal,View,Linking,Pressable} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {randomUUID} from 'expo-crypto'
import {Camera} from 'expo-camera'
import {useApp} from '../src/runtime'
import {Page,T,st,c,Button,Chips,Hint,Icon,Pick,Field,Row} from '../src/ui'
import {permissions} from '../src/device'
import {Photo} from '../src/Evidence'
import PinPicker from '../src/PinPicker'
import Where from '../src/Where'
import {center,createReport,pin,type Fix,type Upload} from '../src/domain'
import {helperNote,type Happening,type Reach} from '../src/pinning'
import {discard,keep} from '../src/uploads'
const most=3
export default function Other(){
 const {s,fix,recheck,t}=useApp()
 const [picked,choose]=useState<Fix>(),[picking,pick]=useState(false)
 const [note,setNote]=useState(''),[people,count]=useState(1),[who,name]=useState('none')
 const [what,happened]=useState<Happening[]>([]),[shots,setShots]=useState<string[]>([]),[camera,open]=useState(false)
 // Ticked from the helper's own card, on this screen, so they can untick it before anything is sent.
 const [how,reachMe]=useState<Reach[]>(()=>(s.data.profile.support??[]).filter((k):k is Reach=>k!=='confused'))
 const family=s.data.profile.family??[]
 // Open from the start when something in it is already ticked, so nothing is sent unseen.
 const [extra,unfold]=useState(how.length>0)
 const at=picked??fix,left=useRef(shots),sent=useRef(false),[sending,busy]=useState(false);left.current=shots
 useEffect(()=>()=>{if(!sent.current)left.current.forEach(discard)},[])
 async function send(){
  if(sent.current)return
  sent.current=true;busy(true)
  const report=createReport(randomUUID(),'other_person',at,{people,note:helperNote(what,how,note)||undefined,...(who==='none'?{}:{forFamily:+who,forFamilyName:family[+who].name})})
  const uploads:Upload[]=[]
  // Only moves files inside the phone. A photo that cannot be kept never stops the call for help.
  for(const uri of shots){const u:Upload={clientId:randomUUID(),kind:'photo'};try{await keep(uri,u);uploads.push(u)}catch{discard(uri)}}
  s.start({...report,...(uploads.length?{uploads}:{})})
 }
 async function locate(){try{const {granted}=await permissions[0].ask();s.allow(0,granted);if(!granted)await Linking.openSettings();recheck()}catch{Alert.alert(t('Location unavailable.'))}}
 async function shoot(){try{const {granted}=await Camera.requestCameraPermissionsAsync();if(granted)open(true);else Alert.alert(t('Allow access in phone settings.'))}catch{Alert.alert(t('Unavailable on this phone.'))}}
 const step=(icon:'minus'|'plus',label:string,by:number)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={people+by<1||people+by>99} onPress={()=>count(people+by)} style={{width:56,height:56,borderRadius:28,backgroundColor:c.soft,alignItems:'center',justifyContent:'center',opacity:people+by<1?.4:1}}><Icon name={icon}/></Pressable>
 return <Page title={t('Help someone else')} footer={<Button big label={t(sending?'Sending now.':'Send for help')} disabled={sending} fill={c.red} onPress={send}/>}>
 <T medium color={c.amber}>{t('Stay safe. Do not move the person unless they are in danger.')}</T>
 <View style={{gap:10}}><T medium size={18}>{t('What happened?')}</T>
 <Chips options={[['road',t('Road accident'),'car'],['fell',t('Fell'),'down'],['fainted',t('Fainted'),'ill'],['bleeding',t('Bleeding'),'hurt'],['burn',t('Burn'),'fire'],['stuck',t('Trapped'),'trapped']] as const} value={what} change={happened}/>
</View>
 <View style={{gap:10}}><T medium size={18}>{t('Where is the person?')}</T>
 {at?<View style={st.row}><Icon name="pin"/><View style={st.grow}><Where at={at} pinned={!!picked}/></View></View>:<><Hint color={c.amber}>{t('No location yet')}</Hint><Button icon="pin" label={t('Use my location')} onPress={locate}/></>}
 <Button icon="pin" label={t(picked?'Move the pin':'They are somewhere else')} onPress={()=>pick(true)}/>
 {picked&&fix&&<Button quiet label={t('Use my location')} onPress={()=>choose(undefined)}/>}</View>
 <View style={[st.row,{minHeight:56}]}><T medium size={18} style={st.grow}>{t('How many people?')}</T>{step('minus',t('Fewer'),-1)}<T bold center size={26} style={{minWidth:36}} accessibilityLiveRegion="polite">{people}</T>{step('plus',t('More people'),1)}</View>
 <View style={{gap:10}}><T medium size={18}>{t('Photo')}</T>
 <View style={[st.row,{flexWrap:'wrap'}]}>{shots.map((uri,i)=><Pressable key={uri} accessibilityRole="button" accessibilityLabel={t('Remove photo {n}',{n:i+1})} onPress={()=>{discard(uri);setShots(x=>x.filter(y=>y!==uri))}} style={{width:96,height:96,borderRadius:18,overflow:'hidden',backgroundColor:c.raise}}>
 <Image source={{uri}} style={{width:96,height:96}}/><View style={{position:'absolute',right:6,top:6,width:28,height:28,borderRadius:14,backgroundColor:c.paper,alignItems:'center',justifyContent:'center'}}><Icon name="close" size={16}/></View></Pressable>)}
 {shots.length<most&&<Button icon="camera" style={{flexGrow:1,minHeight:shots.length?96:60}} label={t(shots.length?'Another photo':'Take a photo')} onPress={shoot}/>}</View>
 <Hint>{t('You can send without one. Photos follow after the call for help.')}</Hint></View>
 {!!family.length&&<View style={{gap:8}}><T medium size={18}>{t('Who?')}</T><Pick options={[['none',t('Someone I do not know')],...family.map((f,i)=>[String(i),[f.relation,f.name].filter(Boolean).join(' · ')] as const)]} value={who} change={name}/></View>}
 <Hint>{t(who==='none'?'No medical card is sent. Yours is never sent for another person.':s.data.profile.share?s.data.dirty?'Card still syncing. Help goes without it.':'Their medical card goes with the request.':'Card sharing is off, so no card is sent.')}</Hint>
 <View><Row icon="plus" label={t('More details')} detail={t('A note, or how to reach you')} open={extra} onPress={()=>unfold(!extra)}/>
 {extra&&<View style={{gap:20,paddingTop:8}}>
 <Field label={t('Anything else?')} placeholder={t('Say what you see, and a landmark.')} multiline value={note} onChangeText={setNote} maxLength={450}/>
 <View style={{gap:10}}><T medium size={18}>{t('About you, the helper')}</T><Hint>{t('Tick only if it helps. The team will see it, so they reach you the right way.')}</Hint>
 <Chips options={[['deaf',t('I cannot hear')],['no_speech',t('I cannot speak')],['blind',t('I cannot see well')],['wheelchair',t('I cannot get to them')]] as const} value={how} change={reachMe}/></View>
 </View>}</View>
 <Modal visible={camera} animationType="slide" onRequestClose={()=>open(false)}><SafeAreaView style={{flex:1,backgroundColor:c.paper,padding:20,gap:12,justifyContent:'flex-end'}}>
 {camera&&<Photo kind="photo" auto={false} quiet tall finish={uri=>{open(false);if(uri)setShots(x=>[...x,uri]);else Alert.alert(t('Unavailable on this phone.'))}}/>}
 <Button label={t('Cancel')} onPress={()=>open(false)}/></SafeAreaView></Modal>
 {picking&&<PinPicker start={at??center} me={fix} close={()=>pick(false)} done={p=>{choose(pin(p.lat.toFixed(6),p.lng.toFixed(6)));pick(false)}}/>}
 </Page>
}
