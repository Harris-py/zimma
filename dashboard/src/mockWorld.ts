// Demo world for ?mock=1: place names, roads, signals, pictures and sound, all made here. No outside service.
import type {Emergency,Junction,Point,Route} from '../../shared/types'
import names from '../../data/places-names.json'
import signals from '../../data/signals.json'
import {km} from './model'

type Name={n:string;u?:string}
const areas=names.areas as (Name&Point)[],roads=names.roads as unknown as (Name&{p:[number,number][]})[]
const wide=Math.cos(31.53*Math.PI/180)
export const metres=(a:Point,b:Point)=>Math.hypot(a.lat-b.lat,(a.lng-b.lng)*wide)*111195

// ---- Roads are kept as points on a 0.001 degree grid, so neighbours on the grid are joined roads.
const W=100000,node=(p:Point)=>Math.round(p.lat*1000)*W+Math.round(p.lng*1000),at=(k:number):Point=>({lat:Math.floor(k/W)/1000,lng:k%W/1000})
const grid=new Map<number,Name>()
for(const r of roads)for(const [lat,lng] of r.p){const k=node({lat,lng});if(!grid.has(k))grid.set(k,r)}
function nearestRoad(p:Point,reach=1){
  let best=Infinity,found:number|undefined
  const c=node(p)
  for(let y=-reach;y<=reach;y++)for(let x=-reach;x<=reach;x++){const k=c+y*W+x;if(grid.has(k)){const d=metres(p,at(k));if(d<best){best=d;found=k}}}
  return found
}
export function placeName(p:Point,exact:boolean):Emergency['place']{
  const k=exact?nearestRoad(p):undefined,road=k===undefined?undefined:grid.get(k)
  let best=1500,area:Name|undefined
  for(const a of areas){const d=metres(a,p);if(d<best){best=d;area=a}}
  if(road&&area)return {en:road.n+', near '+area.n,...(road.u&&area.u?{ur:road.u+'، '+area.u+' کے قریب'}:{})}
  const one=road??area
  return one&&{en:one.n,...(one.u?{ur:one.u}:{})}
}
const steps=[-2,-1,0,1,2].flatMap(y=>[-2,-1,0,1,2].map(x=>[y,x])).filter(([y,x])=>x||y)
export function roadLine(from:Point,to:Point):[number,number][]|undefined{
  const a=nearestRoad(from,12),b=nearestRoad(to,12)
  if(a===undefined||b===undefined||a===b)return
  const cost=new Map([[a,0]]),back=new Map<number,number>(),goal=at(b),heap:[number,number][]=[[0,a]]
  const push=(v:[number,number])=>{let i=heap.push(v)-1;while(i){const p=i-1>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}}
  const pop=()=>{const top=heap[0],last=heap.pop()!;if(heap.length){heap[0]=last;let i=0;for(;;){let m=i;for(const c of [2*i+1,2*i+2])if(c<heap.length&&heap[c][0]<heap[m][0])m=c;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m}}return top}
  const seen=new Set<number>()
  while(heap.length){
    const [,k]=pop()
    if(k===b)break
    if(seen.has(k))continue
    seen.add(k)
    for(const [y,x] of steps){
      const n=k+y*W+x
      if(!grid.has(n)||seen.has(n))continue
      // Long jumps cost more, so the line follows the road where it can.
      const c=cost.get(k)!+metres(at(k),at(n))*(Math.max(Math.abs(x),Math.abs(y))>1?1.6:1)
      if(c<(cost.get(n)??Infinity)){cost.set(n,c);back.set(n,k);push([c+metres(at(n),goal),n])}
    }
  }
  if(!back.has(b))return
  const path:Point[]=[]
  for(let k:number|undefined=b;k!==undefined;k=back.get(k))path.unshift(at(k))
  const all=[from,...path,to]
  // Average with the neighbours: takes the grid steps out of the line.
  return all.map((p,i):[number,number]=>{
    const near=all.slice(Math.max(0,i-2),i+3)
    return i<1||i>all.length-2?[p.lng,p.lat]:[near.reduce((s,q)=>s+q.lng,0)/near.length,near.reduce((s,q)=>s+q.lat,0)/near.length]
  })
}

