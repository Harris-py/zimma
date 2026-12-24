import {useState} from 'react'
import {Alert,View,Linking,Pressable} from 'react-native'
import {randomUUID} from 'expo-crypto'
import {useApp} from '../src/runtime'
import {Page,T,st,c,Button,Hint,Icon,Pick,Toggle,Field} from '../src/ui'
import {canMap,permissions} from '../src/device'
import Map from '../src/Map'
import Where from '../src/Where'
import {center,createReport,pin} from '../src/domain'
export default function Other(){
 const {s,fix,recheck,t}=useApp()
 const [custom,choose]=useState(false),[lat,a]=useState(''),[lng,b]=useState('')
 const [note,setNote]=useState(''),[people,count]=useState(1),[who,name]=useState('none')
 const family=s.data.profile.family??[]
 const point=pin(lat,lng)
 function send(){
  if(custom&&!point)return Alert.alert(t('Choose a pin or enter valid coordinates.'))
  s.start(createReport(randomUUID(),'other_person',custom?point:fix,{people,note,...(who==='none'?{}:{forFamily:+who,forFamilyName:family[+who].name})}))
 }
 async function locate(){try{const {granted}=await permissions[0].ask();s.allow(0,granted);if(!granted)await Linking.openSettings();recheck()}catch{Alert.alert(t('Location unavailable.'))}}
 const step=(icon:'minus'|'plus',label:string,by:number)=><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={people+by<1||people+by>99} onPress={()=>count(people+by)} style={{width:56,height:56,borderRadius:28,backgroundColor:c.soft,alignItems:'center',justifyContent:'center',opacity:people+by<1?.4:1}}><Icon name={icon}/></Pressable>
 return <Page title={t('Help someone else')} footer={<Button big label={t('Send for help')} fill={c.red} onPress={send}/>}>
 <T medium color={c.amber}>{t('Stay safe. Do not move the person unless they are in danger.')}</T>
 {!!family.length&&<View style={{gap:8}}><T medium size={18}>{t('Who?')}</T><Pick options={[['none',t('Someone I do not know')],...family.map((f,i)=>[String(i),[f.relation,f.name].filter(Boolean).join(' · ')] as const)]} value={who} change={name}/></View>}
 <Hint>{t(who==='none'?'No medical card is sent. Yours is never sent for another person.':s.data.profile.share?s.data.dirty?'Card still syncing. Help goes without it.':'Their medical card goes with the request.':'Card sharing is off, so no card is sent.')}</Hint>
 <Field label={t('What happened?')} placeholder={t('Say what you see, and a landmark.')} multiline value={note} onChangeText={setNote} maxLength={450}/>
 <View style={[st.row,{minHeight:56}]}><T medium size={18} style={st.grow}>{t('How many people?')}</T>{step('minus',t('Fewer'),-1)}<T bold center size={26} style={{minWidth:36}} accessibilityLiveRegion="polite">{people}</T>{step('plus',t('More people'),1)}</View>
 {!custom&&(fix?<View style={st.row}><Icon name="pin"/><View style={st.grow}><Where at={fix}/></View></View>
 :<><Hint color={c.amber}>{t('No location yet')}</Hint><Button icon="pin" label={t('Use my location')} onPress={locate}/></>)}
 <Toggle label={t('Pin another place')} value={custom} change={choose}/>
 {custom&&<>{canMap&&<Hint>{t('Tap the map to place the pin.')}</Hint>}
 {canMap&&<View style={{borderRadius:22,overflow:'hidden'}}><Map height={260} point={point??fix??center} pick={p=>{a(p.lat.toFixed(6));b(p.lng.toFixed(6))}}/></View>}
 {point&&<Where at={point} pinned/>}
 <Field plain label={t('Latitude')} value={lat} onChangeText={a}/><Field plain label={t('Longitude')} value={lng} onChangeText={b}/></>}
 <Hint>{t('Add photos and a voice note after sending.')}</Hint>
 </Page>
}
