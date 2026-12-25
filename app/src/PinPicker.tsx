import {useMemo,useRef,useState} from 'react'
import {Image,Keyboard,Linking,Modal,PanResponder,Pressable,ScrollView,View,KeyboardAvoidingView} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {StatusBar} from 'expo-status-bar'
import type {Point} from '../../shared/types'
import {useApp} from './runtime'
import {names} from './places'
import {cover,search,shift} from './pinning'
import Where from './Where'
import {Button,Field,Hint,Icon,T,c,st,useTyping} from './ui'
// The map moves under a pin that stays in the middle. The search works without internet, by typing or with a screen reader.
const agent={'User-Agent':'ZimmaDemo/1.0 (hackathon demo)'}
export default function PinPicker({start,me,done,close}:{start:Point;me?:Point;done:(p:Point)=>void;close:()=>void}){
 const {t,lang}=useApp(),typing=useTyping()
 const [mid,move]=useState(start),[zoom,setZoom]=useState(16),[size,measure]=useState({w:0,h:0}),[text,type]=useState(''),[broken,fail]=useState(false)
 const now=useRef({mid,zoom});now.current={mid,zoom}
 const from=useRef(mid)
 const drag=useRef(PanResponder.create({onStartShouldSetPanResponder:()=>true,onMoveShouldSetPanResponder:()=>true,
  onPanResponderGrant:()=>{Keyboard.dismiss();from.current=now.current.mid},onPanResponderMove:(_,g)=>move(shift(from.current,g.dx,g.dy,now.current.zoom))})).current
 const hits=useMemo(()=>search(names(),text,me??start),[text])
 const round=(label:string,body:'plus'|'minus'|'pin',press:()=>void)=><Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} style={{width:56,height:56,borderRadius:28,backgroundColor:c.raise,alignItems:'center',justifyContent:'center',elevation:3,shadowColor:'#000',shadowOpacity:.15,shadowRadius:6,shadowOffset:{width:0,height:2}}}><Icon name={body}/></Pressable>
 return <Modal visible animationType="slide" onRequestClose={close}><SafeAreaView style={{flex:1,backgroundColor:c.paper}}><StatusBar style="light"/><KeyboardAvoidingView behavior="padding" enabled={typing} style={st.grow}>
 <View style={{paddingHorizontal:20,paddingBottom:12,gap:8}}>
 <View style={st.row}><Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={close} style={{width:56,height:56,justifyContent:'center'}}><Icon name="close"/></Pressable><T bold size={24} accessibilityRole="header" style={st.grow}>{t('Where is the person?')}</T></View>
 <Field label={t('Search a street or area')} placeholder={t('Mall Road, Gulberg, Mozang')} value={text} onChangeText={type} autoCorrect={false} maxLength={60}/></View>
 {text.trim().length>1?<ScrollView style={st.grow} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:20,paddingBottom:20}}>
 {hits.map((h,i)=><Pressable key={i} accessibilityRole="button" onPress={()=>{Keyboard.dismiss();move({lat:h.lat,lng:h.lng});setZoom(h.road?16:15);type('')}} style={[st.row,{minHeight:64,borderBottomWidth:1,borderColor:c.line}]}>
 <Icon name="pin" size={20}/><View style={st.grow}><T medium size={18}>{lang==='ur'&&h.u||h.n}</T><Hint>{t('{n} km away',{n:h.km.toFixed(1)})}</Hint></View></Pressable>)}
 {!hits.length&&<Hint>{t('Not found. Try another street or area.')}</Hint>}</ScrollView>
 :<View style={{flex:1,backgroundColor:'#1a1a1d',overflow:'hidden',direction:'ltr'}} onLayout={e=>measure({w:e.nativeEvent.layout.width,h:e.nativeEvent.layout.height})}>
 <View {...drag.panHandlers} accessible accessibilityLabel={t('Map. You can also search above.')} style={{position:'absolute',left:0,top:0,right:0,bottom:0}}>
 {cover(mid,zoom,size.w,size.h).map(p=><Image key={p.key} source={{uri:`https://tile.openstreetmap.org/${p.key}.png`,headers:agent}} fadeDuration={0} onError={()=>fail(true)} onLoad={()=>fail(false)} style={{position:'absolute',width:256,height:256,left:p.left,top:p.top}}/>)}</View>
 <View pointerEvents="none" style={{position:'absolute',left:size.w/2-24,top:size.h/2-46}}><Icon name="pin" size={48} color={c.red}/></View>
 <View pointerEvents="none" style={{position:'absolute',left:size.w/2-4,top:size.h/2-4,width:8,height:8,borderRadius:4,backgroundColor:c.red,borderWidth:1,borderColor:'white'}}/>
 <View style={{position:'absolute',right:16,top:16,gap:10}}>{round(t('Zoom in'),'plus',()=>setZoom(z=>Math.min(18,z+1)))}{round(t('Zoom out'),'minus',()=>setZoom(z=>Math.max(11,z-1)))}{me&&round(t('My location'),'pin',()=>move(me))}</View>
 {broken&&<View style={{position:'absolute',left:16,right:88,top:16,borderRadius:16,backgroundColor:c.paper,padding:12}}><T medium size={15} color={c.amber}>{t('No map without internet. Search a street above.')}</T></View>}
 <Pressable accessibilityRole="link" onPress={()=>Linking.openURL('https://www.openstreetmap.org/copyright').catch(()=>{})} style={{position:'absolute',right:0,bottom:0,backgroundColor:'rgba(10,10,11,.8)',paddingHorizontal:8,paddingVertical:4}}><T size={12}>© OpenStreetMap contributors</T></Pressable></View>}
 {text.trim().length<2&&<View style={{padding:20,paddingTop:12,gap:10}}><Hint>{t('Move the map until the pin is on the person.')}</Hint><Where at={mid} pinned/><Button big label={t('Use this place')} fill={c.ink} onPress={()=>done(mid)}/></View>}
 </KeyboardAvoidingView></SafeAreaView></Modal>
}
