import {useEffect,useRef,useState} from 'react'
import {View} from 'react-native'
import Svg,{Circle,Line} from 'react-native-svg'
import type {Point} from '../../shared/types'
import {canMap} from './device'
import {distance} from './domain'
import {bearing,glide} from './find'
import {useApp} from './runtime'
import {Icon,Pulse,T,c,useStill} from './ui'
import MapNative from './MapNative'

// Follows the server's position over three seconds instead of jumping.
function useGlide(to?:Point){
 const still=useStill(),[at,set]=useState(to),now=useRef(to)
 useEffect(()=>{
  const from=now.current
  if(!to||!from||still||distance(from,to)>20){now.current=to;set(to);return}
  if(from.lat===to.lat&&from.lng===to.lng)return
  const start=Date.now()
  const timer=setInterval(()=>{const k=(Date.now()-start)/3000;now.current=glide(from,to,k);set(now.current);if(k>=1)clearInterval(timer)},66)
  return ()=>clearInterval(timer)
 },[to?.lat,to?.lng,still])
 return at
}
// Without a map: true direction and true straight-line distance, with the person in the middle.
function Radar({point,unit,height}:{point:Point;unit?:Point;height:number}){
 const {t}=useApp()
 const [width,set]=useState(360)
 const km=unit?distance(point,unit):0
 const step=[.1,.25,.5,1,2,5,10,25].find(v=>v*2.2>=km)??50
 const cy=height/2+4,r=Math.min(width/2,cy)-34,cx=width/2,k=Math.min(1,km/(step*2.2)),a=unit?bearing(point,unit)*Math.PI/180:0
 const x=cx+Math.sin(a)*r*k,y=cy-Math.cos(a)*r*k
 return <View onLayout={e=>set(e.nativeEvent.layout.width)} style={{height,backgroundColor:'#eceef1',direction:'ltr',overflow:'hidden'}}>
 <Svg width={width} height={height} style={{position:'absolute'}}>{[1,2].map(n=><Circle key={n} cx={cx} cy={cy} r={r*n/2.2} fill="none" stroke="#d3d6dc" strokeWidth={1.5}/>)}
 {unit&&<Line x1={cx} y1={cy} x2={x} y2={y} stroke={c.moving} strokeWidth={3} strokeDasharray={[2,8]} strokeLinecap="round"/>}</Svg>
 {unit&&height>150&&<View style={{position:'absolute',left:14,top:46}}><T size={13} color={c.muted}>{t('Straight line, not the road.')}</T></View>}
 <View accessible accessibilityLabel={t('Help here')} style={{position:'absolute',left:cx-22,top:cy-22,width:44,height:44,alignItems:'center',justifyContent:'center'}}>
 <Pulse size={40} color={c.red}/><View style={{width:40,height:40,borderRadius:20,backgroundColor:c.red,borderWidth:3,borderColor:'white',alignItems:'center',justifyContent:'center'}}><Icon name="pin" color="white" size={20}/></View></View>
 {unit&&<View accessible accessibilityLabel={t('Ambulance')} style={{position:'absolute',left:x-24,top:y-24,width:48,height:48,borderRadius:24,backgroundColor:c.moving,borderWidth:3,borderColor:'white',alignItems:'center',justifyContent:'center'}}><Icon name="ambulance" color="white" size={25}/></View>}
 </View>
}
export default function Map({point,unit,height,pick}:{point:Point;unit?:Point;height:number;pick?:(p:Point)=>void}){
 const seen=useGlide(unit),radar=<Radar point={point} unit={unit&&(seen??unit)} height={height}/>
 return canMap?<MapNative point={point} unit={unit} seen={unit&&(seen??unit)} height={height} pick={pick} other={radar}/>:pick?null:radar
}
