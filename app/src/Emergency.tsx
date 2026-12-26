import {Connect} from './Connect'
import {guard,type Relayed} from './guard'
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {Alert,Animated,BackHandler,Share,ScrollView,StyleSheet,View,useWindowDimensions} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {StatusBar} from 'expo-status-bar'
import {useKeepAwake} from 'expo-keep-awake'
import type {Emergency,YesNo} from '../../shared/types'
import {useApp} from './runtime'
import {message} from './session'
import {randomUUID} from 'expo-crypto'
import {createReport,seconds,smsText,closed,unknownPlace} from './domain'
import {dial,directions,textTo} from './device'
import {cards,choices,dangers,ending,nextCard,nextQuestion,place,questions,ringing,silent,times,track,type Stage} from './signals'
import {known,say,type Key} from './words'
import {helperCard} from './medical'
import Helper from './Helper'
import {news as spoken,useAloud,wantsVoice} from './aloud'
import Where,{usePlace} from './Where'
import {Button,Chips,Field,Hint,Icon,Page,Pick,Pulse,Row,T,c,st,time,useLoop,type IconName} from './ui'
import {ServerForm} from '../app/settings'
import Alarm from './Alarm'
import Evidence from './Evidence'
import FindThem from './FindThem'
import Map from './Map'

