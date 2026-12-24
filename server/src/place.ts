// Turns a position into words, from data/places-names.json (OpenStreetMap contributors, ODbL). No outside service.
import {readFileSync} from 'node:fs'
import type {Emergency,Point} from '../../shared/types.ts'
import {root} from './db.ts'

interface Name {n:string;u?:string}
interface Spot extends Point {name:Name}
const file=JSON.parse(readFileSync(root+'data/places-names.json','utf8')) as {areas:(Name&Point)[];roads:(Name&{p:[number,number][]})[]}
const size=.01   // about 1 km
const key=(y:number,x:number)=>y*100000+x
const cell=(n:number)=>Math.floor(n/size)
function grid(spots:Spot[]){
 const cells=new Map<number,Spot[]>()
 for(const s of spots){
  const k=key(cell(s.lat),cell(s.lng)),list=cells.get(k)
  if(list)list.push(s);else cells.set(k,[s])
 }
 return cells
}
const areas=grid(file.areas.map(a=>({lat:a.lat,lng:a.lng,name:a})))
const roads=grid(file.roads.flatMap(r=>r.p.map(([lat,lng])=>({lat,lng,name:r}))))
function nearest(cells:Map<number,Spot[]>,at:Point,metres:number,reach:number){
 const wide=Math.cos(at.lat*Math.PI/180),y=cell(at.lat),x=cell(at.lng)
 let best=metres,found:Name|undefined
 for(let i=-reach;i<=reach;i++)for(let j=-reach;j<=reach;j++)for(const s of cells.get(key(y+i,x+j))??[]){
  const d=Math.hypot(s.lat-at.lat,(s.lng-at.lng)*wide)*111195
  if(d<=best){best=d;found=s.name}
 }
 return found
}
// Without the exact position, give only the area, worked out from the rounded position the viewer already has.
export function placeName(at:Point,exact:boolean):Emergency['place']{
 const road=exact?nearest(roads,at,150,1):undefined,area=nearest(areas,at,1500,2)
 if(road&&area)return {en:`${road.n}, near ${area.n}`,...(road.u&&area.u?{ur:`${road.u}، ${area.u} کے قریب`}:{})}
 const one=road??area
 return one&&{en:one.n,...(one.u?{ur:one.u}:{})}
}
