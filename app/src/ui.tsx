import {useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {AccessibilityInfo,Animated,Easing,Pressable,Text,View,TextInput,ScrollView,Keyboard,KeyboardAvoidingView,Platform,Switch,StyleSheet,useWindowDimensions,type TextInputProps,type TextProps,type ViewStyle} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {StatusBar} from 'expo-status-bar'
import {router} from 'expo-router'
import Svg,{Path} from 'react-native-svg'
import {Context,useApp} from './runtime'
import type {Lang} from './words'

// Black, red and a soft white. Red is for help and for what is switched on, green only for safe, amber only for attention.
export const c={ink:'#f5f2f1',paper:'#0a0a0b',soft:'#1a1a1d',raise:'#2b2b30',muted:'#a8a5ab',line:'#2e2e33',edge:'#8a878f',red:'#d92d20',green:'#15803d',amber:'#f2a65a',moving:'#3d5a78',dim:'#b4b4bd',shade:'#2b2b30',warm:'#ffbc78'}
// The same colours as writing on black, where the darker ones cannot be read.
const lit:Record<string,string>={[c.red]:'#ff6a5c',[c.green]:'#55cf84',[c.moving]:'#93b8df'}
export const onBlack=(x:string)=>lit[x]??x
export const st=StyleSheet.create({
 row:{flexDirection:'row',alignItems:'center',gap:12},
 grow:{flex:1},
 input:{borderRadius:14,borderWidth:1,borderColor:c.edge,paddingHorizontal:16,paddingVertical:14,fontFamily:'Regular',fontSize:18,minHeight:56,color:c.ink,backgroundColor:c.soft}
})
const arabic=/[\u0600-\u06ff]/
// Every line starts at the reading side of the app's language, also an English name inside the Urdu app.
// Phones turn "left" into "right" inside a right-to-left layout. The web does not.
const side=(ur:boolean,lang:Lang)=>lang==='ur'?ur?'auto':Platform.OS==='web'?'right':'left':'left'
const plain=(x:ReactNode):string=>Array.isArray(x)?x.map(plain).join(''):typeof x==='string'||typeof x==='number'?String(x):''
// Urdu text gets Nastaliq and the tall lines it needs, wherever it appears.
export function T({size=17,color=c.ink,bold,medium,center,style,...props}:TextProps&{size?:number;color?:string;bold?:boolean;medium?:boolean;center?:boolean}){
 const lang=useContext(Context)?.lang??'en',ur=arabic.test(plain(props.children)),n=ur?Math.round(size*.86):size
 return <Text maxFontSizeMultiplier={size>=30?1.35:2} {...props} style={[{color:onBlack(color),fontSize:n,textAlign:center?'center':side(ur,lang),writingDirection:ur?'rtl':'ltr',
  fontFamily:ur?bold?'UrduBold':'Urdu':bold?'Bold':medium?'Medium':'Regular',lineHeight:Math.round(n*(ur?2.35:n>=28?1.12:1.4)),letterSpacing:!ur&&bold?-n*.025:0},style]}/>
}
export const Hint=({children,color=c.muted,center}:{children:ReactNode;color?:string;center?:boolean})=><T color={color} size={15} center={center}>{children}</T>

const icons={
 hurt:'M9 5V2h6v7h7v6h-7v7H9v-7H2V9h7V5Z',ill:'M2 12h5l3-9 4 18 3-9h5',
 other:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M19 8v6m-3-3h6',
 card:'M2 5h20v14H2zM8 9v6m-3-3h6m3-2h5m-5 4h3',back:'M20 12H4m7-7-7 7 7 7',next:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',check:'m4 12 5 5L20 6',
 settings:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0m5 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12m13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 ambulance:'M2 6h12v11H2zM14 10h4l4 4v3h-8M8 8.500v5M5.500 11h5M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0m11 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 pin:'M12 22s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12m2.500-12a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0',
 hospital:'M4 22V4h16v18M12 7v6m-3-3h6m-5 12v-5h4v5M2 22h20',
 camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 mic:'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0m-7 7v4',
 play:'M7 4v16l13-8z',pause:'M8 4v16M16 4v16',phone:'M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2',
 text:'M3 4h18v13H9l-5 4v-4H3z',share:'M12 15V3m-4 4 4-4 4 4M5 12v9h14v-9',home:'M3 11 12 3l9 8v10h-6v-6H9v6H3z',flag:'M5 22V3m0 1h13l-3 5 3 5H5',
 send:'M21 3 10 14M21 3l-7 18-4-7-7-4z',arrow:'M12 21V4m-7 7 7-7 7 7',more:'M5 12h.01M12 12h.01M19 12h.01',plus:'M12 5v14M5 12h14',minus:'M5 12h14',close:'M5 5l14 14M19 5 5 19',mute:'M4 9v6h4l5 4V5L8 9zM17 9l5 6m0-6-5 6',clock:'M12 7v5l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
 car:'M3 16v-4l2-6h14l2 6v4H3m2 0v2.500M19 16v2.500M3 12h18M7 14h.01M17 14h.01',fire:'M12 22a7 7 0 0 0 7-7c0-5-4-6-4-11-4 1-5 5-5 7-1-1-1.500-2-1.500-3C6 10 5 12 5 15a7 7 0 0 0 7 7',trapped:'M3 21V9l9-6 9 6v12M3 13h18M12 21a2.500 2.500 0 1 1 0-5 2.500 2.500 0 0 1 0 5',bolt:'M13 2 4 14h7l-1 8 9-12h-7z',face:'M9 10h.01M15 10h.01M8.500 14.500c2 2 5 2 7 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',heart:'M12 21S3 15 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 15 12 21 12 21'
}
export type IconName=keyof typeof icons
export function Icon({name,color=c.ink,size=24}:{name:IconName;color?:string;size?:number}){
 const {lang}=useApp()
 const flip=lang==='ur'&&['back','next'].includes(name)
 return <View style={flip&&{transform:[{scaleX:-1}]}} accessible={false}><Svg width={size} height={size} viewBox="0 0 24 24"><Path d={icons[name]} fill="none" stroke={onBlack(color)} strokeWidth={name==='more'?3.2:1.9} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>
}
export function useStill(){
 const [still,set]=useState(false)
 useEffect(()=>{
  AccessibilityInfo.isReduceMotionEnabled().then(set).catch(()=>{})
  const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',set)
  return ()=>sub.remove()
 },[])
 return still
}
// 0 to 1 again and again, on the native driver. Stays at `rest` when the person asked for less motion.
export function useLoop(ms:number,rest=0,on=true){
 const v=useRef(new Animated.Value(rest)).current,still=useStill()
 useEffect(()=>{
  if(still||!on){v.setValue(rest);return}
  v.setValue(0)
  const a=Animated.loop(Animated.timing(v,{toValue:1,duration:ms,easing:Easing.linear,useNativeDriver:true}))
  a.start()
  return ()=>a.stop()
 },[still,on,ms,rest,v])
 return v
}
export function Pulse({size,color}:{size:number;color:string}){
 const v=useLoop(2200)
 return <Animated.View pointerEvents="none" style={{position:'absolute',width:size,height:size,borderRadius:size,backgroundColor:color,
  opacity:v.interpolate({inputRange:[0,1],outputRange:[.3,0]}),transform:[{scale:v.interpolate({inputRange:[0,1],outputRange:[1,1.9]})}]}}/>
}
export function Button({label,onPress,fill,quiet,disabled,big,style,icon,color,hint}:{label:string;onPress:()=>void;fill?:string;quiet?:boolean;disabled?:boolean;big?:boolean;style?:ViewStyle;icon?:IconName;color?:string;hint?:string}){
 const ink=color??(fill===c.ink?c.paper:fill?'white':c.ink)
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} disabled={disabled} accessibilityState={{disabled}} onPress={onPress}
  style={({pressed})=>[st.row,{minHeight:big?84:60,borderRadius:big?26:20,paddingHorizontal:quiet?6:16,paddingVertical:6,justifyContent:'center',gap:quiet?8:10,backgroundColor:fill??(quiet?'transparent':c.soft),opacity:disabled?.45:pressed?.75:1},style]}>
 {icon&&<Icon name={icon} color={ink}/>}
 <T bold={!!fill||big} medium center size={big?28:quiet?16:18} color={ink} style={{flexShrink:1}}>{label}</T>
 </Pressable>
}
export function Row({label,detail,icon,onPress,open,color,disabled}:{label:string;detail?:string;icon?:IconName;onPress:()=>void;open?:boolean;color?:string;disabled?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityState={{expanded:open,disabled}} disabled={disabled} onPress={onPress} style={({pressed})=>[st.row,{minHeight:64,gap:16,opacity:disabled?.45:pressed?.6:1}]}>
 {icon&&<Icon name={icon} color={color}/>}
 <View style={st.grow}><T medium size={18} color={color}>{label}</T>{!!detail&&<Hint>{detail}</Hint>}</View>
 <Icon name={open===undefined?'next':open?'minus':'plus'} color={c.edge} size={20}/>
 </Pressable>
}
export function Field({label,plain,...p}:TextInputProps&{label:string;plain?:boolean}){
 const {lang}=useApp()
 const ur=lang==='ur'&&!plain,own=arabic.test(p.value??'')||ur&&!p.value
 return <View style={{gap:8}}><T medium size={15} color={c.muted}>{label}</T><TextInput maxLength={1600} accessibilityLabel={label} placeholderTextColor="#8f8c95" {...p}
  style={[st.input,own&&{fontFamily:'Urdu',fontSize:16,minHeight:64},{textAlign:ur?'right':'left'},p.multiline&&{minHeight:104,textAlignVertical:'top'},p.style]}/></View>
}
export function Toggle({label,value,change}:{label:string;value:boolean;change:(x:boolean)=>void}){
 return <View style={[st.row,{minHeight:56}]}><T medium size={18} style={st.grow}>{label}</T><Switch accessibilityLabel={label} trackColor={{true:c.red,false:'#55525a'}} thumbColor="white" ios_backgroundColor="#55525a" value={value} onValueChange={change}/></View>
}
export function Pick<K extends string>({options,value,change}:{options:readonly (readonly [K,string])[];value?:K;change:(k:K)=>void}){
 return <View style={[st.row,{gap:8,flexWrap:'wrap'}]}>{options.map(([k,label])=><Pressable key={k} accessibilityRole="radio" accessibilityState={{checked:value===k}} accessibilityLabel={label} onPress={()=>change(k)}
  style={{flexGrow:1,maxWidth:'100%',minWidth:68,minHeight:56,paddingHorizontal:14,borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:value===k?c.red:c.soft}}><T medium center color={value===k?'white':c.ink}>{label}</T></Pressable>)}</View>
}
// `hero` fills the top (the live map). `footer` stays in reach, unless the text is so large that it would cover the page.
export function Chips<K extends string>({options,value,change}:{options:readonly (readonly [K,string,IconName?])[];value:readonly K[];change:(v:K[])=>void}){
 const big=useWindowDimensions().fontScale>1.2
 return <View style={[st.row,{gap:8,flexWrap:'wrap'}]}>{options.map(([k,label,icon])=>{const on=value.includes(k),ink=on?'white':c.ink
  return <Pressable key={k} accessibilityRole="checkbox" accessibilityState={{checked:on}} accessibilityLabel={label} onPress={()=>change(on?value.filter(x=>x!==k):[...value,k])}
   style={{flexGrow:1,maxWidth:'100%',flexBasis:icon?big?'40%':70:undefined,minHeight:icon?84:56,paddingHorizontal:icon?4:16,paddingVertical:6,gap:4,borderRadius:18,alignItems:'center',justifyContent:'center',backgroundColor:on?c.red:c.soft}}>{icon&&<Icon name={icon} color={ink}/>}<T medium center size={icon?13:16} color={ink}>{label}</T></Pressable>})}</View>
}
// Android can leave a gap after the keyboard closes, so the room for it is only made while it is open.
export function useTyping(){
 const [on,set]=useState(false)
 useEffect(()=>{const a=Keyboard.addListener('keyboardDidShow',()=>set(true)),b=Keyboard.addListener('keyboardDidHide',()=>set(false));return ()=>{a.remove();b.remove()}},[])
 return Platform.OS==='ios'||on
}
export function Page({title,children,dark,back,footer,hero}:{title?:string;children:ReactNode;dark?:boolean;back?:()=>void;footer?:ReactNode;hero?:ReactNode}){
 const {s,mode,armed,t}=useApp()
 const {fontScale}=useWindowDimensions(),typing=useTyping()
 const bg=c.paper,fixed=!!dark||fontScale<=1.35
 const foot=!!footer&&<View style={{gap:8,paddingHorizontal:fixed?20:0,paddingTop:8,paddingBottom:fixed?10:0,width:'100%',maxWidth:600,alignSelf:'center'}}>{footer}</View>
 return <SafeAreaView edges={hero?['bottom','left','right']:['top','bottom','left','right']} style={{flex:1,backgroundColor:bg}}>
 <StatusBar style="light"/>
 <KeyboardAvoidingView behavior="padding" enabled={typing} style={st.grow}>
 {hero}
 <ScrollView keyboardShouldPersistTaps="handled" style={[st.grow,!!hero&&{marginTop:-26,borderTopLeftRadius:26,borderTopRightRadius:26,backgroundColor:bg}]} contentContainerStyle={{paddingHorizontal:20,paddingTop:hero?20:8,paddingBottom:16,flexGrow:1,gap:16,maxWidth:600,width:'100%',alignSelf:'center'}}>
 {title&&<View style={{gap:4}}><Pressable accessibilityLabel={t('Back')} accessibilityRole="button" onPress={back??(()=>router.canGoBack()?router.back():router.replace('/'))} style={{width:56,height:56,justifyContent:'center'}}><Icon name="back"/></Pressable>
 <T bold size={34} accessibilityRole="header">{title}</T></View>}
 {(s.data.pending?s.data.pending.body.demo:armed&&mode==='drop')&&<T center medium size={14} color={dark?c.warm:c.amber}>{t('TEST · Drop test')}</T>}
 {s.storageError&&<T color={dark?c.warm:c.amber}>{t('Cannot save on this phone. Keep the app open.')}</T>}
 {children}
 {!fixed&&foot}
 </ScrollView>{fixed&&foot}</KeyboardAvoidingView></SafeAreaView>
}
// Kept together and left to right inside an Urdu sentence.
export const time=(iso:string)=>'\u2066'+new Date(iso).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})+'\u2069'