// ---- One leg of a drive, kept in memory. `gone` is how far along the unit is.
type Leg={line:[number,number][];sums:number[];source:Route['source'];junctions:{id:string;name?:string;lat:number;lng:number;pos:number}[]}
const legs=new Map<string,Leg>()
const point=([lng,lat]:[number,number]):Point=>({lat,lng})
function project(l:Leg,p:Point){
  let best=Infinity,pos=0,index=0
  for(let i=0;i<l.line.length;i++){const d=metres(p,point(l.line[i]));if(d<best){best=d;pos=l.sums[i];index=i}}
  return {off:best,pos,index}
}
function leg(key:string,from:Point,to:Point){
  let l=legs.get(key)
  if(!l||project(l,from).off>400){
    const road=roadLine(from,to),line=road??[[from.lng,from.lat],[to.lng,to.lat]] as [number,number][]
    const sums=[0];for(let i=1;i<line.length;i++)sums.push(sums[i-1]+metres(point(line[i-1]),point(line[i])))
    l={line,sums,source:road?'osrm':'straight',junctions:[]}
    if(road)for(const j of signals.junctions as Leg['junctions']){const p=project(l,j);if(p.off<90)l.junctions.push({id:j.id,name:j.name,lat:j.lat,lng:j.lng,pos:p.pos})}
    // Two poles of one crossing count as one signal.
    l.junctions.sort((a,b)=>a.pos-b.pos);l.junctions=l.junctions.filter((j,i,all)=>!i||j.pos-all[i-1].pos>120)
    if(legs.size>200)legs.clear()
    legs.set(key,l)
  }
  return l
}
export function drive(key:string,from:Point,to:Point,states:Record<string,Junction['state']>={}):{route:Route;junctions:Junction[]}{
  const l=leg(key,from,to),{pos,index}=project(l,from),left=l.sums.at(-1)!-pos,min=Math.max(1,Math.ceil(left/1000*60/28))
  const ahead=l.junctions.filter(j=>j.pos>pos+20)
  return {route:{line:[[from.lng,from.lat],...l.line.slice(Math.min(index+1,l.line.length-1))],km:Math.round(left/10)/100,min,source:l.source,traffic:false,at:new Date().toISOString()},
    junctions:l.junctions.map(({pos:p,...j})=>{const n=ahead.findIndex(x=>x.id===j.id);return {...j,etaSec:n<0?0:Math.round((p-pos)/28000*3600),state:n<0?'passed':states[j.id]??(n<3?'asked':'normal')}})}
}
export function advance(key:string,from:Point,to:Point,distance:number):Point{
  const l=leg(key,from,to),goal=project(l,from).pos+distance,i=l.sums.findIndex(v=>v>=goal)
  if(i<0)return {lat:to.lat,lng:to.lng}
  const a=point(l.line[Math.max(0,i-1)]),b=point(l.line[i]),size=l.sums[i]-(l.sums[i-1]??0),f=size?(goal-(l.sums[i-1]??0))/size:1
  return {lat:a.lat+(b.lat-a.lat)*f,lng:a.lng+(b.lng-a.lng)*f}
}
export const near=(a:Point,b:Point)=>km(a,b)<.12

