import {useEffect,useRef,useState} from 'react'
import {Alert,AppState,Image,Modal,Pressable,View} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {Camera,CameraView} from 'expo-camera'
import {randomUUID} from 'expo-crypto'
import {getRecordingPermissionsAsync,requestRecordingPermissionsAsync,RecordingPresets,setAudioModeAsync,useAudioPlayer,useAudioPlayerStatus,useAudioRecorder} from 'expo-audio'
import type {Media} from '../../shared/types'
import {useApp} from './runtime'
import type {Upload} from './domain'
import {discard,keep,present,uriOf} from './uploads'
import type {Key} from './words'
import {Button,Icon,T,c,st,Hint,type IconName} from './ui'
import Flag from './Flag'

type Kind=Media['kind']
const names:Record<Kind,Key>={photo:'Photo',photo_back:'Back photo',photo_front:'Front photo',voice:'Voice note'}
type Transfer=Upload&{uri:string;progress:number;error?:Key;media?:string;fresh?:boolean}

export function Photo({kind,auto,quiet,tall,finish}:{kind:Kind;auto:boolean;quiet:boolean;tall?:boolean;finish:(uri?:string)=>void}){
 const ref=useRef<CameraView>(null),busy=useRef(false),alive=useRef(true)
 const {t}=useApp()
 const [ready,set]=useState(false),limit=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 const done=useRef(finish);done.current=finish
 useEffect(()=>{
  alive.current=true
  const t=ready?undefined:setTimeout(()=>done.current(),12000)
  return ()=>{alive.current=false;clearTimeout(t)}
 },[ready])
 useEffect(()=>()=>clearTimeout(limit.current),[])
 async function take(){
  if(busy.current||AppState.currentState!=='active')return
  busy.current=true
  // The picture is already being taken, so give a slow phone time to save it.
  limit.current=setTimeout(()=>{if(alive.current)done.current()},20000)
  try{
   const photo=await ref.current?.takePictureAsync({quality:.58,shutterSound:!quiet})
   if(alive.current)done.current(photo?.uri)
   else if(photo)discard(photo.uri)
  }catch{if(alive.current)done.current()}
 }
 return <>
 <CameraView ref={ref} style={{...(tall?{flex:1}:{height:auto?120:320}),borderRadius:20,overflow:'hidden'}} facing={kind==='photo_front'?'front':'back'} onCameraReady={()=>{set(true);if(auto)take()}} onMountError={()=>done.current()}/>
 {!auto&&<Button label={t('Take photo')} icon="camera" disabled={!ready} big={tall} fill={c.ink} onPress={take}/>}
 </>
}
function Voice({finish}:{finish:(uri?:string)=>void}){
 const done=useRef(finish);done.current=finish
 const [seconds,set]=useState(10)
 const rec=useAudioRecorder(RecordingPresets.HIGH_QUALITY)
 const {record:quiet,t}=useApp()
 useEffect(()=>{
  let dead=false,t:ReturnType<typeof setTimeout>,tick:ReturnType<typeof setInterval>,started=false,uri:string|null=null
  quiet(true) // the alarm must not drown the voice
  async function record(){
   try{
    await setAudioModeAsync({allowsRecording:true,playsInSilentMode:true})
    if(dead)return
    await rec.prepareToRecordAsync()
    if(dead)return
    if(AppState.currentState!=='active'){done.current();return}
    uri=rec.uri
    rec.record();started=true
    tick=setInterval(()=>set(n=>Math.max(0,n-1)),1000)
    t=setTimeout(async()=>{
      try{
       await rec.stop();started=false
       uri=rec.uri??uri
       if(!dead)done.current(uri??undefined)
       else if(uri)discard(uri)
      }catch{if(!dead)done.current()}
    },10000)
   }catch{if(!dead)done.current()}
  }
  record()
  return ()=>{
   dead=true;clearInterval(tick);clearTimeout(t)
   if(started){
    try{rec.stop().catch(()=>{}).then(()=>{if(uri)discard(uri)})}catch{if(uri)discard(uri)}
   }
   setAudioModeAsync({allowsRecording:false,playsInSilentMode:true,interruptionMode:'mixWithOthers'}).catch(()=>{}).then(()=>quiet(false))
  }
 },[rec,quiet])
 return <T medium accessibilityLiveRegion="polite">{t('Recording · {n} s',{n:seconds})}</T>
}

