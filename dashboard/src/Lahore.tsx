import {memo,useEffect,useRef,useState} from 'react'
import maplibregl,{type GeoJSONSource,type Map as GLMap,type StyleSpecification} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

import {Building2,Crosshair,Hospital as Clinic,MapPin,Plus,Minus,X,Focus,Landmark,Droplet,Info,TriangleAlert,Check} from 'lucide-react'
import type {Point,Emergency,Unit,Hospital,Junction,Route} from '../../shared/types'
import type {BloodPlace} from './next'
import {UnitIcon,Shape,Signal} from './ui'
import {unitText,teams} from './rules'
import {center,coords,demoName,done,mapData,placeName,position,statuses,words} from './model'
import {bearing} from './visual'
import {placeKinds,showPlaces,type PlaceKind} from './places'
import {t} from './strings'

// Joins and orders Urdu letters on the map. Without it لاہور is drawn backwards.
if(maplibregl.getRTLTextPluginStatus()==='unavailable')
  maplibregl.setRTLTextPlugin(new URL('/map/rtl-text.js',location.href).href,true).catch(()=>{})

type Props={emergencies:Emergency[];units:Unit[];hospitals:Hospital[];selected?:Emergency;select:(id:string)=>void;picking:boolean;point?:Point;pick:(p:Point)=>void;
  route?:Route;lines?:[number,number][][];junctions?:Junction[];banks?:BloodPlace[];locked?:boolean;legend?:boolean;padLeft?:number;padRight?:number;extras?:boolean}
