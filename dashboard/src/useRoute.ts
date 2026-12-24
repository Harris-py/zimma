import {useEffect,useState} from 'react'
import {api} from './api'
import type {Emergency,Route} from '../../shared/types'

// A corrected patient location drops the old road at once.
// The road line for one emergency. No route, or an older server: the map keeps its plain straight line.
export function useRoute(e:Emergency|undefined,token:string){
  const [kept,set]=useState<{key:string;route?:Route}>()
  const key=e&&['assigned','to_hospital'].includes(e.status)&&e.unit?e.id+e.status+(e.hospital?.id??'')+(e.status==='assigned'?e.lat.toFixed(3)+e.lng.toFixed(3):''):''
  useEffect(()=>{
    if(!key)return
    let on=true
    const load=()=>api.call<Route>('/emergencies/'+e!.id+'/route',token).then(r=>{if(on&&Array.isArray(r.line)&&r.line.length>1)set({key,route:r})}).catch(()=>{})
    void load()
    const timer=setInterval(load,15000)
    return ()=>{on=false;clearInterval(timer)}
  },[key,token])
  return kept?.key===key?kept.route:undefined
}
