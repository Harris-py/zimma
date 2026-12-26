import {useRef,useState} from 'react'
import {View,Alert,BackHandler} from 'react-native'
import {useEffect} from 'react'
import {permissions} from './device'
import {recipient} from './domain'
import {put,tidy} from './medical'
import type {Profile} from '../../shared/types'
import type {Key} from './words'
import {BloodPick,Hospitals,Lists,lists} from './HealthFields'
import {Button,Field,Hint,Page,T,c,st,Icon,type IconName} from './ui'
import {useApp} from './runtime'

// Three things to allow. Camera and microphone share one page, because they do one job: show the crew what happened.
const asks:{title:Key;info:Key;icon:IconName;which:number[]}[]=[
 {title:permissions[0].title,info:permissions[0].info,icon:'pin',which:[0]},
 {title:permissions[1].title,info:permissions[1].info,icon:'text',which:[1]},
 {title:'Show the crew what happened',info:'After you ask for help, Zimma takes a back photo, a front photo and a ten second recording. You can skip them each time.',icon:'camera',which:[2,3]}]
const HEALTH=asks.length,HOSPITAL=HEALTH+1,FAMILY=HOSPITAL+1,WATCH=FAMILY+1,all=WATCH+1
export default function Welcome({finish}:{finish:()=>void}){
 const {s,recheck,arm,t}=useApp()
 const [step,set]=useState(-1),[busy,wait]=useState(false)
 const owner=s.data.profile,first=owner.contacts[0]
 const [me,setMe]=useState(owner.name),[who,setWho]=useState(first?.name??''),[phone,setPhone]=useState(first?.phone??'')
 const [p,setP]=useState(owner),[age,setAge]=useState(owner.age?.toString()??'')
 const patch=(change:Partial<Profile>)=>setP(p=>({...p,...change}))
 const save=(change:Partial<Profile>)=>s.setProfile(put(owner,undefined,tidy({...owner,...change,checkedAt:new Date().toISOString()})))
 const item=asks[step],moved=useRef(0)
 // The buttons of two pages sit in the same place, so a double tap must not answer the next page too.
 const next=()=>{if(Date.now()-moved.current<400)return;moved.current=Date.now();set(step+1)}
 useEffect(()=>{
  if(step<0)return
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{set(step-1);return true})
  return ()=>back.remove()
 },[step])
 async function allow(){
  wait(true)
  let off=false
  for(const i of item.which)try{const {granted}=await permissions[i].ask();s.allow(i,granted);if(!granted)off=true}catch{off=true}
  if(off)Alert.alert(t('Access off'),t('You can allow access later in phone settings.'))
  if(!step)recheck()
  wait(false);next()
 }
 // This button says "share", so pressing it is the yes. Skip leaves sharing off.
 function family(){
  if(!who.trim()||!recipient(phone))return Alert.alert(t('Check the contact'),t('Add each contact’s name and a valid non-emergency phone number.'))
  save({contacts:[{name:who,phone},...owner.contacts.slice(1)],share:true})
  next()
 }
 function health(){
  if(age&&(!/^\d{1,3}$/.test(age)||+age>130))return Alert.alert(t('Check the age.'))
  if(lists.some(([k])=>p[k].length>50))return Alert.alert(t('Too many entries'),t('Use up to 10 contacts and 50 entries per medical list.'))
  save({name:me,age:age?+age:undefined,blood:p.blood,bloodFrom:p.bloodFrom,allergies:p.allergies,conditions:p.conditions,medicines:p.medicines,noneKnown:p.noneKnown,share:true})
  next()
 }
 // Nobody is locked out of the Help button for not filling a form, but they are told what it costs.
 const skipHealth=()=>Alert.alert(t('Skip your health details?'),t('The crew will not know your allergies, illnesses or blood group.'),[{text:t('Fill it in'),style:'cancel'},{text:t('Skip'),onPress:next}])
 function hospital(){const h=p.myHospital?.name.trim()?p.myHospital:undefined;if(h||owner.myHospital)save({myHospital:h});next()}
 if(step<0)return <Page footer={<>
 <Button big label="English" fill={c.ink} onPress={()=>{s.speak('en');next()}}/>
 <Button big label="اردو" fill={c.ink} onPress={()=>{s.speak('ur');next()}}/></>}>
 <View style={{flex:1,justifyContent:'center',gap:14}}><T bold size={52}>Zimma</T><T size={24} color={c.muted}>Choose your language</T><T size={26} color={c.muted}>اپنی زبان چنیں</T></View></Page>
 const bar=<View accessible accessibilityLabel={t('Step {n} of {all}',{n:step+1,all})} style={[st.row,{gap:6,paddingTop:12}]}>{Array.from({length:all},(_,i)=><View key={i} style={{flex:1,height:4,borderRadius:2,backgroundColor:i<=step?c.red:c.line}}/>)}</View>
 const demo=<T center color={c.muted} size={14}>{t('Demo only. Use sample details.')}</T>
 if(step===HEALTH)return <Page key="health" footer={<><Button big label={t('Save and share')} fill={c.ink} onPress={health}/><Button quiet label={t('Skip')} onPress={skipHealth}/></>}>
 {bar}
 <T bold size={34} accessibilityRole="header">{t('Your health')}</T>
 <T size={18} color={c.muted}>{t('If you cannot speak, this tells the crew what they must know.')}</T>
 <Field label={t('Your name')} value={me} onChangeText={setMe} autoComplete="name"/>
 <Field plain label={t('Age in years')} keyboardType="number-pad" maxLength={3} value={age} onChangeText={setAge}/>
 <T medium size={18}>{t('Blood group')}</T><BloodPick p={p} patch={patch}/>
 <Lists p={p} patch={patch}/>
 <Hint>{t('Your card is shared during an emergency with control, your crew and your hospital. You can turn this off on the card.')}</Hint>{demo}</Page>
 if(step===HOSPITAL)return <Page key="hospital" footer={<><Button big label={t(p.myHospital?.name.trim()?'Next':'I have no usual hospital')} fill={c.ink} onPress={hospital}/></>}>
 {bar}
 <T bold size={34} accessibilityRole="header">{t('My hospital')}</T>
 <T size={18} color={c.muted}>{t('Where do your doctors know you? The crew sees this, but may choose a closer one.')}</T>
 {p.myHospital?.id?<View style={{gap:12}}><View style={[st.row,{backgroundColor:c.soft,borderRadius:24,padding:16}]}><Icon name="check" color={c.green}/><T medium size={19} style={st.grow}>{p.myHospital.name}</T></View><Button label={t('Choose another')} onPress={()=>patch({myHospital:undefined})}/></View>
 :<><Hospitals choose={h=>patch({myHospital:{id:h.id,name:h.name,phone:''}})}/><Field label={t('Hospital name')} value={p.myHospital?.name??''} onChangeText={name=>patch({myHospital:{name,phone:''}})}/></>}{demo}</Page>
 if(step===FAMILY)return <Page key="family" footer={<><Button big label={t('Save and share')} fill={c.ink} onPress={family}/><Button quiet label={t('Skip')} onPress={next}/></>}>
 {bar}
 <T bold size={34} accessibilityRole="header">{t('Who should we tell?')}</T>
 <T size={18} color={c.muted}>{t('If you need help, Zimma can text this person where you are.')}</T>
 <Field label={t('Their name')} placeholder={t('Mother')} value={who} onChangeText={setWho}/>
 <Field plain label={t('Their phone')} keyboardType="phone-pad" maxLength={64} value={phone} onChangeText={setPhone}/>
 <Hint>{t('Your card is shared during an emergency with control, your crew and your hospital. You can turn this off on the card.')}</Hint>{demo}</Page>
 const watch=step===WATCH
 return <Page key={step} footer={<><Button big label={t(watch?'Turn protection on':'Allow access')} fill={c.ink} onPress={watch?()=>{arm(true);finish()}:allow} disabled={busy}/><Button quiet label={t(watch?'Not now':'Skip')} onPress={watch?finish:next} disabled={busy}/></>}>
 {bar}
 <View style={{flex:1,justifyContent:'center',gap:16}}>
 <Icon name={watch?'hurt':item.icon} size={64}/>
 <T bold size={40} accessibilityRole="header">{t(watch?'Watch for falls and crashes':item.title)}</T>
 <T size={19} color={c.muted}>{t(watch?'If you fall hard, your phone asks “Are you OK?” If you do not answer, it asks for help.':item.info)}</T></View>{demo}
 </Page>
}