function Answers<K extends YesNo>({keys,choose}:{keys:readonly K[];choose:(k:K)=>void}){
 const {t}=useApp()
 return <View style={[st.row,{flexWrap:'wrap'}]}>{keys.map(k=><Button key={k} big={k!=='unsure'} label={t(choices[k])} fill={k==='unsure'?undefined:c.ink} onPress={()=>choose(k)} style={k==='unsure'?{width:'100%'}:{flexGrow:1,minWidth:120}}/>)}</View>
}
const look:Record<Stage,[Key,IconName]>={sent:['Sent','send'],seen:['Seen','eye'],ambulance:['Ambulance','ambulance'],hospital:['Hospital','hospital']}
function Track({e,brought}:{e?:Emergency;brought?:boolean}){
 const {t}=useApp(),steps=track(e).map(x=>brought&&x.id==='sent'?{...x,done:true}:x),next=steps.findIndex(x=>!x.done)
 return <View><View style={{position:'absolute',top:21,start:'12.5%',width:'75%',flexDirection:'row'}}>{steps.slice(1).map(x=><View key={x.id} style={{flex:1,height:3,backgroundColor:x.done?c.ink:c.line}}/>)}</View>
 <View style={{flexDirection:'row'}}>{steps.map(({id,done,at},i)=><View key={id} accessible accessibilityLabel={t(look[id][0])+', '+(at?time(at):t(done?'done':'waiting'))} style={{flex:1,alignItems:'center',gap:2}}>
 <View style={{width:44,height:44,alignItems:'center',justifyContent:'center'}}>{!!e&&i===next&&<Pulse size={44} color={c.moving}/>}
 <View style={{width:44,height:44,borderRadius:22,alignItems:'center',justifyContent:'center',backgroundColor:done?c.ink:c.paper,borderWidth:done?0:2,borderColor:i===next?c.red:c.line}}><Icon name={look[id][1]} size={21} color={done?c.paper:i===next?c.red:c.edge}/></View></View>
 <T size={13} medium={done} center color={done?c.ink:c.muted} maxFontSizeMultiplier={1.15}>{t(look[id][0])}</T>{!!at&&<T size={12} center color={c.muted} maxFontSizeMultiplier={1.15}>{time(at)}</T>}</View>)}</View></View>
}
// Loud and bright so the crew can find the phone. The light changes less than once a second.
function RingScreen({until}:{until:string}){
 const {s,active,recording,t}=useApp()
 const v=useLoop(1300,.5),{height,fontScale}=useWindowDimensions(),compact=height<660||fontScale>1.3
 return <View accessibilityViewIsModal style={[StyleSheet.absoluteFill,{backgroundColor:c.paper}]}>
 <StatusBar style="light"/>
 {active&&!recording&&<Alarm started={()=>s.heard(until)}/>}
 <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,{backgroundColor:'white',opacity:v.interpolate({inputRange:[0,.5,1],outputRange:[0,1,0]})}]}/>
 <SafeAreaView style={st.grow}><ScrollView contentContainerStyle={{flexGrow:1,padding:compact?12:20,justifyContent:'center'}}>
 <View style={{backgroundColor:c.paper,borderRadius:32,padding:compact?16:24,gap:compact?10:18}}>
 {fontScale<=1.3&&<Icon name="ambulance" color="white" size={compact?40:56}/>}
 <T bold maxFontSizeMultiplier={1.3} size={compact?28:36} color="white" accessibilityLiveRegion="assertive">{t('Ambulance is looking for you')}</T>
 {fontScale<=1.3&&<T color={c.dim}>{t('Your phone is ringing so they can find you.')}</T>}
 <Button big label={t('Stop')} fill={c.ink} onPress={()=>s.stopRing(until,false)}/>
 <Button label={t('Stay silent')} icon="mute" fill={c.shade} onPress={()=>s.stopRing(until,true)}/>
 {fontScale>1.3&&<T color={c.dim}>{t('Your phone is ringing so they can find you.')}</T>}
 <T size={15} color={c.dim}>{t('Not safe to make noise? Tap Stay silent. The crew will be told.')}</T>
 </View></ScrollView></SafeAreaView></View>
}
type Text=[string,(v:string)=>void]
// The words live in the screen above, so a question from control never wipes a half-written place.
function Place({draft:[landmark,name],storey:[floor,level]}:{draft:Text;storey:Text}){
 const {s,t}=useApp(),p=s.data.pending!,home=s.data.home
 const value=place(landmark,floor)
 return <View style={{gap:12}}>
 <Hint>{t('The crew can see this.')}</Hint>
 {home&&!!place(home.landmark,home.floor)&&<Button icon="home" label={t('Use my home')} onPress={()=>{name(home.landmark);level(home.floor)}}/>}
 <Field label={t('Landmark')} placeholder={t('Blue gate beside the pharmacy')} maxLength={120} value={landmark} onChangeText={name}/>
 <Field label={t('Floor')} placeholder={t('2nd floor')} maxLength={40} value={floor} onChangeText={level}/>
 {value.length>120&&<Hint color={c.amber}>{t('Keep it under 120 letters.')}</Hint>}
 <Button label={t('Send')} fill={c.ink} disabled={!value||value.length>120} onPress={()=>s.describe(value)}/>
 {p.landmark&&<View accessibilityLiveRegion="polite"><T medium>{p.landmark.value}</T><Hint color={p.landmark.state==='sent'?c.muted:c.amber}>{t(p.landmark.state==='sent'?'Received':p.landmark.state==='lost'?'This server did not take it. Tell control when they call.':'Waiting to send.')}</Hint></View>}
 </View>
}
function Condition({e}:{e:Emergency}){
 const {s,t}=useApp(),given=s.data.pending?.given
 return <View style={{gap:18}}>{questions.map(q=>{
  const mine=given?.[q.id],value=mine&&!mine.state?mine.value:e.answers?.[q.id]??mine?.value
  return <View key={q.id} style={{gap:8}}><T medium>{t(q.text)}</T><View style={[st.row,{gap:8,flexWrap:'wrap'}]}>{(['yes','no','unsure'] as const).map(k=><Button key={k} label={t(choices[k])} fill={value===k?c.ink:undefined} style={{flexGrow:1}} onPress={()=>s.answer(q.id,k)}/>)}</View></View>})}
 </View>
}
const numbers=[['1122','Ambulance 1122'],['15','Police 15'],['16','Fire 16'],['130','Motorway 130']] as const
const titles:Partial<Record<Emergency['status'],Key>>={assigned:'An ambulance is coming',on_scene:'The crew has arrived',to_hospital:'Going to hospital',open:'Help is asked for'}
function Language(){
 const {s,lang}=useApp()
 return <Pick options={[['en','English'],['ur','اردو']] as const} value={lang} change={l=>s.speak(l)}/>
}
// Two taps, because someone may be hiding.
function Quiet(){
 const {s,t}=useApp(),[sure,ask]=useState(false),large=useWindowDimensions().fontScale>1.35
 return <View style={{gap:8}}><View style={[st.row,{gap:8}]}><Icon name="mute" size={20}/><T medium size={16} style={st.grow}>{t(sure?'The crew can make this phone ring. Is it safe?':'Phone is staying silent.')}</T></View>
 {sure?<View style={[!large&&st.row,{gap:8}]}><View style={!large&&st.grow}><Button label={t('Stay silent')} fill={c.ink} onPress={()=>ask(false)}/></View><View style={!large&&st.grow}><Button quiet label={t('Turn sound on')} onPress={()=>s.soundOn()}/></View></View>
  :<Button quiet label={t('Turn sound back on')} onPress={()=>ask(true)}/>}</View>
}
function Live({e,sound}:{e:Emergency;sound:ReactNode}){
 const {s,t,lang,active,recording}=useApp(),{height,width,fontScale}=useWindowDimensions()
 const {profile,pending}=s.data,p=pending!
 const other=p.body.kind==='other_person'
 const [busy,set]=useState(false),[more,open]=useState(false),[part,unfold]=useState<string>(),[finding,find]=useState(false),[card3,show]=useState(false)
 const {unit,hospital,status}=e
 const mine=helperCard(profile,p.body)
 const unknown=unknownPlace(p,e)
 const quiet=silent(p,e),ring=quiet?undefined:ringing(e,Date.now(),s.offset),ringNow=ring&&p.ringDone!==ring.until?ring.until:undefined
 const card=nextCard(p,e),question=card||status==='on_scene'||status==='to_hospital'?undefined:nextQuestion(p,e)
 const draft=useState(''),storey=useState('')
 const shut=useCallback(()=>find(false),[])
 const away=finding&&!card&&!ringNow&&!unknown
 useAloud(spoken(p,e),wantsVoice(s.data)&&active&&!quiet&&!ringNow&&!away&&!recording,lang)
 useEffect(()=>{if(card)open(false)},[card?.id])
 useEffect(()=>{
  if(!more)return
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{open(false);return true})
  return ()=>back.remove()
 },[more])
 async function action(verb:'safe'|'going'){
  set(true)
  try{
    const result=await s.api.action(e.id,verb)
    if(verb==='going'){s.update({going:true});if(!unknown)find(true)}
    else s.accept(result)
    s.refresh()
  }catch(err){Alert.alert(t('Not confirmed'),known(t,message(err)))}
  finally{set(false)}
 }
 const family=profile.contacts.map(p=>p.phone)
 async function share(){
  set(true)
  try{
   const link=await s.api.familyLink(e.id)
   await Share.share({message:`Zimma demo. Live status of report ${e.code}: ${link}`})
  }catch(err){Alert.alert(t('Link not shared'),known(t,message(err)))}
  finally{set(false)}
 }
 // Once the crew is with them, "I'm safe" is the wrong big button. The family wants to know where they are.
 const met=status==='on_scene'||status==='to_hospital'
 const name=usePlace(unknown?undefined:e,e.place),coming=status==='assigned'&&unit
 const seen=e.seen?.controlAt?t('Control room saw this')+' · '+time(e.seen.controlAt):e.seen?.unitAt?t('Ambulance crew saw this')+' · '+time(e.seen.unitAt):undefined
 const extras=[...Object.values(p.given??{}),...Object.values(p.replies??{})]
 const news=extras.some(x=>x?.state==='lost')?'That answer did not go through. Tell control when they call.':extras.some(x=>x&&!x.state)&&!s.online?'Waiting to send your answer.':undefined
 const safe=<View style={{gap:6}}><Button label={t(other?'The person is safe':"I'm safe")} disabled={busy} onPress={()=>action('safe')} fill={c.green}/><Hint center>{t('This asks control to call. It does not stop help.')}</Hint></View>
 const main=e.saysSafe?null:!other?safe:unknown&&p.going?safe:p.going?<Button big label={t('Find them')} icon="flag" fill={c.ink} onPress={()=>find(true)}/>:<Button big label={t("I'm going there")} fill={c.ink} disabled={busy} onPress={()=>action('going')}/>
 const row=(id:string,label:Key,icon:IconName,body:ReactNode,detail?:string)=><View style={{gap:8}}><Row icon={icon} label={t(label)} detail={detail} open={part===id} onPress={()=>unfold(part===id?undefined:id)}/>{part===id&&<View style={{paddingBottom:16}}>{body}</View>}</View>
 // The map gives way when there is something to answer.
 const tall=Math.max(122,Math.round(height*(card||fontScale>1.35?.16:question?.2:.24)))
 const stacked=fontScale>1.2
 const helper=card3&&!!mine&&!card&&!ringNow
 const covered=away||!!ringNow||helper
 return <View style={st.grow}>
 <View style={st.grow} accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'}>
 <Page title={more?t('More'):undefined} back={()=>open(false)}
  hero={more||unknown?undefined:<View><Map point={e} unit={status==='assigned'||status==='to_hospital'?unit:undefined} height={tall}/>
  {!!name&&!card&&!question&&tall>=200&&!unit&&<View style={[st.row,{position:'absolute',bottom:38,start:16,maxWidth:'82%',gap:8,backgroundColor:c.raise,borderRadius:20,paddingHorizontal:14,paddingVertical:4}]}><Icon name="pin" size={18}/><T medium size={15} numberOfLines={1} style={{flexShrink:1}}>{name}</T></View>}</View>}
  footer={more?undefined:<>{sound}{!card&&!question&&(met&&!other?<TellFamily e={e}/>:main)}
  <View style={st.row}><Button style={st.grow} icon="phone" label={t('Call 1122')} onPress={()=>dial('1122',t)}/><Button style={st.grow} icon="more" label={t('More')} onPress={()=>open(true)}/></View></>}>
 {!more&&<View style={{gap:8}}>
 <T bold size={card||question?20:32} color={card||question?c.muted:c.ink} accessibilityRole="header" accessibilityLiveRegion="polite">{t(titles[status]??'Help is asked for')}</T>
 {!!name&&!card&&!question&&(tall<200||!!unit)&&<Hint>{name}</Hint>}
 {coming&&!card&&(question?<T medium color={c.moving}>{unit.etaMin<1?t('Arriving now'):t('About {n} min · {km} km',{n:unit.etaMin,km:unit.km.toFixed(1)})}</T>:<View accessible style={stacked?{gap:4}:[st.row,{gap:14}]}>
 <View><T bold size={width<350?21:26} color={c.moving}>{unit.etaMin<1?t('Arriving now'):t('About {n} min',{n:unit.etaMin})}</T><Hint>{t('{n} km',{n:unit.km.toFixed(1)})}</Hint></View>
 {!stacked&&<View style={{width:1,alignSelf:'stretch',backgroundColor:c.line}}/>}
 <View style={!stacked&&st.grow}><Hint>{t('Look for')}</Hint><T bold size={width<350?19:22}>{unit.label}</T><Hint>{unit.service}</Hint></View></View>)}
 {met&&!!hospital&&<View accessible style={[st.row,{gap:14}]}><Icon name="hospital" size={30}/><View style={st.grow}><Hint>{t(status==='to_hospital'?'Hospital is expecting you':'Hospital said yes')}</Hint><T bold size={22}>{demoName(hospital.name)}</T></View></View>}
 {!!unit&&p.swapped===unit.id&&status==='assigned'&&<T medium color={c.amber} accessibilityLiveRegion="polite">{t('A different ambulance is coming now.')}</T>}
 {seen&&question&&<View style={[st.row,{gap:8}]}><Icon name="eye" size={20}/><T medium size={16} style={st.grow}>{seen}</T></View>}
 {!s.online&&<Hint color={c.amber}>{t('Offline. Showing the last confirmed update.')}</Hint>}
 {s.online&&!met&&s.state?.networkOn===false&&<Hint color={c.amber}>{t('No control room is watching right now. Call for help yourself too.')}</Hint>}
 {news&&<Hint color={c.amber}>{t(news)}</Hint>}
 </View>}
 {/* Under a question the photos go below it, so Yes and No do not move when they finish. Same place in the tree: moving it would stop a recording. */}
 <View style={{gap:16,flexGrow:1,flexDirection:!more&&(card||question)?'column-reverse':'column',justifyContent:!more&&(card||question)?'flex-end':'flex-start'}}>
 <Evidence id={e.id} other={other} again={more} full={more||(!card&&!question&&status!=='to_hospital')} paused={!!ringNow||away||helper} ringing={!!ringNow} quiet={quiet}/>
 {more?<View>
 {mine&&<Row icon="card" label={t('Show this to a helper')} detail={t('Medical card. No signal needed.')} onPress={()=>show(true)}/>}
 {row('place','Describe the place','home',<Place draft={draft} storey={storey}/>,e.landmark)}
 {row('where','Where','pin',unknown?<Hint color={c.amber}>{t('Location unknown. Lahore centre shown to control.')}</Hint>:<View style={{gap:4}}><Where at={e} place={e.place} pinned={other}/><Hint>{t('Reported at {time}',{time:time(e.locationAt)})}</Hint></View>,unknown?undefined:name)}
 {row('state','Condition','ill',<Condition e={e}/>)}
 {row('log','Updates','clock',<View style={{gap:10}}><Hint>{t('Report {code}',{code:e.code})}</Hint>{hospital?<><T medium>{demoName(hospital.name)}</T><Hint>{t('Confirmed by {name}',{name:hospital.confirmedBy})}</Hint></>:<Hint>{t('No hospital confirmed yet')}</Hint>}
  {e.log.map((l,i)=><Hint key={i}>{time(l.at)} · {known(t,l.text)}</Hint>)}</View>)}
 {!other&&<Row icon="share" label={t('Share live status with family')} disabled={busy} onPress={share} detail={t('No medical details. In this demo it opens only on the same network.')}/>}
 {!other&&<Row icon="text" label={t('Text my family')} onPress={()=>family.length?textTo(family,`Zimma demo · ${profile.name||'I'} requested help. Report ${e.code}.${unknown?'':` https://maps.google.com/?q=${e.lat},${e.lng}`}`,t):Alert.alert(t('No family contacts on your medical card.'))}/>}
 <Row icon="hospital" label={t('Call my hospital')} onPress={()=>profile.myHospital?.phone?dial(profile.myHospital.phone,t):Alert.alert(t('No hospital number on your medical card.'))}/>
 {other&&!unknown&&<><Row icon="flag" label={t('Find them')} onPress={()=>find(true)}/><Row icon="arrow" label={t('Open directions')} onPress={()=>directions(e,t)}/></>}
 {row('numbers','Other numbers','phone',<View style={{gap:8}}>{numbers.map(([n,label])=><Button key={n} label={t(label)} onPress={()=>dial(n,t)}/>)}</View>)}
 {!e.saysSafe&&<View style={{paddingVertical:12}}>{safe}</View>}
 <Language/>
 </View>:card?<View style={{gap:20,flex:1,justifyContent:'center'}} key={card.id}>
 <Hint>{t('The emergency team asks')}</Hint><T bold size={38} accessibilityLiveRegion="assertive">{t(cards[card.card])}</T>
 <Answers keys={['yes','no'] as const} choose={k=>s.reply(card.id,k)}/>
 {card.card==='safe_to_talk'&&<Hint>{t('If you tap No, this phone goes silent and stays silent.')}</Hint>}
 </View>:question?<View style={{gap:16}} key={question.id}>
 <T bold size={36} accessibilityLiveRegion="polite">{t(question.text)}</T>
 <Answers keys={['yes','no','unsure'] as const} choose={k=>s.answer(question.id,k)}/>
 <Button quiet color={c.muted} label={t('Skip these questions')} onPress={()=>s.update({skipped:true})}/>
 </View>:<View style={{gap:16}}>
 <Track e={e}/>
 {unknown&&<Hint color={c.amber}>{t('Location unknown. Lahore centre shown to control.')}</Hint>}
 {other&&<T medium color={c.amber}>{t('Stay safe. Do not move the person unless they are in danger.')}</T>}
 {p.noCard&&<T medium color={c.amber}>{t('Their card could not be sent. Show it to the crew.')}</T>}
 {other&&p.going&&<Hint>{t('Control knows you are going.')}</Hint>}
 {quiet&&<Quiet/>}
 {p.late&&!e.saysSafe&&<View><T medium color={c.amber}>{t('Help was already asked for before your answer arrived.')}</T><Hint>{t('Tap the green button. Control will call you and close it.')}</Hint></View>}
 {status!=='to_hospital'&&<View style={{gap:8}}><T medium>{t('Danger here?')}</T><Chips options={dangers.map(([k,label,icon])=>[k,t(label),icon] as const)} value={(p.dangers&&!p.dangers.state?p.dangers.value:e.dangers??p.dangers?.value)??[]} change={v=>s.warn(v)}/>{p.dangers?.state==='lost'&&<Hint color={c.amber}>{t('This server did not take it. Tell control when they call.')}</Hint>}</View>}
 {e.saysSafe&&<T medium color={c.green}>{t('Reported safe. Control must call to confirm and close the report.')}</T>}
 </View>}
 </View>
 </Page></View>
 {helper&&mine&&<Helper p={mine} close={()=>show(false)}/>}
 {away&&<FindThem point={e} name={name} close={shut}/>}
 {ringNow&&<RingScreen until={ringNow}/>}
 </View>
}
const demoName=(name:string)=>name.endsWith(' (demo)')?name:name+' (demo)'
// Opens Messages with the words ready. The person presses Send, never the app.
function TellFamily({e}:{e:Emergency}){
 const {s,t}=useApp(),{profile}=s.data,to=profile.contacts.map(p=>p.phone)
 const where=e.hospital&&(e.status==='to_hospital'||e.status==='closed')?t(e.status==='closed'?'I was taken to {place}.':'I am going to {place}.',{place:demoName(e.hospital.name)}):t(e.status==='closed'?'My emergency is closed.':'The ambulance crew is with me.')
 const text=`Zimma demo · ${profile.name?profile.name+': ':''}${where}`
 const send=()=>to.length?textTo(to,text,t):Share.share({message:text}).catch(()=>{})
 return <Button big label={t('Tell my family')} icon="text" fill={c.ink} onPress={send}/>
}
// The end. Where they are, one thing to do, and a way back to help if it was closed too early.
function Ended({e}:{e:Emergency}){
 const {s,t,fix}=useApp(),p=s.data.pending!,other=p.body.kind==='other_person',end=ending(e),cancelled=end==='cancelled',missed=end==='missed',there=end==='handed'
 const [open,show]=useState(false)
 const again=()=>Alert.alert(t('Send help now?'),undefined,[{text:t('Cancel'),style:'cancel'},{text:t('Send help'),onPress:()=>s.start(createReport(randomUUID(),p.body.kind==='ill'||other?p.body.kind:'hurt',other?unknownPlace(p,e)?undefined:{lat:e.lat,lng:e.lng,locationAt:new Date().toISOString()}:fix))}])
 return <Page footer={missed?<><Button big label={t('Help is still needed')} fill={c.red} onPress={again}/><Button icon="phone" label={t('Call 1122')} onPress={()=>dial('1122',t)}/><Button quiet label={t('Done')} onPress={()=>s.finish()}/></>:<>{!cancelled&&!other&&<TellFamily e={e}/>}<Button big={cancelled||other} label={t('Done')} fill={cancelled||other?c.ink:undefined} onPress={()=>s.finish()}/>{!cancelled&&<Button quiet label={t('Help is still needed')} onPress={again}/>}</>}>
 <View style={{flex:1,justifyContent:'center',gap:18}}>
 <Icon name={missed?'ambulance':there?'hospital':'check'} size={72} color={missed?c.amber:c.green}/>
 <T bold size={there||missed?36:44} accessibilityRole="header" accessibilityLiveRegion="polite">{t(cancelled?'Check cancelled':missed?'The crew found nobody':there?other?'They are at the hospital':'You are at the hospital':'Emergency closed')}</T>
 {there&&<T medium size={22}>{demoName(e.hospital!.name)}</T>}
 <T size={18} color={c.muted}>{t(cancelled?'No ambulance was sent. Going back to Home.':'Nobody is on the way now. Hold Help any time.')}</T>
 {!cancelled&&!!e.times&&<View><Row icon="clock" label={t('What happened when')} detail={t('Times in this demo')} open={open} onPress={()=>show(!open)}/>
 {open&&<View style={{gap:6}}>{times.map(([k,label])=>e.times?.[k]?<View key={k} style={st.row}><T style={st.grow}>{t(label)}</T><T medium>{time(e.times[k]!)}</T></View>:null)}<Hint>{t('Report {code}',{code:e.code})}</Hint></View>}</View>}
 </View></Page>
}
const smsWait=10000
function Unsent({now,sound}:{now:number;sound:ReactNode}){
 const {s,t}=useApp(),p=s.data.pending!,number=s.data.config?.smsNumber
 const [more,open]=useState(false),[way,setWay]=useState<Relayed>('off'),brought=way==='delivered'
 const [settled,settle]=useState(false);useEffect(()=>{const id=setTimeout(()=>settle(true),4000);return()=>clearTimeout(id)},[])
 const [show,openCard]=useState(false),mine=helperCard(s.data.profile,p.body)
 // After a cancel, a sealed copy kept for a phone nearby must not go out later.
 useEffect(()=>{if(p.action==='ok')try{guard?.unrelay(p.body.clientId)}catch{/* older app */}},[p.action,p.body.clientId])
 const ok=p.action==='ok',late=now-p.created>=smsWait&&!ok
 const call=<Button icon="phone" style={st.grow} label={t('Call 1122')} onPress={()=>dial('1122',t)}/>
 const cancel=()=>Alert.alert(t('Cancel this request?'),t(p.attempted?'It may already have reached the server. Zimma will check, and tell you if help was asked for.':'It has not been sent.'),[{text:t('Keep trying'),style:'cancel'},{text:t('Cancel this request'),style:'destructive',onPress:()=>s.decide('ok')}])
 if(show&&mine)return <Helper p={mine} close={()=>openCard(false)}/>
 return <Page footer={<>{sound}
 {late&&!brought&&number&&<Button big fill={c.red} icon="text" label={t('Send by SMS')} onPress={()=>textTo([number],smsText(p,s.data.profile.name),t)}/>}
 <View style={st.row}>{call}<Button style={st.grow} icon="more" label={t('More')} onPress={()=>open(!more)}/></View></>}>
 <View style={{flex:1,justifyContent:'center',gap:14}}>
 <T bold size={44} accessibilityRole="header" accessibilityLiveRegion="assertive">{t(ok?'Your answer is not sent yet':brought?'Your request arrived':'Not sent yet')}</T>
 <Track brought={brought}/>
 {brought?<T size={19} color={c.muted}>{t(settled&&!s.online?'Your phone still has no internet, so you cannot see the ambulance here yet.':'Getting the live status.')}</T>
 :<><T size={19} color={c.muted}>{s.error?known(t,s.error):t(now-p.created<3000?'Sending now.':'Waiting for the server.')}</T>
 <T size={19} color={c.muted}>{t('Keep this screen open. We will retry.')}</T></>}
 {!ok&&now-p.created>3000&&<Connect told={setWay}/>}
 {late&&!brought&&(number?<Hint>{t('Tap Send in Messages. The app will keep retrying.')}</Hint>:<Hint color={c.amber}>{t('No SMS number saved from the server.')}</Hint>)}
 </View>
 {more&&<>{mine&&<Row icon="card" label={t('Show this to a helper')} onPress={()=>openCard(true)}/>}<Language/><Button label={t('Retry now')} onPress={()=>{s.error='';s.emit();s.flush()}}/>{!ok&&<Button label={t('Cancel this request')} onPress={cancel}/>}</>}
 {(more||!s.data.base)&&<ServerForm/>}
 </Page>
}
export default function EmergencyScreen(){
 useKeepAwake(undefined,{suppressDeactivateWarnings:true})
 const {s,active,recording,t,lang}=useApp()
 const {pending,last:e}=s.data
 const p=pending!
 const [now,set]=useState(Date.now)
 const {height,fontScale}=useWindowDimensions(),compact=height<660||fontScale>1.35
 const ended=e&&closed(e)
 const waiting=!e&&!!p.deadline
 const check=e?.status==='checking'||waiting
 const left=Math.max(0,(p.deadline??0)-now)
 const countdown=check&&left>0&&!p.action
 const quiet=silent(p,e),called=!quiet&&!!ringing(e,now,s.offset)&&p.ringDone!==e?.ring?.until
 const alarm=!!p.deadline&&!ended&&!p.muted&&p.action!=='ok'&&!quiet
 useEffect(()=>{
   if(ended)return
   const timer=setInterval(()=>set(Date.now()),check?200:1000)
   return ()=>clearInterval(timer)
 },[check,ended])
 useEffect(()=>{
   if(waiting&&!left&&!p.action)s.decide('send-now')
   if(e?.status==='checking'&&!left){
    s.refresh()
    const timer=setInterval(()=>s.refresh(),1500)
    return ()=>clearInterval(timer)
   }
 },[waiting,!left,p.action,e?.status,s])
 useEffect(()=>{
   if(!ended)return
   const back=BackHandler.addEventListener('hardwareBackPress',()=>{s.finish();return true})
   return ()=>back.remove()
 },[ended,s])
 const cancelled=!!e&&ended&&ending(e)==='cancelled'
 // The Help button is on Home, so do not leave the person on a finished screen.
 useEffect(()=>{if(!cancelled||!active)return;const id=setTimeout(()=>s.finish(),6000);return ()=>clearTimeout(id)},[cancelled,active,s])
 if(ended)return <Ended e={e}/>
 const sound=alarm&&<Button label={t('Stop sound')} icon="mute" fill={c.ink} onPress={()=>s.update({muted:true})}/>
 const second=say(lang==='ur'?'en':'ur')
 // A fall caught in the background gets 30 seconds, not 10. The bar must show the real time left.
 const total=Math.max(seconds(p.body.kind)*1000,(p.deadline??0)-p.created)
 return <View style={st.grow}>
 {alarm&&active&&!recording&&!called&&<Alarm ask={!!countdown}/>}
 {countdown?<Page dark footer={<>
 <Button big label={t("I'm OK")} fill={c.green} onPress={()=>s.decide('ok')}/>
 <Button label={t('Send help now')} fill={c.shade} onPress={()=>s.decide('send-now')}/>
 {waiting&&now-p.created>=smsWait&&<View style={st.row}>{!!s.data.config?.smsNumber&&<Button style={st.grow} label={t('Send by SMS')} fill={c.shade} onPress={()=>textTo([s.data.config!.smsNumber!],smsText(p,s.data.profile.name),t)}/>}<Button style={st.grow} label={t('Call 1122')} fill={c.shade} onPress={()=>dial('1122',t)}/></View>}</>}>
 <View style={{flex:1,alignItems:'center',justifyContent:'center',gap:10}}>
 <T bold center color="white" size={compact?34:44} accessibilityLiveRegion="assertive">{t('Are you OK?')}</T>
 <T center maxFontSizeMultiplier={1.15} color={c.dim} size={compact?20:24}>{second('Are you OK?')}</T>
 <T bold center color="white" size={compact?100:140} maxFontSizeMultiplier={1} style={{fontVariant:['tabular-nums'],lineHeight:compact?110:156}}>{Math.ceil(left/1000)}</T>
 <View style={{width:'70%',height:6,borderRadius:3,backgroundColor:c.shade}}><View style={{width:`${Math.min(100,left/total*100)}%`,height:6,borderRadius:3,backgroundColor:'white'}}/></View>
 <T center color={c.dim} style={{marginTop:14}}>{t(e?'The server will ask for help at zero.':'Not sent yet. Trying to connect.')}</T>
 {!s.online&&e&&<T center color={c.warm}>{t('Offline. The server is still counting down.')}</T>}
 </View></Page>
 :s.missing&&e?<Page footer={<>{sound}<Button big label={t('Send again')} fill={c.red} onPress={()=>s.resend()}/><Button icon="phone" label={t('Call 1122')} onPress={()=>dial('1122',t)}/><Button quiet label={t('Clear it from this phone')} onPress={()=>s.abandon()}/></>}>
 <View style={{flex:1,justifyContent:'center',gap:14}}><T bold size={38} accessibilityLiveRegion="assertive">{t('The server no longer has this report.')}</T><T color={c.muted}>{t('Its data may have been reset. No one is working on it now.')}</T></View></Page>
 :!e?<Unsent now={now} sound={sound}/>
 :e.status==='checking'?<Page footer={<>{sound}<Button label={t('Check again')} onPress={()=>{s.error='';s.emit();s.flush();s.refresh()}}/><Button icon="phone" label={t('Call 1122')} onPress={()=>dial('1122',t)}/></>}>
 <View style={{flex:1,justifyContent:'center',gap:14}}><T bold size={44} accessibilityLiveRegion="polite">{t(p.action==='ok'?'Sending your answer':'Asking for help')}</T>
 <T color={c.muted}>{t('Received by the Zimma server. Waiting for confirmation. The server may send help until it receives your answer.')}</T>
 {!!s.error&&<Hint color={c.amber}>{known(t,s.error)}</Hint>}</View></Page>
 :<Live e={e} sound={sound}/>}
 </View>
}
