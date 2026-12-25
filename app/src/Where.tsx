import {useMemo} from 'react'
import {View} from 'react-native'
import type {Emergency,Point} from '../../shared/types'
import {useApp} from './runtime'
import {placeOf} from './places'
import {Hint,T,c} from './ui'
// The server's name if there is one, else the phone's own list. Rounded, so it does not search again for every step.
export function usePlace(at?:Point&{accuracyM?:number},given?:Emergency['place']){
 const {lang}=useApp(),lat=at&&Math.round(at.lat*5000)/5000,lng=at&&Math.round(at.lng*5000)/5000,rough=(at?.accuracyM??0)>150?at!.accuracyM:0
 const own=useMemo(()=>given||lat===undefined||lng===undefined?undefined:placeOf({lat,lng},rough),[!given,lat,lng,rough])
 const place=given??own
 return place&&(lang==='ur'&&place.ur||place.en)
}
export default function Where({at,place,pinned}:{at:Point&{accuracyM?:number};place?:Emergency['place'];pinned?:boolean}){
 const {t}=useApp(),name=usePlace(at,place)
 return <View style={{gap:2}}><T bold size={22}>{name??t(pinned?'Pinned place':'Your location')}</T>
 {at.accuracyM!==undefined&&<Hint>{t('Correct to about {n} m',{n:Math.max(1,Math.round(at.accuracyM))})}</Hint>}
 <T selectable size={13} color={c.muted}>{'\u2066'+at.lat.toFixed(5)+', '+at.lng.toFixed(5)+'\u2069'}</T></View>
}
