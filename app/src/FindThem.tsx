import {useEffect,useRef,useState} from 'react'
import {Animated,BackHandler,Platform,Pressable,ScrollView,StyleSheet,View,useWindowDimensions} from 'react-native'
import {SafeAreaView} from 'react-native-safe-area-context'
import {StatusBar} from 'expo-status-bar'
import {Camera,CameraView} from 'expo-camera'
import * as Location from 'expo-location'
import {DeviceMotion} from 'expo-sensors'
import type {Point} from '../../shared/types'
import {useApp} from './runtime'
import {distance} from './domain'
import {aim,bearing,calibrate,facing,metres,near,pose,turn,weak,wind,type Aim,type Pose} from './find'
import {directions} from './device'
import {Button,Icon,T,c,st} from './ui'
import Planter from './Planter'

// The motion sensor's zero: true north on Android, magnetic north to the right edge on iPhone. The compass corrects both.
const zero=Platform.OS==='ios'?270:0
export default function FindThem({point,name,close}:{point:Point;name?:string;close:()=>void}){
 const {t,fix,active,lang}=useApp()
 const {width,height,fontScale}=useWindowDimensions()
 const [space,measure]=useState(height*.35)
 const direction=lang==='ur'?'rtl':'ltr'
 const [allowed,allow]=useState(false),[broken,fail]=useState(false),[on,show]=useState(true)
 const [view,set]=useState<{aim:Aim}>(),[accuracy,quality]=useState<number>(),[compass,exists]=useState(true)
 const [asked,ask]=useState(false),[planted,plant]=useState(false),done=()=>plant(true)
 const x=useRef(new Animated.Value(width/2)).current,y=useRef(new Animated.Value(height/2)).current,dial=useRef(new Animated.Value(0)).current
 const km=fix?distance(fix,point):0,to=fix?bearing(fix,point):0
 const here=!!fix&&near(km,fix.accuracyM)
 const want=useRef({to,width,height});want.current={to,width,height}
 useEffect(()=>{
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{close();return true})
  return ()=>back.remove()
 },[close])
 useEffect(()=>{Camera.requestCameraPermissionsAsync().then(r=>allow(r.granted)).catch(()=>fail(true)).finally(()=>ask(true))},[])
 useEffect(()=>{
  if(!active)return
  let dead=false,offset:number|undefined,heading:number|undefined,moved=false,last=0,smooth:{x:number;y:number}|undefined,spun=0,p:Pose|undefined
  const subs:{remove():void}[]=[]
  function draw(){
   if(!p||offset===undefined&&heading===undefined)return
   const {to,width,height}=want.current,a=aim(p,offset??zero,to,width,height)
   // Follow quickly, without the shake of a hand.
   smooth=!smooth||Math.hypot(a.x-smooth.x,a.y-smooth.y)>width*.6?{x:a.x,y:a.y}:{x:smooth.x+(a.x-smooth.x)*.3,y:smooth.y+(a.y-smooth.y)*.3}
   x.setValue(smooth.x);y.setValue(smooth.y)
   spun+=turn(spun,a.turn)*.3;dial.setValue(spun)
   if(Date.now()-last>150){last=Date.now();set({aim:a})}
  }
  Location.watchHeadingAsync(h=>{
   heading=h.trueHeading>=0?h.trueHeading:h.magHeading;quality(h.accuracy)
   if(moved&&p)offset=calibrate(offset,heading,p)
   else{p=pose(-heading*Math.PI/180,0,0);offset=0;draw()} // compass only: read it like a flat map
  }).then(s=>{if(dead)s.remove();else subs.push(s)}).catch(()=>{if(!dead)quality(0)})
  async function motion(){
   if(!(await DeviceMotion.isAvailableAsync())||!(await DeviceMotion.requestPermissionsAsync()).granted||dead)return
   DeviceMotion.setUpdateInterval(33)
   subs.push(DeviceMotion.addListener(({rotation:r})=>{
    if(!r||dead)return
    if(!moved){moved=true;offset=zero}
    p=pose(r.alpha,r.beta,r.gamma);draw()
   }))
  }
  motion().catch(()=>{})
  const none=setTimeout(()=>{if(!p)exists(false)},4000)
  return ()=>{dead=true;clearTimeout(none);subs.forEach(s=>s.remove())}
 },[active,x,y,dial])
 const camera=allowed&&!broken&&on&&active,a=view?.aim
 const far=km>=1?t('{n} km',{n:km.toFixed(1)}):t('{n} m',{n:metres(km)})
 const words=!a?'':Math.abs(a.turn)<20?t('Straight ahead'):Math.abs(a.turn)>135?t('Turn around'):t(a.turn<0?'Turn left':'Turn right')
 const ink=camera?'white':c.ink,panel={backgroundColor:camera?'rgba(11,11,12,.72)':c.soft,borderRadius:24,padding:16}
 return <View accessibilityViewIsModal style={[StyleSheet.absoluteFill,{backgroundColor:camera?'black':'white',direction:'ltr'}]}>
 <StatusBar style={camera?'light':'dark'}/>
 {camera&&<CameraView style={StyleSheet.absoluteFill} facing="back" onMountError={()=>fail(true)}/>}
 {camera&&fix&&!here&&a&&<Animated.View pointerEvents="none" style={{position:'absolute',left:0,top:0,transform:[{translateX:x},{translateY:y}]}}>
 {a.inside?<View style={{position:'absolute',left:-104,bottom:0,width:208,alignItems:'center'}}>
 <View style={{zIndex:2,backgroundColor:c.ink,borderRadius:16,paddingHorizontal:14,paddingVertical:4,marginBottom:8}}><T bold color="white" size={22}>{far}</T></View><Planter size={km<.1?170:km<.5?140:112} play={!planted} done={done}/></View>
 :<View style={{position:'absolute',left:-34,top:-34,width:68,height:68,borderRadius:34,backgroundColor:c.red,alignItems:'center',justifyContent:'center',transform:[{rotate:a.side==='right'?'90deg':'-90deg'}]}}><Icon name="arrow" color="white" size={36}/></View>}
 </Animated.View>}
 <SafeAreaView style={{flex:1,padding:16}} pointerEvents="box-none">
 <View style={[st.row,{direction,alignItems:'flex-start'}]} pointerEvents="box-none">
 <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={close} style={{width:56,height:56,borderRadius:28,backgroundColor:panel.backgroundColor,alignItems:'center',justifyContent:'center'}}><Icon name="close" color={ink}/></Pressable>
 {fix&&!here&&compass&&weak(accuracy)&&<View style={[panel,{flexShrink:1,paddingVertical:10}]}><T size={16} medium color={camera?c.warm:c.amber} accessibilityLiveRegion="polite">{t('Compass weak. Wave the phone in an 8')}</T></View>}
 </View>
 <View onLayout={e=>measure(e.nativeEvent.layout.height)} style={[st.grow,{alignItems:'center',justifyContent:'center'}]} pointerEvents="none">
 {!camera&&fix&&compass&&!here&&a&&<Animated.View style={{width:Math.min(200,space*.56),height:Math.min(200,space*.56),borderRadius:100,backgroundColor:c.red,alignItems:'center',justifyContent:'center',transform:[{rotate:dial.interpolate({inputRange:[-3600,3600],outputRange:['-3600deg','3600deg']})}]}}><Icon name="arrow" color="white" size={Math.min(120,space*.34)}/></Animated.View>}
 {fix&&here&&asked&&<Planter size={Math.min(180,space*.77)} play={!planted} done={done}/>}
 {!camera&&asked&&fix&&!here&&<View style={{marginTop:compass?space*.06:0}}><Planter size={Math.min(110,space*.31)} play={!planted} done={done}/></View>}
 </View>
 <ScrollView style={{flexGrow:0,maxHeight:'60%',direction}} contentContainerStyle={[panel,{gap:10}]}>
 {!fix?<T color={ink}>{t('Your location is needed to show the way.')}</T>:<View accessible accessibilityLiveRegion="polite" style={{alignItems:'center'}}>
 <T bold center size={here?28:44} color={ink}>{here?t('You are close. Look around.'):far}</T>
 {!here&&<T medium center size={20} color={ink}>{compass?words:t('This phone has no compass. Go {way}.',{way:t(wind(to))})}</T>}</View>}
 {!!name&&<T center size={15} color={camera?'#e4e4e7':c.muted}>{name}</T>}
 <T center size={14} color={camera?'#e4e4e7':c.muted}>{t('Watch the road, not the screen.')}</T>
 <View style={fontScale>1.2?{gap:8}:st.row}>{allowed&&!broken&&<Button style={fontScale>1.2?{}:st.grow} label={t(on?'Hide camera':'Use camera')} fill={camera?c.shade:'white'} color={ink} onPress={()=>show(!on)}/>}
 <Button style={fontScale>1.2?{}:st.grow} label={t('Open directions')} fill={camera?'white':c.ink} color={camera?c.ink:'white'} onPress={()=>directions(point,t)}/></View>
 </ScrollView>
 </SafeAreaView></View>
}