// ---- Drawn pictures, marked as demo, and a quiet made-up voice.
const svg=(body:string)=>'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${body}<text x="24" y="574" font-family="sans-serif" font-size="24" fill="#fff" opacity=".85">Demo picture</text></svg>`)
const bike=(x:number,y:number,r=0)=>`<g transform="translate(${x} ${y}) rotate(${r})" fill="none" stroke="#1f2933" stroke-width="13" stroke-linecap="round"><circle r="62"/><circle cx="230" r="62"/><path d="M0 0 70-92H170L230 0M70-92 120-8H20M170-92 190-140H226"/><path d="M62-104H140" stroke="#a33b32" stroke-width="30"/></g>`
const pictures:Record<string,()=>string>={
  road:()=>svg(`<path fill="#b8c4ca" d="M0 0h800v270H0z"/><path fill="#8d9a94" d="M0 190h190v90H0zM250 150h150v130H250zM560 170h240v110H560z"/><path fill="#59626a" d="M0 270h800v330H0z"/><path stroke="#dfe3e4" stroke-width="12" stroke-dasharray="70 46" d="M0 420h800"/>${bike(250,480,-64)}<ellipse cx="560" cy="470" rx="96" ry="26" fill="#3f474e"/>`),
  street:()=>svg(`<path fill="#c9c2b4" d="M0 0h800v340H0z"/><path fill="#8c7f6c" d="M40 70h190v270H40zM300 110h170v230H300zM540 40h210v300H540z"/><path fill="#5f7480" d="M80 120h50v70H80zM150 120h50v70h-50zM340 160h90v60h-90zM580 90h60v80h-60zM660 90h60v80h-60z"/><path fill="#6b6f70" d="M0 340h800v260H0z"/><path fill="#d9d9d4" d="M330 400h170v110H330z"/><circle cx="370" cy="515" r="26" fill="#222"/><circle cx="462" cy="515" r="26" fill="#222"/>`),
  arm:()=>svg(`<path fill="#39424a" d="M0 0h800v600H0z"/><path d="M60 380C240 300 420 290 740 330" stroke="#b98563" stroke-width="150" stroke-linecap="round" fill="none"/><path d="M350 285q70 36 150 12" stroke="#7d2f2b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M60 380 190 330" stroke="#5f7d92" stroke-width="166" fill="none"/>`),
  leg:()=>svg(`<path fill="#4a4f49" d="M0 0h800v600H0z"/><path d="M120 60C230 260 380 330 660 500" stroke="#a87455" stroke-width="140" stroke-linecap="round" fill="none"/><path d="M330 270q60 70 130 80" stroke="#7d2f2b" stroke-width="26" stroke-linecap="round" fill="none"/><path d="M120 60 230 210" stroke="#51647a" stroke-width="160" fill="none"/>`)
}
let sound=''
function voice(){
  if(sound)return sound
  const rate=8000,n=rate*7,b=new Uint8Array(44+n),v=new DataView(b.buffer)
  ;[...'RIFF'].forEach((c,i)=>b[i]=c.charCodeAt(0));v.setUint32(4,36+n,true);[...'WAVEfmt '].forEach((c,i)=>b[8+i]=c.charCodeAt(0))
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate,true);v.setUint16(32,1,true);v.setUint16(34,8,true)
  ;[...'data'].forEach((c,i)=>b[36+i]=c.charCodeAt(0));v.setUint32(40,n,true)
  for(let i=0;i<n;i++){
    const s=i/rate,word=Math.max(0,Math.sin(s*9)*Math.sin(s*2.3+1))*(s>3.1&&s<3.8?0:1)
    b[44+i]=128+Math.round(34*word*(Math.sin(s*2*Math.PI*150)+.5*Math.sin(s*2*Math.PI*310)))
  }
  let text='';for(const x of b)text+=String.fromCharCode(x)
  return sound='data:audio/wav;base64,'+btoa(text)
}
export const mediaData=(url:string)=>url==='demo:voice'?voice():url.startsWith('demo:')?pictures[url.slice(5)]():url
// A photo from the camera, made small enough for the browser's own storage.
export async function shrink(file:File){
  const image=await createImageBitmap(file),f=Math.min(1,640/Math.max(image.width,image.height)),c=document.createElement('canvas')
  c.width=image.width*f;c.height=image.height*f;c.getContext('2d')!.drawImage(image,0,0,c.width,c.height)
  return c.toDataURL('image/jpeg',.7)
}
