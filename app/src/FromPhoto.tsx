import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Alert,Image,View} from 'react-native'
import * as Picker from 'expo-image-picker'
import type {Profile} from '../../shared/types'
import {useApp} from './runtime'
import {canRead,forget,readText} from './reader'
import {read,type Reading,type Suggestion} from './report'
import {Button,Field,Hint,T,c,st} from './ui'
const names={allergies:'Allergies',conditions:'Illnesses',medicines:'Medicines',hospitalFileNo:'File number'} as const
// The person answers every line. Nothing is ticked for them, and the picture is thrown away afterwards.
export default function FromPhoto({current,patch,blood,form,waiting}:{waiting:{current:boolean};current:Profile;patch:(p:Partial<Profile>)=>void;blood:ReactNode;form:ReactNode}){
 const {t}=useApp()
 const [uri,pick]=useState<string>(),[result,set]=useState<Reading>(),[busy,wait]=useState(false),[ratio,shape]=useState(1),[edit,change]=useState<string>()
 const [left,keep]=useState<Suggestion[]>([])
 const photo=useRef<string|undefined>(undefined)
 useEffect(()=>{waiting.current=busy||left.length>0;return ()=>{waiting.current=false}},[busy,left,waiting])
 useEffect(()=>()=>{if(photo.current)forget(photo.current);photo.current='closed'},[])
 async function choose(camera:boolean){
  try{
   if(camera&&!(await Picker.requestCameraPermissionsAsync()).granted)return Alert.alert(t('Allow access in phone settings.'))
   const r=await(camera?Picker.launchCameraAsync:Picker.launchImageLibraryAsync)({mediaTypes:['images'],quality:1,exif:false})
   const a=r.assets?.[0]
   if(r.canceled||!a)return
   if(photo.current==='closed')return forget(a.uri)
   if(photo.current)forget(photo.current)
   photo.current=a.uri;pick(a.uri);shape(a.width&&a.height?a.width/a.height:1);set(undefined);keep([]);change(undefined)
   if(!canRead)return
   wait(true)
   const found=read(await readText(a.uri).catch(()=>[]))
   if(photo.current!==a.uri)return
   const has=(f:Suggestion)=>f.field==='hospitalFileNo'?current.hospitalFileNo===f.value:current[f.field].some(x=>x.trim().toLowerCase()===f.value.toLowerCase())
   set(found);keep(found.found.filter(f=>!has(f)));wait(false)
  }catch{wait(false);Alert.alert(t('Unavailable on this phone.'))}
 }
 const f=left[0],next=()=>{keep(left.slice(1));change(undefined)}
 function accept(value:string){
  const v=value.trim()
  if(!v)return
  if(f.field==='hospitalFileNo')patch({hospitalFileNo:v})
  else patch({[f.field]:[...current[f.field].filter(x=>x.trim()),v],noneKnown:current.noneKnown?.filter(x=>x!==f.field)})
  next()
 }
 return <View style={{gap:16}}>
 <T bold>{t('AI reads the report')}</T>
 <Hint>{t('Take or choose a photo of a printed English report. It stays on this phone and is not kept.')}</Hint>
 {!!uri&&<Image source={{uri}} accessibilityLabel={t('Photo')} resizeMode="contain" style={{width:'100%',aspectRatio:Math.max(.7,Math.min(2,ratio)),borderRadius:18,backgroundColor:c.soft}}/>}
 <View style={[st.row,{flexWrap:'wrap'}]}><Button style={{flexGrow:1}} icon="camera" label={t('Take photo')} fill={uri?undefined:c.ink} onPress={()=>choose(true)}/><Button style={{flexGrow:1}} label={t('Choose photo')} onPress={()=>choose(false)}/></View>
 {busy&&<T medium accessibilityLiveRegion="polite">{t('Reading…')}</T>}
 {!!uri&&!canRead&&<T medium>{t('Text reading works only in the installed app. Look at the photo and type below.')}</T>}
 {result&&<>
 {!!result.name&&<T medium>{t('Name on the report: {name}. Is it the right person?',{name:result.name})}</T>}
 {!!result.date&&<T medium>{t('Date on the report: {date}. Is it still correct?',{date:result.date})}</T>}
 {f?<View key={f.field+f.value} style={{gap:12,borderRadius:22,backgroundColor:c.soft,padding:16}}>
 <Hint>{t(names[f.field])} · {t('Is this correct?')}</Hint>
 {edit===undefined?<T bold size={28} accessibilityLiveRegion="polite">{f.value}</T>:<Field label={t(names[f.field])} value={edit} onChangeText={change} autoFocus/>}
 <Hint>{t('The report says: {line}',{line:f.line})}</Hint>
 {edit===undefined?<View style={st.row}><Button style={st.grow} label={t('Yes')} fill={c.raise} onPress={()=>accept(f.value)}/><Button style={st.grow} label={t('Edit')} fill={c.raise} onPress={()=>change(f.value)}/><Button style={st.grow} label={t('No')} fill={c.raise} onPress={next}/></View>
 :<View style={st.row}><Button style={st.grow} label={t('Save')} fill={c.ink} disabled={!edit.trim()} onPress={()=>accept(edit)}/><Button style={st.grow} label={t('Cancel')} fill={c.raise} onPress={()=>change(undefined)}/></View>}
 </View>:!result.found.length&&<T medium>{t('Nothing clear was found. Look at the photo and type below.')}</T>}
 <Hint>{t('We can miss things. Read the photo yourself too.')}</Hint></>}
 {!!uri&&!busy&&<><T medium size={18}>{t('Pick the blood group yourself')}</T>{!!result?.blood&&<Hint>{t('The report says: {line}',{line:result.blood})}</Hint>}{blood}{form}</>}
 </View>
}
