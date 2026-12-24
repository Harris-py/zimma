// Routes for moving units. The outside service gets two points and nothing else, at most once a second. Off or slow: a straight line, labelled.
import type {Point,Route} from '../../shared/types.ts'
import {estimate,iso} from './view.ts'

type Line=[number,number][]
export type Fetcher=(from:Point,to:Point)=>Promise<{line:Line;km:number;min:number}>
interface Leg {to:Point;line:Line;sums:number[];km:number;min:number;at:string;used:number;places:Map<string,number>}
const scale=111195
const wide=(lat:number)=>Math.cos(lat*Math.PI/180)
const metres=(a:Point,b:Point)=>Math.hypot(a.lat-b.lat,(a.lng-b.lng)*wide(a.lat))*scale
const xy=([lng,lat]:[number,number]):Point=>({lat,lng})
function sums(line:Line){
 const out=[0]
 for(let i=1;i<line.length;i++)out.push(out[i-1]+metres(xy(line[i-1]),xy(line[i])))
 return out
}
// The nearest place on the line: how far off it, and how far along.
function project(line:Line,total:number[],p:Point){
 const w=wide(p.lat)
 let best={off:Infinity,at:0,i:0,point:line[0]}
 for(let i=0;i+1<line.length;i++){
  const [ax,ay]=[(line[i][0]-p.lng)*w,line[i][1]-p.lat],[bx,by]=[(line[i+1][0]-p.lng)*w,line[i+1][1]-p.lat]
  const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy,t=len?Math.min(1,Math.max(0,-(ax*dx+ay*dy)/len)):0
  const off=Math.hypot(ax+t*dx,ay+t*dy)*scale
  if(off<best.off)best={off,at:total[i]+t*(total[i+1]-total[i]),i,point:[line[i][0]+t*(line[i+1][0]-line[i][0]),line[i][1]+t*(line[i+1][1]-line[i][1])]}
 }
 return best
}
export const osrm=(base='https://router.project-osrm.org'):Fetcher=>async(a,b)=>{
 const pair=[a,b].map(p=>p.lng.toFixed(5)+','+p.lat.toFixed(5)).join(';')
 const res=await fetch(`${base}/route/v1/driving/${pair}?overview=full&geometries=geojson`,{signal:AbortSignal.timeout(4000),redirect:'error'})
 const r=((await res.json()) as {routes?:{distance:number;duration:number;geometry:{coordinates:Line}}[]}).routes?.[0]
 if(!res.ok||!r||r.geometry.coordinates.length<2)throw new Error('no route')
 return {line:r.geometry.coordinates,km:r.distance/1000,min:r.duration/60}
}
export function roads(fetcher?:Fetcher){
 const legs=new Map<string,Leg>(),busy=new Map<string,Promise<void>>(),failed=new Map<string,number>()
 let slot=0
 const straight=(from:Point,to:Point):Route=>{
  const {km,etaMin}=estimate(from,to)
  return {line:[[from.lng,from.lat],[to.lng,to.lat]],km,min:etaMin,source:'straight',traffic:false,at:iso()}
 }
 function held(key:string,from:Point,to:Point){
  const leg=legs.get(key)
  if(!leg||metres(leg.to,to)>50)return
  const p=project(leg.line,leg.sums,from)
  if(p.off>150)return
  leg.used=Date.now()
  return {leg,p}
 }
 // What we know right now, cut to the part still to drive. Never waits.
 function peek(key:string,from:Point,to:Point):Route{
  const h=held(key,from,to)
  if(!h)return straight(from,to)
  const {leg,p}=h,total=leg.sums.at(-1)||1,left=1-p.at/total
  return {line:[p.point,...leg.line.slice(p.i+1)],km:Math.round(leg.km*left*100)/100,min:Math.ceil(leg.min*left),source:'osrm',traffic:false,at:leg.at}
 }
 function warm(key:string,from:Point,to:Point):Promise<void>|undefined{
  if(!fetcher||held(key,from,to)||metres(from,to)<50)return
  const now=Date.now()
  if(busy.has(key))return busy.get(key)
  if((failed.get(key)??0)>now-30000||slot-now>3000)return
  const wait=Math.max(0,slot-now)
  slot=Math.max(slot,now)+1000
  const work=(async()=>{
   if(wait)await new Promise(r=>setTimeout(r,wait))
   try{
    const r=await fetcher(from,to)
    legs.set(key,{to,...r,sums:sums(r.line),at:iso(),used:Date.now(),places:new Map()})
    failed.delete(key)
   }catch{failed.set(key,Date.now())}
   for(const [k,l] of legs)if(l.used<Date.now()-600000)legs.delete(k)
   for(const [k,t] of failed)if(t<Date.now()-60000)failed.delete(k)
  })().finally(()=>busy.delete(key))
  busy.set(key,work)
  return work
 }
 return {peek,warm,
  async find(key:string,from:Point,to:Point){await warm(key,from,to);return peek(key,from,to)},
  // Places close to what is left of the route, nearest first.
  along<T extends Point&{id:string}>(key:string,route:Route,places:T[]){
   const leg=route.source==='osrm'?legs.get(key):undefined
   if(leg){
    if(!leg.places.size)for(const place of places){
     const p=project(leg.line,leg.sums,place)
     leg.places.set(place.id,p.off<=40?p.at:-1)
    }
    const done=(1-route.km/(leg.km||1))*leg.sums.at(-1)!
    return places.map(place=>({place,at:leg.places.get(place.id)!})).filter(x=>x.at>=0&&x.at>=done).map(x=>({...x,at:x.at-done})).sort((a,b)=>a.at-b.at)
   }
   const total=sums(route.line)
   return places.map(place=>({place,...project(route.line,total,place)})).filter(x=>x.off<=150&&x.at>0).sort((a,b)=>a.at-b.at).map(({place,at})=>({place,at}))
  },
  // For simulated units: the point some metres further on, if we know the road.
  ahead(key:string,from:Point,to:Point,far:number):Point|undefined{
   const h=held(key,from,to)
   if(!h)return
   const at=h.p.at+far,{line,sums:total}=h.leg,i=total.findIndex(n=>n>at)
   if(i<1)return to
   const t=(at-total[i-1])/(total[i]-total[i-1]||1)
   return {lng:line[i-1][0]+t*(line[i][0]-line[i-1][0]),lat:line[i-1][1]+t*(line[i][1]-line[i-1][1])}
  }}
}
export type Roads=ReturnType<typeof roads>