type Cluster=Point&{id:number;count:number}
type Move={from:Point;to:Point;at:number;turn:number;now:Point}
const styleUrl='https://tiles.openfreemap.org/styles/dark'
const motion=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches
const blank:StyleSpecification={version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#111113'}}]}
const zoomTime=(n=450)=>motion()?n:0
const DRIVE=1100
// Moving dashes along the road. One full set is eight small steps.
const dashes=Array.from({length:8},(_,i)=>{const a=i*.5;return a<2?[0,a,2,2-a]:[a-2,2,4-a,0]})

// The HTML overlay keeps icons and clusters independent of remote glyphs and sprites.
function Lahore(props:Props){
  const {emergencies,units,hospitals,selected,picking,point,select,pick,route,lines,junctions=[],banks=[],locked=false,legend=true,padLeft=0,padRight=0,extras=false}=props
  const root=useRef<HTMLDivElement>(null)
  const overlay=useRef<HTMLDivElement>(null)
  const [map,ready]=useState<GLMap>()
  const [plain,fallback]=useState(false)
  const [webgl,setWebgl]=useState(true)
  const [tilted,tilt]=useState(false)
  const [info,inspect]=useState('')
  const [wanted,setFocus]=useState(false)
  const [placesOn,placesShow]=useState(false)
  const [spot,touch]=useState<PlaceKind>()
  const [groups,group]=useState<{clusters:Cluster[];ids:Set<string>}>()
  const latest=useRef(props);latest.current=props
  const lastPoints=useRef('')
  const moves=useRef(new Map<string,Move>())
  const data=mapData(emergencies,selected,hospitals)
  const focusId=selected?.id
  const focus=(wanted||locked)&&!!selected
  const clustered=!focus&&data.points.features.length>=14&&webgl
  const road=route?.source==='osrm'
  const drawn=lines??(route?[route.line]:data.line.features.map(f=>f.geometry.coordinates as [number,number][]))
  const drawnKey=JSON.stringify(drawn.map(l=>[l.length,l[0],l.at(-1)]))
  const update=useRef<()=>void>(()=>{})
  useEffect(()=>{
    let disposed=false,m:GLMap|undefined
    const node=root.current!
    async function start(){
      let style=blank
      try{
        const res=await fetch(styleUrl,{signal:AbortSignal.timeout(4500)})
        if(!res.ok)throw Error()
        style=await res.json()
      }catch{if(!disposed)fallback(true)}
      if(disposed)return
      try{
        m=new maplibregl.Map({container:node,style,center:coords(center),zoom:11.5,attributionControl:false,renderWorldCopies:false})
      }catch{setWebgl(false);fallback(true);return}
      const map=m
      const resize=new ResizeObserver(()=>map.resize())
      resize.observe(node)
      map.on('remove',()=>resize.disconnect())
      map.on('error',ev=>{if(!disposed&&('sourceId' in ev||ev.error.message.includes('openfreemap')))fallback(true)})
      map.on('click',ev=>{
        inspect('')
        if(latest.current.picking){latest.current.pick({lat:ev.lngLat.lat,lng:ev.lngLat.lng});return}
        touch(map.getLayer('places')?map.queryRenderedFeatures(ev.point,{layers:['places']})[0]?.properties.kind:undefined)
      })
      map.on('move',()=>update.current())
      function clusters(){
        if(!map.getSource('calls')||!map.isSourceLoaded('calls'))return
        const ids=new Set<string>(),clusters=new Map<number,Cluster>()
        for(const f of map.querySourceFeatures('calls')){
          if(f.geometry.type!=='Point')continue
          const [lng,lat]=f.geometry.coordinates
          const {id,cluster_id,point_count}=f.properties
          if(point_count)clusters.set(cluster_id,{id:cluster_id,count:point_count,lng,lat})
          else ids.add(id)
        }
        group({clusters:[...clusters.values()],ids})
      }
      map.on('sourcedata',ev=>{if(ev.sourceId!=='calls'&&ev.sourceId!=='path'&&ev.sourceId!=='places'&&ev.tile&&!disposed)fallback(false)})
      map.on('sourcedata',ev=>{if(ev.sourceId==='calls'&&ev.isSourceLoaded)clusters()})
      map.on('moveend',clusters)
      map.once('style.load',()=>{
        if(disposed)return
        const vectorSource=style.sources?.openmaptiles?'openmaptiles':Object.entries(style.sources??{}).find(([,s])=>s.type==='vector')?.[0]
        if(vectorSource)try{map.addLayer({id:'buildings3d',type:'fill-extrusion',source:vectorSource,'source-layer':'building',minzoom:13,
          layout:{visibility:'none'},paint:{'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],9],0,'#24242b',40,'#3f3f4a'],'fill-extrusion-opacity':0,'fill-extrusion-opacity-transition':{duration:500},'fill-extrusion-vertical-gradient':true,'fill-extrusion-height':['coalesce',['get','render_height'],9],'fill-extrusion-base':['coalesce',['get','render_min_height'],0]}})}catch{/* style has no building layer */}
        const empty={type:'FeatureCollection' as const,features:[]}
        map.addSource('calls',{type:'geojson',data:empty,cluster:true,clusterRadius:35,clusterMaxZoom:15})
        map.addLayer({id:'call-index',type:'circle',source:'calls',paint:{'circle-opacity':0}})
        map.addSource('path',{type:'geojson',data:empty})
        const layout={'line-cap':'round' as const,'line-join':'round' as const}
        map.addLayer({id:'path-edge',type:'line',source:'path',layout,paint:{'line-color':'#0a0a0b','line-width':9,'line-opacity':.85}})
        map.addLayer({id:'path',type:'line',source:'path',layout,paint:{'line-color':'#6ea8dc','line-width':5}})
        map.addLayer({id:'path-flow',type:'line',source:'path',paint:{'line-color':'#f5f2f1','line-width':2,'line-dasharray':[0,2,2,0]}})
        ready(map)
      })
    }
    void start()
    return ()=>{disposed=true;ready(undefined);m?.remove()}
  },[])
  useEffect(()=>{
    if(!map)return
    const hash=JSON.stringify(data.points)
    if(lastPoints.current===hash)return
    map.getSource<GeoJSONSource>('calls')?.setData(data.points);lastPoints.current=hash
  },[map,emergencies,focusId])
  useEffect(()=>{
    if(!map)return
    map.getSource<GeoJSONSource>('path')?.setData({type:'FeatureCollection',features:drawn.map(line=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:line}}))})
    // A guess in a straight line looks like a guess: thin and broken.
    const guess=!road&&!lines
    map.setPaintProperty('path','line-width',guess?2.5:5);map.setPaintProperty('path','line-dasharray',guess?[1,2]:undefined);map.setPaintProperty('path-edge','line-width',guess?0:9)
    map.setLayoutProperty('path-flow','visibility',guess||!drawn.length?'none':'visible')
    if(guess||!drawn.length||!motion())return
    let step=0
    const timer=setInterval(()=>{if(document.visibilityState==='visible'&&!map.isMoving())map.setPaintProperty('path-flow','line-dasharray',dashes[step=(step+1)%dashes.length])},90)
    return ()=>clearInterval(timer)
  },[map,drawnKey,road])
  const hospitalId=selected?.hospital?.id,status=selected?.status
  // Panels float over the map. The middle of the map is the middle of the part you can see.
  const padding={left:padLeft,right:padRight,top:0,bottom:0}
  useEffect(()=>{if(map&&(padLeft||padRight||map.getPadding().left||map.getPadding().right))map.easeTo({padding,duration:zoomTime()})},[map,padLeft,padRight])
  // Follow the pin when the place itself changes, not on every small GPS step.
  const placeKey=selected&&selected.lat.toFixed(2)+','+selected.lng.toFixed(2)
  useEffect(()=>{
    if(!map||!selected)return
    if(!focus){map.easeTo({center:coords(selected),zoom:Math.max(map.getZoom(),13),padding,duration:zoomTime()});return}
    map.setPadding(padding)
    const box=new maplibregl.LngLatBounds(coords(selected),coords(selected))
    if(selected.unit&&!done(selected))box.extend(coords(selected.unit))
    const h=hospitals.find(h=>h.id===hospitalId);if(h)box.extend(coords(h))
    route?.line.forEach(p=>box.extend(p))
    const small=map.getContainer().clientWidth<500
    map.fitBounds(box,{padding:small?{top:60,bottom:84,left:70,right:70}:{top:80,bottom:80,left:90,right:90},maxZoom:15.5,duration:zoomTime(700)})
  },[map,focusId,focus,hospitalId,status,!!route,placeKey])
  useEffect(()=>{
    if(!map||!junctions.length&&!lines?.length)return
    const box=new maplibregl.LngLatBounds();lines?.flat().forEach(p=>box.extend(p));junctions.forEach(j=>box.extend(coords(j)))
    if(!box.isEmpty())map.fitBounds(box,{padding:60,maxZoom:14.5,duration:zoomTime(700)})
  },[map,lines?.length])
  useEffect(()=>{if(map)void showPlaces(map,placesOn);if(!placesOn)touch(undefined)},[map,placesOn])
  // Escape leaves focus mode.
  useEffect(()=>{
    if(!wanted)return
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setFocus(false)}
    addEventListener('keydown',key);return ()=>removeEventListener('keydown',key)
  },[wanted])
  // Units glide between two known places, and point where they are going.
  useEffect(()=>{
    const now=performance.now(),known=moves.current,ids=new Set(units.map(u=>u.id))
    for(const id of known.keys())if(!ids.has(id))known.delete(id)
    for(const u of units){
      const old=known.get(u.id),to={lng:u.lng,lat:u.lat}
      if(old&&old.to.lng===to.lng&&old.to.lat===to.lat)continue
      const target=emergencies.find(e=>e.id===u.emergencyId)
      const from=old?.now??to,turn=old?bearing(old.to,to):target?bearing(to,target):-1
      known.set(u.id,{from,to,at:old&&motion()?now:0,turn,now:old&&motion()?from:to})
    }
  },[units])
  // Zoomed out, the smaller hospitals are dots so the emergencies stay easy to see.
  useEffect(()=>{
    if(!map)return
    const size=()=>overlay.current?.classList.toggle('far',map.getZoom()<13)
    size();map.on('zoom',size)
    return ()=>{map.off('zoom',size)}
  },[map])
  useEffect(()=>{
    if(!map)return
    // Read the elements once after each draw, then only write positions while the map or a unit moves.
    const parts=[...overlay.current?.querySelectorAll<HTMLElement>('[data-lng]')??[]].map(el=>({el,move:moves.current.get(el.dataset.unit??''),nose:el.querySelector<HTMLElement>('.nose'),lng:Number(el.dataset.lng),lat:Number(el.dataset.lat)}))
    const place=()=>{
      const turn=map.getBearing()
      for(const p of parts){
        const {x,y}=map.project(p.move?coords(p.move.now):[p.lng,p.lat])
        p.el.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translate(-50%,-50%)'
        if(p.nose&&p.move)p.nose.style.transform='rotate('+(p.move.turn-turn)+'deg)'
      }
    }
    update.current=place
    let frame=0
    const glide=(time:number)=>{
      let going=false
      for(const {move:m} of parts)if(m&&m.at){
        const f=Math.min(1,Math.max(0,(time-m.at)/DRIVE))
        m.now={lng:m.from.lng+(m.to.lng-m.from.lng)*f,lat:m.from.lat+(m.to.lat-m.from.lat)*f}
        if(f<1)going=true;else m.at=0
      }
      place()
      if(going)frame=requestAnimationFrame(glide)
    }
    glide(performance.now())
    return ()=>cancelAnimationFrame(frame)
  })
  function move3D(value:boolean){
    if(!map||!map.getLayer('buildings3d'))return
    if(value)map.setLayoutProperty('buildings3d','visibility','visible')
    map.setPaintProperty('buildings3d','fill-extrusion-opacity',value?.8:0)
    if(!value)setTimeout(()=>{if(map.getPitch()<5&&map.getLayer('buildings3d'))map.setLayoutProperty('buildings3d','visibility','none')},900)
    map.easeTo({pitch:value?58:0,bearing:value?-18:0,center:coords(latest.current.selected??map.getCenter()),zoom:value?Math.max(map.getZoom(),15.4):Math.min(map.getZoom(),12.5),duration:zoomTime(1000),easing:x=>1-(1-x)**3})
    tilt(value)
  }
  const fallbackXY=(p:Point)=>({left:(50+(p.lng-center.lng)*360)+'%',top:(50-(p.lat-center.lat)*260)+'%'})
  function location(p:Point){
    return {'data-lng':p.lng,'data-lat':p.lat,style:!map?{...fallbackXY(p),transform:'translate(-50%,-50%)'}:undefined}
  }
  const hospital=hospitals.find(h=>h.id===info),unit=units.find(u=>u.id===info),bank=banks.find(b=>b.id===info)
  const markers=emergencies.filter(e=>e.id===focusId||(!done(e)&&(!clustered||!groups||groups.ids.has(e.id))))
  const dim=(on:boolean)=>focus&&!on?' dim':''
  return <section className={'map '+(picking?'picking':'')+(focus?' focus':'')} aria-label={t('Lahore map')}>
    <div ref={root} className="map-canvas" dir="ltr"/>
    {!webgl&&<div className="absolute inset-0" dir="ltr" onClick={ev=>{
      const b=ev.currentTarget.getBoundingClientRect()
      if(picking)pick({lng:center.lng+((ev.clientX-b.left)/b.width*100-50)/360,lat:center.lat-((ev.clientY-b.top)/b.height*100-50)/260})
    }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full">
        {drawn.map((l,i)=><polyline key={i} fill="none" stroke="#6ea8dc" strokeWidth=".5" strokeDasharray="1" points={l.map(([lng,lat])=>{const p=fallbackXY({lng,lat});return parseFloat(p.left)+','+parseFloat(p.top)}).join(' ')}/>)}
      </svg>
    </div>}
    <div className="overlay" ref={overlay} dir="ltr">
      {banks.map(b=><button {...location(b)} className={'marker bank'+dim(false)} key={b.id} title={b.name} aria-label={b.name} onClick={()=>inspect(b.id)}><Droplet/></button>)}
      {hospitals.map(h=>{const down=h.majorIncident,mine=h.id===hospitalId;const name=demoName(h.name)+' · '+(down?t('Major incident at this hospital'):words(h.status));return <button {...location(h)} className={'marker facility '+(!mine&&!down&&h.services.length<5?'small ':'')+(down?'help':h.status==='call_first'?'warn':'safe')+(mine?' mine':'')+dim(mine)} key={h.id} title={name} aria-label={name} onClick={()=>inspect(h.id)}><Clinic/><i aria-hidden="true">{down?<TriangleAlert/>:h.status==='call_first'?'!':<Check/>}</i>{focus&&mine&&<b className="tag" dir="auto">{demoName(h.name)}</b>}</button>})}
      {units.filter(u=>u.onDuty||u.busy).map(u=>{const mine=u.id===selected?.unit?.id;return <button {...location(u)} data-unit={u.id} className={'marker truck '+(u.busy?'moving':'ready')+dim(mine)} key={u.id} title={u.label+' · '+unitText(u)+' · '+(u.busy?t('On a call'):t('Free'))} onClick={()=>inspect(u.id)}>{u.busy&&<i className="nose"/>}<UnitIcon kind={u.kind}/>{(focus&&mine||lines)&&<b className="tag" dir="auto">{u.label}</b>}</button>})}
      {clustered&&groups?.clusters.map(c=><button key={c.id} className="marker cluster" {...location(c)} title={t('Zoom in to {n} emergencies',{n:c.count})} onClick={async()=>{
        const zoom=await map?.getSource<GeoJSONSource>('calls')?.getClusterExpansionZoom(c.id)
        if(zoom)map?.easeTo({center:coords(c),zoom,duration:zoomTime()})
      }}>{c.count}</button>)}
      {junctions.map(j=><button {...location(j)} key={j.id} className={'marker junction '+j.state} title={(j.name??t('Signal'))+' · '+words(j.state)} onClick={()=>select(j.id)}><Signal state={j.state}/></button>)}
      {markers.map(e=><button {...location(e)} key={e.id} className={'marker hotspot'+(e.status==='open'?' waiting':'')+(e.id===focusId?' chosen':'')+dim(e.id===focusId)} title={[placeName(e.place),e.code,t(statuses[e.status])].filter(Boolean).join(' · ')} onClick={()=>{inspect('');select(e.id)}}><Shape status={e.status} kind={e.kind} size={e.id===focusId?44:32}/></button>)}
      {picking&&point&&<span {...location(point)} className="marker picked"><MapPin/></span>}
    </div>
    <div className="map-tools">
      {map&&<>
        <button aria-label={t('Zoom in')} onClick={()=>map.zoomIn({duration:zoomTime()})}><Plus/></button>
        <button aria-label={t('Zoom out')} onClick={()=>map.zoomOut({duration:zoomTime()})}><Minus/></button>
        <button title={t('Back to the middle')} aria-label={t('Back to the middle')} onClick={()=>map.easeTo({center:coords(selected??center),zoom:tilted?15.6:11.5,bearing:0,duration:zoomTime()})}><Crosshair/></button>
        {map.getLayer('buildings3d')&&<button aria-pressed={tilted} title={t('3D buildings')} aria-label={t('3D buildings')} onClick={()=>move3D(!tilted)}><Building2/>3D</button>}
        {extras&&<button aria-pressed={placesOn} title={t('Places')} aria-label={t('Places: fire, police, railway crossings, helipads')} onClick={()=>placesShow(!placesOn)}><Landmark/></button>}
      </>}
    </div>
    {selected&&!picking&&!locked&&<button className="focus-button" aria-pressed={wanted} onClick={()=>setFocus(!wanted)}><Focus/>{wanted?t('Show all'):t('Focus')}</button>}
    {(picking||!map&&!plain||plain||drawn.length>0)&&<div className="map-label">{picking?t('Tap the map to place the caller'):!map&&!plain?t('Loading map…'):plain?t('No street map. Positions still work.'):road||lines?<>{route&&<b>{t('{n} km',{n:route.km.toFixed(1)})} · {t('about {n} min',{n:Math.round(route.min)})}</b>}<span>{t('Without live traffic')}</span></>:t('Straight line, not the road')}</div>}
    {(hospital||unit||bank)&&<div className="map-info card">
      <button className="tiny end" onClick={()=>inspect('')} aria-label={t('Close')}><X/></button>
      {hospital?<><b dir="auto">{demoName(hospital.name)}</b><div>{hospital.majorIncident?t('Major incident at this hospital'):words(hospital.status)}{hospital.safetyNet?' · '+t('Always open for emergencies'):''}</div><small className="block">{hospital.services.map(words).join(', ')}</small>{!!hospital.teams?.length&&<small className="block">{t('Team available')}: {hospital.teams.map(k=>t(teams[k as keyof typeof teams]??k)).join(', ')}</small>}</>
        :unit?<><b dir="auto">{unit.label}</b><div>{unit.busy?t('On a call'):t('Free')} · {unit.service}</div><div>{unitText(unit)}</div><small><bdi>{position(unit)}</bdi></small></>:bank&&<><b dir="auto">{bank.name}</b><div>{t('Blood bank. Phone first.')}</div></>}
    </div>}
    {spot&&!info&&<div className="map-info"><button className="tiny end" onClick={()=>touch(undefined)} aria-label={t('Close')}><X/></button><b>{t(placeKinds[spot])}</b><div>{t('Only a mark on the map. We do not know if it is open.')}</div></div>}
    {legend&&!focus&&<details className="legend" ><summary><Info/>{t('What the shapes mean')}</summary><ul>
      {(['open','checking','assigned','on_scene','to_hospital'] as const).map(k=><li key={k}><Shape status={k} size={16}/>{t(statuses[k])}</li>)}
      <li><i className="key-unit"/>{t('Unit')}</li><li><i className="key-place"/>{t('Hospital')}</li>{banks.length>0&&<li><Droplet/>{t('Blood bank')}</li>}
    </ul></details>}
    <div className="map-credit" dir="ltr"><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></div>
  </section>
}
// The clock ticks every second around the map. Draw again only when the data changed.
export default memo(function Fresh(p:Props&{lang?:string}){return <Lahore {...p}/>},(a,b)=>(Object.keys({...a,...b}) as (keyof typeof a)[]).every(k=>typeof a[k]==='function'||a[k]===b[k]))
