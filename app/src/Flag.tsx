import {useEffect,useRef} from 'react'
import {Animated,Easing,View} from 'react-native'
import Svg,{Ellipse} from 'react-native-svg'
import {c,Pulse,useLoop,useStill} from './ui'
const strips=9,steps=12
// A waving flag on a pole. `carry` lets the small figure hold it before it is planted. `size` is its height. The foot of the pole is the bottom centre. On screen only.
export default function Flag({size,drop,carry}:{size:number;drop?:boolean;carry?:{lift:object;ground:Animated.AnimatedInterpolation<number>}}){
 const wind=useLoop(1500),still=useStill()
 const fall=useRef(new Animated.Value(drop?0:1)).current
 useEffect(()=>{
  if(!drop)return
  if(still){fall.setValue(1);return}
  Animated.timing(fall,{toValue:1,duration:520,easing:Easing.out(Easing.bounce),useNativeDriver:true}).start()
 },[drop,still,fall])
 const w=size*.56,h=size*.36,pole=Math.max(2,size*.035)
 return <View pointerEvents="none" style={{width:size*1.3,height:size,alignItems:'center',justifyContent:'flex-end',direction:'ltr'}}>
 <Animated.View style={{position:'absolute',bottom:-size*.06,alignItems:'center',justifyContent:'center',opacity:carry?.ground??1}}>
 {!drop&&<Pulse size={size*.24} color={c.red}/>}
 <Svg width={size*.5} height={size*.16}><Ellipse cx={size*.25} cy={size*.08} rx={size*.2} ry={size*.05} fill="rgba(0,0,0,.35)"/></Svg></Animated.View>
 <Animated.View style={{width:pole,height:size*.98,borderRadius:pole,backgroundColor:'white',borderWidth:size>60?1:0,borderColor:'#c9c9d0',
  opacity:fall.interpolate({inputRange:[0,.2,1],outputRange:[0,1,1]}),transform:[{translateY:fall.interpolate({inputRange:[0,1],outputRange:[-size*.9,0]})}],...carry?.lift}}>
 <View style={{position:'absolute',left:pole,top:size*.03,flexDirection:'row',width:w,height:h}}>
 {Array.from({length:strips},(_,i)=>{
  const at=Array.from({length:steps+1},(_,k)=>k/steps),wave=(p:number)=>Math.sin(2*Math.PI*(p-i/strips))
  return <Animated.View key={i} style={{width:w/strips+.6,marginEnd:-.6,height:h,backgroundColor:c.red,transform:[{translateY:wind.interpolate({inputRange:at,outputRange:at.map(p=>wave(p)*size*.03*(i/strips+.1))})}]}}>
  <Animated.View style={{flex:1,backgroundColor:'black',opacity:wind.interpolate({inputRange:at,outputRange:at.map(p=>.11+.11*Math.cos(2*Math.PI*(p-i/strips)))})}}/>
  </Animated.View>})}
 </View></Animated.View></View>
}
