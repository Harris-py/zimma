// Choosing a place by hand: the arithmetic of square map pictures, and a search that needs no internet.
import type {Point} from '../../shared/types'
import {distance} from './domain'
export const tile=256
const limit=85
export const world=(p:Point,z:number)=>{
 const n=tile*2**z,s=Math.sin(Math.max(-limit,Math.min(limit,p.lat))*Math.PI/180)
 return {x:(p.lng+180)/360*n,y:(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n}
}
export const ground=(x:number,y:number,z:number):Point=>{
 const n=tile*2**z
 return {lat:Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI,lng:x/n*360-180}
}
export const shift=(p:Point,dx:number,dy:number,z:number)=>{const w=world(p,z);return ground(w.x-dx,w.y-dy,z)}
// The pictures that cover a window with `mid` in its centre, and where each one goes.
export function cover(mid:Point,z:number,width:number,height:number){
 const w=world(mid,z),left=w.x-width/2,top=w.y-height/2,n=2**z,out:{key:string;x:number;y:number;left:number;top:number}[]=[]
 for(let x=Math.floor(left/tile);x*tile<left+width;x++)for(let y=Math.floor(top/tile);y*tile<top+height;y++)
  if(x>=0&&y>=0&&x<n&&y<n)out.push({key:z+'/'+x+'/'+y,x,y,left:x*tile-left,top:y*tile-top})
 return out
}
export interface Named{n:string;u?:string}
export interface Names{areas:(Named&Point)[];roads:(Named&{p:[number,number][]})[]}
export type Hit=Named&Point&{km:number;road:boolean}
const plain=(s:string)=>s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f]/g,'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
// The exact name, then a name that starts so, then the start of any word, then nearest. A road gives its point closest to the person.
export function search(names:Names,text:string,near:Point,max=8):Hit[]{
 const q=plain(text)
 if(q.length<2)return []
 const found:(Hit&{rank:number})[]=[]
 const rank=(x:Named)=>Math.min(...[x.n,x.u].filter(Boolean).map(s=>{const v=plain(s!);return v===q?-1:v.startsWith(q)?0:(' '+v).includes(' '+q)?1:9}))
 for(const a of names.areas){const r=rank(a);if(r<9)found.push({n:a.n,u:a.u,lat:a.lat,lng:a.lng,km:distance(near,a),road:false,rank:r})}
 for(const x of names.roads){
  const r=rank(x);if(r===9||!x.p.length)continue
  let best:Point|undefined,km=Infinity
  for(const [lat,lng] of x.p){const d=distance(near,{lat,lng});if(d<km){km=d;best={lat,lng}}}
  found.push({n:x.n,u:x.u,...best!,km,road:true,rank:r})
 }
 return found.sort((a,b)=>a.rank-b.rank||a.km-b.km).slice(0,max).map(({rank,...h})=>h)
}
// What the helper tells the team about how to reach them. Written in English for the control room; only what they ticked.
export const reach={
 deaf:'Sender cannot hear: do not phone, ask on the screen.',no_speech:'Sender cannot speak: ask yes or no on the screen.',
 blind:'Sender cannot see well: phone them, photos may be missing.',wheelchair:'Sender may not be able to reach the person.'} as const
export type Reach=keyof typeof reach
export const happenings={road:'Road accident',fell:'Fell',fainted:'Fainted',bleeding:'Bleeding',burn:'Burn',stuck:'Trapped'} as const
export type Happening=keyof typeof happenings
export const helperNote=(what:readonly Happening[],how:readonly Reach[],text:string)=>
 [what.length?what.map(k=>happenings[k]).join(', ')+'.':'',text.trim().replace(/([\p{L}\p{N}])$/u,'$1.'),...how.map(k=>reach[k])].filter(Boolean).join(' ')
