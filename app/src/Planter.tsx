import {useEffect,useRef,useState} from 'react'
import {AccessibilityInfo,Animated,Easing,View} from 'react-native'
import Svg,{Circle,Ellipse,Path,Rect} from 'react-native-svg'
import Flag from './Flag'
// A small helper drops in, plants the flag, waves and steps aside. Two seconds, once. With reduced motion the flag is just there.
export default function Planter({size,play,done}:{size:number;play:boolean;done:()=>void}){
 const [go,start]=useState<boolean|undefined>(play?undefined:false),v=useRef(new Animated.Value(0)).current
 const end=useRef(done);end.current=done
 useEffect(()=>{
  if(go===false)return
  let dead=false
  const finish=()=>{if(!dead){start(false);end.current()}}
  if(go===undefined)AccessibilityInfo.isReduceMotionEnabled().then(still=>{if(dead)return;if(still)finish();else start(true)}).catch(finish)
  else Animated.timing(v,{toValue:1,duration:2100,easing:Easing.linear,useNativeDriver:true}).start(r=>{if(r.finished)finish()})
  return ()=>{dead=true;v.stopAnimation()}
 },[go,v])
 if(!go)return go===false?<Flag size={size}/>:<View style={{height:size}}/>
 const at=(inputRange:number[],outputRange:number[]|string[])=>v.interpolate({inputRange,outputRange:outputRange as number[],extrapolate:'clamp'})
 const h=size*.8,w=h*.8,part={position:'absolute',left:0,top:0,width:w,height:h} as const
 const swing=at([0,.44,.5,.56,.62,.68,.74,.8,1],['15deg','15deg','150deg','115deg','155deg','115deg','155deg','15deg','15deg'])
 return <View pointerEvents="none" style={{width:size*1.3,height:size,direction:'ltr'}}>
 <Flag size={size} carry={{lift:{transform:[
  {translateX:at([0,.33,.4],[-size*.09,-size*.09,0])},
  {translateY:at([0,.16,.21,.25,.33,.4,.43,.46],[-size*1.7,-size*.12,-size*.12,-size*.12,-size*.36,0,-size*.03,0])},
  {rotate:at([0,.25,.33,.4],['-14deg','-14deg','-20deg','0deg'])}]},ground:at([.38,.44],[0,1])}}/>
 <Animated.View style={{position:'absolute',left:size*.65-size*.3,bottom:-size*.08,width:size*.6,height:size*.16,borderRadius:'50%',borderWidth:2,borderColor:'white',opacity:at([.39,.4,.56],[0,.9,0]),transform:[{scale:at([.39,.56],[.2,1.5])}]}}/>
 <Animated.View style={{position:'absolute',left:size*.65-w*.88,bottom:-size*.03,width:w,height:h,transformOrigin:'50% 100%',opacity:at([0,.03,.9,1],[0,1,1,0]),transform:[
  {translateX:at([0,.8,.86,.93,1],[0,0,-size*.16,-size*.3,-size*.46])},
  {translateY:at([0,.16,.26,.32,.39,.8,.83,.86,.9,.93,.97,1],[-size*1.6,0,0,-size*.14,0,0,-size*.08,0,-size*.08,0,-size*.08,0])},
  {scaleY:at([.14,.17,.21,.25,.38,.41,.45],[1,.8,1.06,1,1,.86,1])}]}}>
 <Svg style={part} width={w} height={h} viewBox="0 0 80 100">
 <Ellipse cx={40} cy={96} rx={26} ry={4} fill="rgba(0,0,0,.3)"/>
 <Rect x={27} y={70} width={11} height={24} rx={5} fill="#20242c"/><Rect x={42} y={70} width={11} height={24} rx={5} fill="#0f1116"/>
 <Rect x={23} y={89} width={16} height={8} rx={4} fill="#3b414d"/><Rect x={42} y={89} width={16} height={8} rx={4} fill="#292e38"/>
 <Rect x={22} y={44} width={36} height={34} rx={14} fill="#3b5b85"/><Path d="M48 44c6 0 10 6 10 14v6c0 8-4 14-12 14 5-8 6-26 2-34" fill="#2b4568"/><Rect x={27} y={48} width={6} height={20} rx={3} fill="#6687b3"/>
 <Rect x={22} y={62} width={36} height={6} fill="#f4f4f5"/><Rect x={48} y={62} width={10} height={6} fill="#c9c9d0"/>
 <Path d="M54 52 68 60" stroke="#2b4568" strokeWidth={10} strokeLinecap="round"/><Circle cx={70} cy={61} r={5.5} fill="#b9794f"/>
 <Circle cx={40} cy={28} r={18} fill="#c98a5e"/><Path d="M48 12a18 18 0 0 1-8 34c10-5 14-22 8-34" fill="#a96d45"/>
 <Path d="M20 26a20 20 0 0 1 40 0z" fill="#fafafa"/><Path d="M46 7a20 20 0 0 1 14 19H50c1-8-1-14-4-19" fill="#cfd1d8"/><Rect x={16} y={24} width={48} height={5} rx={2.5} fill="#e4e4e7"/><Ellipse cx={31} cy={14} rx={5} ry={3} fill="white"/>
 <Circle cx={35} cy={34} r={2.4} fill="#111"/><Circle cx={47} cy={34} r={2.4} fill="#111"/><Path d="M36 39q5 5 10 0" stroke="#111" strokeWidth={2} fill="none" strokeLinecap="round"/>
 </Svg>
 <Animated.View style={{...part,transformOrigin:'32.5% 52%',transform:[{rotate:swing}]}}><Svg width={w} height={h} viewBox="0 0 80 100"><Path d="M26 52v16" stroke="#4d6f9c" strokeWidth={10} strokeLinecap="round"/><Circle cx={26} cy={72} r={5.5} fill="#c98a5e"/></Svg></Animated.View>
 </Animated.View></View>
}