// A photo you can open or a voice note you can play. The flag is drawn over the picture on screen, never into the file.
function Tile({kind,uri,note,progress,fresh,open}:{kind:Kind;uri:string;note:string;progress?:number;fresh?:boolean;open:()=>void}){
 const {t}=useApp()
 return <View style={{width:96,gap:4}}><Pressable accessibilityRole="button" accessibilityLabel={t(names[kind])+'. '+note+'. '+t('Open')} onPress={open} style={{width:96,height:96,borderRadius:18,overflow:'hidden',backgroundColor:c.raise,alignItems:'center',justifyContent:'center'}}>
 <Image source={{uri}} style={{position:'absolute',width:96,height:96}}/>
 {fresh&&<Flag size={64} drop/>}
 {progress!==undefined&&<View style={{position:'absolute',left:0,right:0,bottom:0,height:5,backgroundColor:'rgba(255,255,255,.35)'}}><View style={{height:5,width:`${progress}%`,backgroundColor:'white'}}/></View>}
 </Pressable><T size={13} center color={c.muted}>{note}</T></View>
}
function Voice10({uri,note,quiet}:{uri:string;note:string;quiet:boolean}){
 const {t}=useApp()
 const player=useAudioPlayer({uri}),{playing,currentTime,duration,didJustFinish}=useAudioPlayerStatus(player)
 useEffect(()=>{if(didJustFinish){player.pause();player.seekTo(0).catch(()=>{})}},[didJustFinish,player])
 useEffect(()=>{if(quiet)try{player.pause()}catch{/* released */}},[quiet,player])
 const part=duration?Math.min(1,currentTime/duration):0
 return <View style={{width:148,gap:4}}><Pressable accessibilityRole="button" disabled={quiet} accessibilityState={{disabled:quiet}} accessibilityLabel={t('Voice note')+'. '+note+'. '+t(playing?'Pause':'Play')} onPress={()=>{if(playing)player.pause();else player.play()}}
  style={[st.row,{height:96,borderRadius:18,backgroundColor:c.soft,paddingHorizontal:14,opacity:quiet?.45:1}]}>
 <Icon name={playing?'pause':'play'} size={28}/>
 <View style={[st.row,{gap:3,flex:1}]}>{[14,26,38,22,44,30,18,34,24,12].map((h,i)=><View key={i} style={{flex:1,height:h,borderRadius:3,backgroundColor:i/10<part?c.ink:'#55525a'}}/>)}</View>
 </Pressable><T size={13} center color={c.muted}>{note}</T></View>
}
// Stays mounted while help is on its way, so uploads never stop. `full` also shows the files, and the buttons until
// something is sent. `again` keeps the buttons, for one more photo.
export default function Evidence({id,other,full,again,paused,ringing,quiet}:{id:string;other:boolean;full:boolean;again:boolean;paused:boolean;ringing:boolean;quiet:boolean}){
 const {s,active,t}=useApp()
 const [jobs,queue]=useState<Kind[]>([]),[plan,setPlan]=useState<Kind[]>([]),[missed,miss]=useState<Kind[]>([])
 const [wait,setWait]=useState(0),[auto,setAuto]=useState(false)
 const [files,setFiles]=useState<Transfer[]>(()=>(s.data.pending?.uploads??[]).filter(present).map(u=>({...u,uri:uriOf(u),progress:0})))
 const [problem,show]=useState(''),[large,enlarge]=useState<string>()
 const resources=useRef(new Map<string,XMLHttpRequest>())
 const alive=useRef(true)
 useEffect(()=>{
  alive.current=true
  files.forEach(upload) // left over from before a restart
  // Files stay until the server has them or the emergency is over.
  return ()=>{alive.current=false;resources.current.forEach(xhr=>xhr.abort())}
 },[])
 useEffect(()=>{
  if(!paused)return
  if(jobs.length){queue([]);setWait(0);if(ringing)show(t('Stopped because the phone was ringing.'))}
  enlarge(undefined)
 },[paused])
 useEffect(()=>{
  if(!active){queue([]);setWait(0);return}
  if(other||s.data.pending?.offered)return
  let dead=false
  async function prepare(){
   const permitted:Kind[]=[]
   if(s.data.access?.[2]&&(await Camera.getCameraPermissionsAsync()).granted)permitted.push('photo_back','photo_front')
   if(s.data.access?.[3]&&(await getRecordingPermissionsAsync()).granted)permitted.push('voice')
   if(dead||AppState.currentState!=='active')return
   s.update({offered:true})
   if(permitted.length){queue(permitted);setPlan(permitted);setWait(5);setAuto(true)}
  }
  prepare().catch(()=>show(t('Check camera and microphone access.')))
  return ()=>{dead=true}
 },[active,id,s,other])
 useEffect(()=>{
  if(!wait)return
  const t=setTimeout(()=>setWait(wait-1),1000)
  return ()=>clearTimeout(t)
 },[wait])
 function upload(file:Transfer){
  const {uri,kind,clientId}=file
  const xhr=new XMLHttpRequest()
  resources.current.set(uri,xhr)
  const patch=(v:Partial<Transfer>)=>{if(alive.current)setFiles(xs=>xs.map(x=>x.uri===uri?{...x,...v}:x))}
  patch({error:undefined,progress:0})
  async function submit(){
   const token=await s.api.login()
   if(!alive.current)return
   const form=new FormData()
   form.append('kind',kind)
   form.append('clientId',clientId) // same on every try, so nothing is stored twice
   if(kind==='voice')form.append('seconds','10')
   form.append('file',{uri,name:kind==='voice'?'voice.m4a':'photo.jpg',type:kind==='voice'?'audio/mp4':'image/jpeg'} as unknown as Blob)
   xhr.open('POST',s.api.base+'/api/emergencies/'+encodeURIComponent(id)+'/media')
   xhr.timeout=30000
   xhr.setRequestHeader('Authorization','Bearer '+token)
   xhr.upload.onprogress=e=>{if(e.total)patch({progress:Math.min(99,Math.round(e.loaded/e.total*100))})}
   xhr.onerror=xhr.ontimeout=()=>patch({error:'Upload interrupted.'})
   xhr.onload=()=>{
     if(xhr.status===401)s.api.token=''
     try{
      const media=xhr.status>=200&&xhr.status<300&&JSON.parse(xhr.responseText).id
      if(typeof media==='string'){
       patch({media,progress:100});discard(uri);resources.current.delete(uri);waiting(xs=>xs.filter(x=>x.clientId!==clientId));s.refresh();return
      }
     }catch{}
     patch({error:xhr.status===413?'Too large. Take another photo.':'Upload failed.'})
   }
   xhr.send(form)
  }
  submit().catch(()=>patch({error:'Cannot upload. Check connection.'}))
 }
 function waiting(change:(xs:Upload[])=>Upload[]){s.update({uploads:change(s.data.pending?.uploads??[])})}
 async function send(uri:string,kind:Kind){
  const u:Upload={clientId:randomUUID(),kind}
  let path=uri
  try{await keep(uri,u);path=uriOf(u);waiting(xs=>[...xs,u])}catch{/* still send it from where it is */}
  if(!alive.current)return
  const file={...u,uri:path,progress:0,fresh:true}
  setFiles(xs=>[...xs,file]);upload(file)
 }
 function finish(uri?:string){
  if(!alive.current||AppState.currentState!=='active'){if(uri)discard(uri);return}
  if(uri)send(uri,jobs[0])
  else{miss(xs=>[...xs,jobs[0]]);show(t('{name} unavailable. Try again.',{name:t(names[jobs[0]])}))}
  queue(jobs.slice(1))
 }
 async function manual(kind:Kind){
  try{
   const permission=kind==='voice'?await requestRecordingPermissionsAsync():await Camera.requestCameraPermissionsAsync()
   if(!permission.granted)return Alert.alert(t('Allow access in phone settings.'))
   show('');setAuto(false);queue([kind])
  }catch{show(t('Unavailable on this phone.'))}
 }
 const job=paused?undefined:jobs[0]
 const link=(media:string)=>s.api.base+'/api/media/'+encodeURIComponent(media)+'?token='+encodeURIComponent(s.api.token)
 const mine=new Set(files.map(f=>f.media)),older=(s.data.last?.media??[]).filter(m=>!mine.has(m.id))
 const tiles=[...older.map(m=>({key:m.id,kind:m.kind,uri:link(m.id),note:t('Received'),progress:undefined,fresh:false})),
  ...files.map(f=>({key:f.clientId,kind:f.kind,uri:f.media?link(f.media):f.uri,note:f.error?t(f.error):f.media?t('Received'):f.progress+'%',progress:f.media?undefined:f.progress,fresh:!!f.fresh}))]
 const failed=files.filter(f=>f.error)
 // A lost connection is tried again by itself. The person has other things to do.
 const lost=failed.filter(f=>f.error==='Upload interrupted.'||f.error==='Cannot upload. Check connection.')
 useEffect(()=>{
  if(!active||!s.online||!lost.length)return
  const timer=setTimeout(()=>lost.forEach(upload),8000)
  return ()=>clearTimeout(timer)
 },[active,s.online,lost.map(f=>f.clientId).join()])
 const action=(kind:Kind,icon:IconName)=><Pressable key={kind} accessibilityRole="button" accessibilityLabel={t(kind==='voice'?'Record 10 s':names[kind])} onPress={()=>manual(kind)} style={({pressed})=>({flex:1,minWidth:96,minHeight:84,borderRadius:20,backgroundColor:c.soft,alignItems:'center',justifyContent:'center',gap:8,padding:8,opacity:pressed?.6:1})}>
  <Icon name={icon} size={28}/><T medium center size={14}>{t(kind==='voice'?'Record 10 s':names[kind])}</T></Pressable>
 if(!full&&!job)return null
 return <View style={{gap:12}}>
 {active&&job?<View style={{gap:10,borderRadius:22,backgroundColor:c.soft,padding:14}}>
 <View style={st.row}><View style={st.grow}>{wait>0?<T medium>{t('Sharing in {n} s',{n:wait})}</T>:job==='voice'?<Voice finish={finish}/>:<T medium>{t(names[job])}</T>}</View>
 <Button label={t('Skip')} fill={c.raise} onPress={()=>{queue([]);setWait(0)}}/></View>
 {auto&&plan.length>1&&<View style={[st.row,{gap:14,flexWrap:'wrap'}]}>{plan.map(k=>{const failed=missed.includes(k),done=!failed&&!jobs.includes(k),now=!wait&&k===job,tone=failed?c.amber:done?c.green:now?c.ink:c.muted;return <View key={k} accessible accessibilityLabel={t(names[k])+', '+t(failed?'not taken':done?'done':'waiting')} style={[st.row,{gap:6}]}><Icon name={failed?'close':done?'check':k==='voice'?'mic':k==='photo_front'?'face':'camera'} size={18} color={tone}/><T size={15} medium={now} color={tone}>{t(names[k])}</T></View>})}</View>}
 {!wait&&job!=='voice'&&<Photo key={job} kind={job} auto={auto} quiet={quiet} finish={finish}/>}
 </View>:(again||other||!tiles.length||missed.length>0)&&<View style={{gap:8}}>{!other&&<T medium>{t('Show the crew what happened')}</T>}<View style={[st.row,{flexWrap:'wrap'}]}>{other?action('photo','camera'):<>{action('photo_back','camera')}{action('photo_front','face')}</>}{action('voice','mic')}</View></View>}
 {full&&<>
 {!!problem&&<Hint color={c.amber}>{problem}</Hint>}
 {!!tiles.length&&<View style={[st.row,{flexWrap:'wrap',alignItems:'flex-start'}]}>{tiles.map(({key,...x})=>x.kind==='voice'?<Voice10 key={key} uri={x.uri} note={x.note} quiet={quiet}/>:<Tile key={key} {...x} open={()=>enlarge(x.uri)}/>)}</View>}
 {failed.map(f=><Button key={f.clientId} label={t('Retry')+' · '+t(names[f.kind])} onPress={()=>upload(f)}/>)}
 </>}
 <Modal visible={!!large} animationType="fade" onRequestClose={()=>enlarge(undefined)}><SafeAreaView style={{flex:1,backgroundColor:'black',padding:16,gap:16}}>
 <Image accessibilityLabel={t('Photo')} source={{uri:large}} resizeMode="contain" style={{flex:1}}/>
 <Button label={t('Close')} fill={c.shade} onPress={()=>enlarge(undefined)}/></SafeAreaView></Modal>
 </View>
}
