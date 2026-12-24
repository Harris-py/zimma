// One pin the caller can drag. Used when the browser may not read the location by itself.
import {useEffect,useRef,useState} from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type {Point} from '../../shared/types'
import {center,coords} from './model'

const still=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
export default function PinMap({start,change}:{start?:Point;change:(p:Point)=>void}){
  const root=useRef<HTMLDivElement>(null),told=useRef(change)
  const [failed,fail]=useState(false)
  told.current=change
  useEffect(()=>{
    let map:maplibregl.Map
    try{map=new maplibregl.Map({container:root.current!,style:'https://tiles.openfreemap.org/styles/positron',center:coords(start??center),zoom:start?15.5:12,attributionControl:{compact:true},dragRotate:false})}catch{fail(true);return}
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right')
    const pin=new maplibregl.Marker({draggable:true,color:'#d92d20',scale:1.5}).setLngLat(coords(start??center)).addTo(map)
    pin.on('dragend',()=>{const {lat,lng}=pin.getLngLat();told.current({lat,lng})})
    map.on('click',e=>{pin.setLngLat(e.lngLat);told.current({lat:e.lngLat.lat,lng:e.lngLat.lng});map.easeTo({center:e.lngLat,duration:still()?0:300})})
    return ()=>map.remove()
  },[])
  return failed?<div className="pin-map none"/>:<div className="pin-map" dir="ltr" ref={root}/>
}
