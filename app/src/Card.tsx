import {useState,useEffect,useRef} from 'react'
import {Alert,BackHandler,View} from 'react-native'
import type {Profile} from '../../shared/types'
import {useApp} from './runtime'
import {recipient} from './domain'
import {BloodPick,Hospitals,Lists,lists} from './HealthFields'
import type {Key} from './words'
import {person,put,remove,tidy} from './medical'
import {MedicalCard,support,tags} from './Helper'
import FromPhoto from './FromPhoto'
import {Button,Chips,Page,T,c,Field,Hint,Pick,Row,Toggle,type IconName} from './ui'
import {Delete} from '../app/settings'
type Part='me'|'health'|'family'|'hospital'|'photo'
const parts:[Part,Key,IconName][]=[['health','Health','ill'],['me','About me','other'],['family','Family contacts','text'],['hospital','My hospital','hospital'],['photo','Fill from a report','camera']]

export default function Card({start}:{start?:string}){
 const {s,t}=useApp(),owner=s.data.profile
 const [who,choose]=useState<number>()
 const saved=person(owner,who)
 const [p,set]=useState(saved),[part,show]=useState<Part|undefined>(()=>parts.find(x=>x[0]===start)?.[0])
 const [age,setAge]=useState(p.age?.toString()??''),[changed,mark]=useState(false)
 const [open,expand]=useState(false),waiting=useRef(false)
 const patch=(change:Partial<Profile>)=>{set(p=>({...p,...change}));mark(true)}
 function load(next:Profile){set(next);setAge(next.age?.toString()??'');mark(false);show(undefined);expand(false)}
 function pick(k?:number){choose(k);load(person(s.data.profile,k))}
 function leave(){
  // A new family card that was never saved is not a card yet.
  const out=()=>{if(who!==undefined&&!s.data.profile.family?.[who])pick();else load(person(s.data.profile,who))}
  if(changed)Alert.alert(t('Leave without saving?'),undefined,[{text:t('Keep editing'),style:'cancel'},{text:t('Leave'),style:'destructive',onPress:out}])
  else out()
 }
 useEffect(()=>{
  if(!part)return
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{leave();return true})
  return ()=>back.remove()
 })
 function save(){
  if(part==='photo'&&waiting.current)return Alert.alert(t('Answer each line first.'))
  if(age&&(!/^\d{1,3}$/.test(age)||+age>130))return Alert.alert(t('Check the age.'))
  if(p.contacts.length>10||lists.some(([k])=>p[k].length>50))return Alert.alert(t('Too many entries'),t('Use up to 10 contacts and 50 entries per medical list.'))
  if(p.contacts.some(v=>!recipient(v.phone)||!v.name.trim()))return Alert.alert(t('Check the contact'),t('Add each contact’s name and a valid non-emergency phone number.'))
  if(p.myHospital?.phone&&!recipient(p.myHospital.phone))return Alert.alert(t('Check the hospital'),t('Check the hospital phone number. Emergency numbers are blocked.'))
  if(who!==undefined&&!p.name.trim()){show('me');return Alert.alert(t('Write a name first.'))}
  const profile=tidy({...p,...(who===undefined?{share:s.data.profile.share}:{}),age:age?+age:undefined,checkedAt:new Date().toISOString()})
  s.setProfile(put(s.data.profile,who,profile));load(profile)
 }
 if(!part){
  const detail:Partial<Record<Part,string>>={me:saved.phone,family:saved.contacts.map(x=>x.name).join(', '),hospital:saved.myHospital?.name}
  const people=owner.family??[]
  return <Page title={t('Medical card')}>
  {!!owner.checkedAt&&!!people.length&&<Pick options={[['me',t('Me')],...people.map((f,i)=>[String(i),[f.relation,f.name].filter(Boolean).join(' · ')] as const)]} value={who===undefined?'me':String(who)} change={k=>pick(k==='me'?undefined:+k)}/>}
  <MedicalCard p={saved}/>
  <View>{parts.map(([id,label,icon])=><Row key={id} icon={icon} label={t(label)} detail={detail[id]||undefined} onPress={()=>show(id)}/>)}
  {!!owner.checkedAt&&people.length<6&&<Row icon="plus" label={t('Add a person')} onPress={()=>{pick(people.length);show('me')}}/>}</View>
  {who!==undefined&&<Button label={t('Remove this person')} onPress={()=>Alert.alert(t('Remove this card?'),saved.name,[{text:t('Keep'),style:'cancel'},{text:t('Remove'),style:'destructive',onPress:()=>{s.setProfile(remove(s.data.profile,who));pick()}}])}/>}
  <View><Toggle label={t('Share during an emergency')} value={owner.share} change={share=>s.setProfile(put(owner,undefined,{...owner,share,checkedAt:new Date().toISOString()}))}/>
  <Hint>{t('Share the card with control, the assigned crew and the accepting hospital. The server may text your contacts. Changes apply there after sync.')}</Hint></View>
  {s.data.dirty?<Hint color={c.amber}>{t('Waiting to sync. Check your connection and details.')}</Hint>:!!owner.checkedAt&&!s.storageError&&<Hint>{t('Card synced.')}</Hint>}
  <Hint>{t('Use sample details. Your card is saved securely on this phone and synced with your server.')}</Hint>
  {who===undefined&&<Delete/>}
  </Page>
 }
 return <Page key={part} title={t(parts.find(x=>x[0]===part)![1])} back={leave} footer={<Button big label={t('Save')} fill={c.ink} onPress={save}/>}>
 {part==='photo'&&<FromPhoto current={p} patch={patch} blood={<BloodPick p={p} patch={patch} from="report"/>} form={<Lists p={p} patch={patch}/>} waiting={waiting}/>}
 {part==='me'&&<>
 {who!==undefined&&<Field label={t('Relation')} placeholder={t('Mother')} maxLength={60} value={p.relation??''} onChangeText={relation=>patch({relation})}/>}
 <Field label={t('Name')} value={p.name} onChangeText={name=>patch({name})}/>
 <Field plain label={t('Phone')} maxLength={64} keyboardType="phone-pad" value={p.phone} onChangeText={phone=>patch({phone})}/>{who===undefined&&<Hint>{t('If family have this number on their card, you see their emergency in the app.')}</Hint>}
 <Field plain label={t('Age in years')} keyboardType="number-pad" maxLength={3} value={age} onChangeText={v=>{setAge(v);mark(true)}}/></>}
 {part==='health'&&<>
 <Lists p={p} patch={patch}/>
 <T medium size={18}>{t('Blood group')}</T><BloodPick p={p} patch={patch}/>
 <T medium size={18}>{t('Watch out')}</T><Hint>{t('Tick only what is true.')}</Hint>
 <Chips options={(Object.keys(tags) as (keyof typeof tags)[]).map(k=>[k,t(tags[k])] as const)} value={p.watch??[]} change={watch=>patch({watch})}/>
 <T medium size={18}>{t('How to help me')}</T><Hint>{t('The crew sees this with your card.')}</Hint>
 <Chips options={(Object.keys(support) as (keyof typeof support)[]).map(k=>[k,t(support[k][0])] as const)} value={p.support??[]} change={support=>patch({support})}/>
 <Field label={t('Other notes')} multiline value={p.notes} onChangeText={notes=>patch({notes})}/></>}
 {part==='family'&&<>
 {!p.contacts.length&&<Hint>{t('No contacts added.')}</Hint>}
 {p.contacts.map((person,i)=><View key={i} style={{gap:12,paddingBottom:16}}>
 {(['name','phone'] as const).map(k=><Field key={k} plain={k==='phone'} maxLength={k==='phone'?64:1600} label={t(k==='name'?'Contact name':'Phone')} keyboardType={k==='phone'?'phone-pad':'default'} value={person[k]} onChangeText={v=>patch({contacts:p.contacts.map((x,j)=>i===j?{...x,[k]:v}:x)})}/>)}
 <Button quiet color={c.muted} label={t('Remove')} onPress={()=>patch({contacts:p.contacts.filter((_,j)=>i!==j)})}/>
 </View>)}
 <Button icon="plus" label={t('Add contact')} onPress={()=>patch({contacts:[...p.contacts,{name:'',phone:''}]})}/></>}
 {part==='hospital'&&<>
 <Button label={t(open?'Hide hospitals':'Choose a hospital')} onPress={()=>expand(!open)}/>
 {open&&<Hospitals choose={h=>{patch({myHospital:{id:h.id,name:h.name,phone:''}});expand(false)}}/>}
 <Field label={t('Hospital name')} value={p.myHospital?.name??''} onChangeText={name=>patch({myHospital:{name,phone:p.myHospital?.phone??''}})}/>
 <Field plain label={t('Hospital phone (enter yourself)')} maxLength={64} keyboardType="phone-pad" value={p.myHospital?.phone??''} onChangeText={phone=>patch({myHospital:{name:'',...p.myHospital,phone}})}/>
 <Field plain label={t('File number')} maxLength={64} value={p.hospitalFileNo??''} onChangeText={hospitalFileNo=>patch({hospitalFileNo})}/></>}
 </Page>
}
