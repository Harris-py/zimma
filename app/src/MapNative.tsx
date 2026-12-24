import {Component,useEffect,useRef,type ReactNode} from 'react'
import {View} from 'react-native'
import MapView,{Marker} from 'react-native-maps'
import type {Point} from '../../shared/types'
import {useApp} from './runtime'
import {Icon,c} from './ui'
class Boundary extends Component<{children:ReactNode;other:ReactNode}>{
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){return this.state.failed?this.props.other:this.props.children}
}
const coords=(p:Point)=>({latitude:p.lat,longitude:p.lng})
export default function MapNative({point,unit,seen,height,pick,other}:{point:Point;unit?:Point;seen?:Point;height:number;pick?:(p:Point)=>void;other:ReactNode}){
 const {t}=useApp()
 const map=useRef<MapView>(null)
 // `unit` is where the server says it is. `seen` is where the marker is drawn while it glides there.
 const mid=unit?{lat:(point.lat+unit.lat)/2,lng:(point.lng+unit.lng)/2}:point
 const span=unit?Math.max(.008,Math.abs(point.lat-unit.lat)*2,Math.abs(point.lng-unit.lng)*2):.012
 const region={...coords(mid),latitudeDelta:span,longitudeDelta:span},first=useRef(region)
 useEffect(()=>{if(!pick)map.current?.animateToRegion(region,700)},[mid.lat,mid.lng,span,pick])
 return <Boundary other={other}><MapView ref={map} userInterfaceStyle="light" style={{height}} initialRegion={first.current} scrollEnabled={!!pick} zoomEnabled={!!pick} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
  onPress={e=>{const v=e.nativeEvent.coordinate;pick?.({lat:v.latitude,lng:v.longitude})}}>
 <Marker title={t('Help here')} coordinate={coords(point)} pinColor={c.red}/>
 {seen&&<Marker title={t('Ambulance')} coordinate={coords(seen)} anchor={{x:.5,y:.5}} zIndex={2}>
 <View style={{width:46,height:46,borderRadius:23,borderWidth:3,borderColor:'white',backgroundColor:c.moving,alignItems:'center',justifyContent:'center'}}><Icon name="ambulance" color="white" size={24}/></View></Marker>}
 </MapView></Boundary>
}
