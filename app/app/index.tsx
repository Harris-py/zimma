import {useRef,useEffect,useState} from 'react'
import {Alert,Animated,Easing,Linking,Pressable,Switch,View,useWindowDimensions} from 'react-native'
import {router} from 'expo-router'
import {randomUUID} from 'expo-crypto'
import {useApp} from '../src/runtime'
import {Page,T,Icon,c,Button,Hint,Row,st,useStill,type IconName} from '../src/ui'
import Family from '../src/Family'
import {createReport} from '../src/domain'
import {permissions} from '../src/device'
import {gaps,gapText,statusLine,type Gap} from '../src/signals'
import {say,type Key} from '../src/words'

function Hold({send}:{send:()=>void}){
 const {t,lang}=useApp(),still=useStill()
 const fill=useRef(new Animated.Value(0)).current
 const {width,height,fontScale}=useWindowDimensions()
 const size=Math.round(Math.min(264,width-88,height*(height<640?.29:.33)))
 useEffect(()=>()=>fill.stopAnimation(),[fill])
 // The colour only shows how long is left. The press itself sends.
 function hold(){if(still)return;fill.setValue(0);Animated.timing(fill,{toValue:1,duration:1000,easing:Easing.linear,useNativeDriver:true}).start()}
 function stop(){fill.stopAnimation();fill.setValue(0)}
 // A short tap asks first. This is also the way for screen readers and for hands that cannot hold.
 const ask=()=>Alert.alert(t('Send help now?'),t('You can also hold the button for one second.'),[{text:t('Cancel'),style:'cancel'},{text:t('Send help'),onPress:send}])
 const second=say(lang==='ur'?'en':'ur')('Help')
 return <Pressable accessibilityLabel={t('Help. Hold for one second, or tap to confirm.')} accessibilityRole="button" onPressIn={hold} onPressOut={stop} onPress={ask} onLongPress={()=>{stop();send()}} delayLongPress={1000}
  style={{alignSelf:'center',width:size+44,height:size+44,borderRadius:size,backgroundColor:'#33100d',alignItems:'center',justifyContent:'center'}}>
 <View style={{width:size,height:size,borderRadius:size,overflow:'hidden',alignItems:'center',justifyContent:'center',backgroundColor:c.red}}>
 <Animated.View style={{position:'absolute',width:size,height:size,borderRadius:size,backgroundColor:'#8f1a12',opacity:fill.interpolate({inputRange:[0,.01,1],outputRange:[0,1,1]}),transform:[{scale:fill}]}}/>
 <T bold center maxFontSizeMultiplier={1.1} size={Math.min(56,Math.round(size*.24))} color="white">{t('Help')}</T>
 <T center maxFontSizeMultiplier={1.1} size={size<200?18:22} color="white">{second}</T>
 {fontScale<=1.35&&<T center maxFontSizeMultiplier={1} size={size<200?13:15} color="white" style={{maxWidth:size*.8}}>{t('Hold for 1 second')}</T>}
 </View></Pressable>
}
export default function Home(){
 const app=useApp(),{s,t,fix,watch,location,armed,arm,mode}=app,{fontScale,height}=useWindowDimensions()
 const send=(kind:'hurt'|'ill')=>s.start(createReport(randomUUID(),kind,fix))
 // One tap must never send an ambulance by accident.
 const ill=()=>Alert.alert(t('Send help now?'),t("I'm ill"),[{text:t('Cancel'),style:'cancel'},{text:t('Send help'),onPress:()=>send('ill')}])
 const missing=gaps({profile:s.data.profile,location}),gap=missing[0]
 const mend=(g:Gap)=>{if(g==='location')permissions[0].ask().then(r=>{s.allow(0,true);if(!r.granted)return Linking.openSettings()}).then(()=>app.recheck()).catch(()=>{});else router.push(g==='share'?'/medical':{pathname:'/medical',params:{part:g}})}
 const status=statusLine({base:s.data.base,loading:s.loading,online:s.online,networkOn:s.state?.networkOn,watch,location})
 const tall=fontScale>1.35
 const choice=(label:Key,icon:IconName,onPress:()=>void)=><Pressable key={label} accessibilityRole="button" accessibilityLabel={t(label)} onPress={onPress}
  style={({pressed})=>({flex:tall?undefined:1,flexDirection:tall?'row':'column',minHeight:tall?72:height<640?96:108,borderRadius:24,backgroundColor:c.soft,alignItems:'center',justifyContent:'center',gap:tall?14:height<640?4:8,padding:height<640?5:8,opacity:pressed?.6:1})}>
  <Icon name={icon} size={28}/><T medium center size={height<640?15:16} style={{flexShrink:1}}>{t(label)}</T></Pressable>
 return <Page footer={<View style={st.row}>
 <Button quiet style={st.grow} icon="card" label={t('Medical card')} onPress={()=>router.push('/medical')}/>
 <Button quiet style={st.grow} icon="settings" label={t('Settings')} onPress={()=>router.push('/settings')}/></View>}>
 <T size={13} center color={c.muted}>{t('Demo. No emergency service is connected.')}</T>
 <Family/>
 <View style={{flex:1,justifyContent:'center',gap:height<640?10:18}}>
 <Hold send={()=>send('hurt')}/>
 <Pressable accessibilityRole="switch" accessibilityState={{checked:armed}} accessibilityLabel={status.parts.map(k=>t(k)).join(' ')} onPress={()=>arm(!armed)}
  style={[st.row,{minHeight:72,gap:12,backgroundColor:c.soft,borderRadius:24,paddingHorizontal:16,paddingVertical:8}]}>
 <View style={{width:12,height:12,borderRadius:6,backgroundColor:status.attention?c.amber:status.on?c.green:c.edge}}/>
 <View style={st.grow}><T bold size={18}>{t(status.parts[0])}</T><Hint color={status.attention?c.amber:c.muted}>{[...(armed&&mode==='drop'?[t('Drop test')+'.']:[]),...status.parts.slice(1).map(k=>t(k))].join(' ')}</Hint></View>
 <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Switch focusable={false} trackColor={{true:c.red,false:'#55525a'}} thumbColor="white" ios_backgroundColor="#55525a" value={armed}/></View></Pressable></View>
 {!!gap&&<View style={{backgroundColor:c.soft,borderRadius:24,paddingHorizontal:16}}><Row icon="plus" color={c.amber} label={t(gapText[gap])} detail={missing.length>1?t('{n} things left to set up',{n:missing.length}):undefined} onPress={()=>mend(gap)}/></View>}
 <View style={{flexDirection:tall?'column':'row',gap:10}}>
 {choice("I'm ill",'ill',ill)}{choice('Help someone else','other',()=>router.push('/other'))}
 </View></Page>
}
