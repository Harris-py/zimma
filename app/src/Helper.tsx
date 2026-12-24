import {useEffect} from 'react'
import {BackHandler,Pressable,StyleSheet,View} from 'react-native'
import type {Profile} from '../../shared/types'
import {useApp} from './runtime'
import {dial} from './device'
import {listState} from './medical'
import type {Key} from './words'
import {Button,Icon,Page,T,c,st} from './ui'
export const tags={blood_thinner:'Blood thinner',insulin:'Insulin',heart_device:'Heart device',pregnant:'Pregnant'} as const satisfies Record<string,Key>
// What a helper should do differently. Not medical advice.
export const support={blind:['Blind or low vision','Say who you are before you touch them.'],deaf:['Deaf or hard of hearing','Do not phone. Show text on a screen.'],
 no_speech:['Cannot speak','Ask yes or no questions.'],wheelchair:['Uses a wheelchair','Bring the wheelchair too.'],confused:['Gets confused easily','Use short words. Explain each step.']} as const satisfies Record<string,readonly [Key,Key]>
// Same order on phone, ambulance, control and hospital. Red is only for allergies. An empty allergy line is said out loud.
export function MedicalCard({p}:{p:Profile}){
 const {t}=useApp()
 const allergy=listState(p,'allergies')
 const line=(label:string,value:string,size=20)=>!!value&&<View><T size={14} color={c.muted}>{label}</T><T medium size={size}>{value}</T></View>
 const list=(k:'conditions'|'medicines')=>listState(p,k)==='none'?t('None known (person said)'):p[k].join(k==='medicines'?'\n':', ')
 const call=p.contacts[0]
 return <View style={{borderRadius:26,backgroundColor:'white',borderWidth:1,borderColor:c.line,overflow:'hidden',shadowColor:'#000',shadowOpacity:.1,shadowRadius:18,shadowOffset:{width:0,height:8},elevation:4}}>
 <View style={[st.row,{padding:18,paddingBottom:12}]}><View style={st.grow}><T bold size={24}>{p.name||t('Name not filled')}</T>{(p.age!==undefined||!!p.relation)&&<T color={c.muted}>{[p.relation,p.age!==undefined&&t('Age {n}',{n:p.age})].filter(Boolean).join(' · ')}</T>}</View></View>
 <View style={{paddingHorizontal:18,paddingVertical:12,backgroundColor:allergy==='filled'?c.red:'white',borderColor:allergy==='empty'?c.amber:c.line,borderTopWidth:allergy==='filled'?0:2,borderBottomWidth:allergy==='filled'?0:2}}>
 <T medium size={15} color={allergy==='filled'?'white':c.muted}>{t('Allergies')}</T>
 <T bold size={allergy==='filled'?30:24} color={allergy==='filled'?'white':allergy==='empty'?c.amber:c.ink}>{allergy==='filled'?p.allergies.join(', '):t(allergy==='none'?'None known (person said)':'NOT FILLED')}</T></View>
 <View style={{padding:18,gap:12}}>
 {!!p.watch?.length&&<View style={{gap:6}}><T size={14} color={c.muted}>{t('Watch out')}</T><View style={[st.row,{flexWrap:'wrap',gap:8}]}>{p.watch.map(w=><View key={w} style={{maxWidth:'100%',borderRadius:12,backgroundColor:c.ink,paddingHorizontal:12,paddingVertical:4}}><T bold size={20} color="white">{t(tags[w])}</T></View>)}</View></View>}
 {!!p.support?.length&&<View style={{gap:8}}><T size={14} color={c.muted}>{t('How to help me')}</T>{p.support.map(k=><View key={k} accessible><T bold size={20}>{t(support[k][0])}</T><T size={16} color={c.muted}>{t(support[k][1])}</T></View>)}</View>}
 {line(t('Illnesses'),list('conditions'),22)}
 {p.blood!=='unknown'&&<View><T size={14} color={c.muted}>{t('Blood group')}</T><View style={[st.row,{gap:12}]}><T bold size={28}>{p.blood}</T><T style={{flexShrink:1}} size={15} color={c.muted}>{t(p.bloodFrom==='report'?'from report':'self-reported')}</T></View></View>}
 {line(t('Medicines'),list('medicines'),18)}
 {!!call&&<Button icon="phone" label={t('Call family')+' · '+call.name} onPress={()=>dial(call.phone,t)}/>}
 {line(t('My hospital'),[p.myHospital?.name,p.hospitalFileNo&&t('File number')+' '+p.hospitalFileNo].filter(Boolean).join(' · '),16)}
 {line(t('Notes'),p.notes,15)}
 <T size={13} color={c.muted}>{[p.checkedAt&&t('Last checked {time}',{time:new Date(p.checkedAt).toLocaleDateString('en-GB')}),t('Demo card, not an official document')].filter(Boolean).join(' · ')}</T>
 </View></View>
}
export default function Helper({p,close}:{p:Profile;close:()=>void}){
 const {t}=useApp()
 useEffect(()=>{
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{close();return true})
  return ()=>back.remove()
 },[close])
 return <View accessibilityViewIsModal style={[StyleSheet.absoluteFill,{backgroundColor:'white'}]}><Page>
 <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={close} style={{width:56,height:56,justifyContent:'center'}}><Icon name="close"/></Pressable>
 <MedicalCard p={p}/></Page></View>
}
