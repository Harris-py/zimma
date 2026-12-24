// Where is the place, seen from this phone? Pure maths, no sensors. Angles in degrees, sensor angles in radians.
import type {Point} from '../../shared/types'
import {distance} from './domain'
type V=[number,number,number]
const deg=180/Math.PI
const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const norm=(d:number)=>((d%360)+360)%360
// Shortest turn, -180 to 180. Positive is to the right.
export const turn=(from:number,to:number)=>norm(to-from+180)-180
export function bearing(a:Point,b:Point){
 const r=Math.PI/180,dl=(b.lng-a.lng)*r
 return norm(Math.atan2(Math.sin(dl)*Math.cos(b.lat*r),Math.cos(a.lat*r)*Math.sin(b.lat*r)-Math.sin(a.lat*r)*Math.cos(b.lat*r)*Math.cos(dl))*deg)
}
export interface Pose{right:V;top:V;ahead:V}
// DeviceMotion rotation (turn about z, then x, then y) as three directions: right edge, top edge, and where the back camera looks.
export function pose(alpha:number,beta:number,gamma:number):Pose{
 const [ca,sa,cb,sb,cg,sg]=[Math.cos(alpha),Math.sin(alpha),Math.cos(beta),Math.sin(beta),Math.cos(gamma),Math.sin(gamma)]
 return {
  right:[ca*cg-sa*sg*sb,sa*cg+ca*sg*sb,-sg*cb],
  top:[-sa*cb,ca*cb,sb],
  ahead:[-(ca*sg+sa*cg*sb),-(sa*sg-ca*cg*sb),-cg*cb]
 }
}
// The compass measures the top edge, which means nothing when the phone is upright. So learn the
// difference between compass and motion sensor while the phone is tilted, and keep it when upright.
export function calibrate(offset:number|undefined,heading:number,p:Pose){
 if(Math.hypot(p.top[0],p.top[1])<.35||p.ahead[2]>.35)return offset
 const target=heading-Math.atan2(p.top[0],p.top[1])*deg
 return norm(offset===undefined?target:offset+turn(offset,target)*.15)
}
// Phones without a gyroscope: gravity says how the phone is tilted, `heading` says which way the person faces.
// `up` is the accelerometer at rest. Returns nothing when shaken, falling, or tilted so far that left and right mean nothing.
export function lean(up:{x:number;y:number;z:number},heading:number):Pose|undefined{
 const g=Math.hypot(up.x,up.y,up.z)
 if(g<.7||g>1.3)return
 const u:V=[up.x/g,up.y/g,up.z/g]
 // The front is the top edge when flat and the camera when upright, made level.
 const v:V=[0,Math.max(0,u[2]),-Math.hypot(u[0],u[1])],k=dot(v,u)
 const f:V=[v[0]-k*u[0],v[1]-k*u[1],v[2]-k*u[2]],n=Math.hypot(...f)
 if(n<.35)return
 f[0]/=n;f[1]/=n;f[2]/=n
 const r:V=[f[1]*u[2]-f[2]*u[1],f[2]*u[0]-f[0]*u[2],f[0]*u[1]-f[1]*u[0]]
 const s=Math.sin(heading/deg),c=Math.cos(heading/deg)
 const world=(x:number,y:number,z:number):V=>{const e:V=[x,y,z],a=dot(e,f),b=dot(e,r);return [a*s+b*c,a*c-b*s,dot(e,u)]}
 return {right:world(1,0,0),top:world(0,1,0),ahead:world(0,0,-1)}
}
// Which way the person walks, from GPS alone. Standing still gives no direction, so it runs out.
export interface Step extends Point{at:number;speed?:number|null;heading?:number|null;accuracy?:number|null}
export interface Walk{from:Step;heading?:number;at?:number}
export function walk(w:Walk|undefined,p:Step):Walk{
 if(!w||p.at-w.from.at>30000)return {...w,from:p}
 if((p.accuracy??0)>35)return w
 const gone=distance(w.from,p)*1000,far=gone>=Math.max(8,p.accuracy??0)
 const seen=(p.speed??0)>=.7&&p.heading!=null&&p.heading>=0?p.heading:far?bearing(w.from,p):undefined
 if(seen===undefined)return w
 const old=w.heading!==undefined&&p.at-w.at!<10000?w.heading:undefined,by=old===undefined?0:turn(old,seen)
 // A real turn is followed at once. Small GPS wobble is smoothed.
 return {from:far?p:w.from,at:p.at,heading:old===undefined||Math.abs(by)>50?seen:norm(old+by*.5)}
}
export const walking=(w:Walk|undefined,now:number)=>w?.heading!==undefined&&now-w.at!<10000?w.heading:undefined
// The way the person faces: the top edge when flat, the camera when upright.
export const facing=(p:Pose,offset:number)=>norm(Math.atan2(p.top[0]+p.ahead[0],p.top[1]+p.ahead[1])*deg+offset)
export interface Aim{inside:boolean;x:number;y:number;turn:number;side:'left'|'right'|'ahead'}
// Screen position of a place on the horizon. Outside the picture it is held at the edge the person must turn to.
export function aim(p:Pose,offset:number,to:number,width:number,height:number,fov=64,margin=60):Aim{
 const a=(to-offset)/deg,d:V=[Math.sin(a),Math.cos(a),0]
 const x=dot(d,p.right),y=dot(d,p.top),z=dot(d,p.ahead)
 const f=height/2/Math.tan(fov/2/deg)
 const px=width/2+x/z*f,py=height/2-y/z*f
 const inside=z>.05&&px>=0&&px<=width&&py>=0&&py<=height
 const left=turn(facing(p,offset),to)
 // Held flat, the camera sees only the ground: point forward instead of to an edge.
 if(!inside&&p.ahead[2]<-.8&&Math.abs(left)<20)return {inside,side:'ahead',turn:left,x:width/2,y:height*.3}
 const side=x>=0?'right':'left'
 const hold=(v:number,max:number)=>Math.min(max-margin,Math.max(margin,v))
 return {inside,side,turn:left,
  x:inside?px:z>.05&&px>=0&&px<=width?hold(px,width):side==='right'?width-margin:margin,
  y:z>.05?hold(py,height):height/2}
}
export function metres(km:number){const m=km*1000;return m<100?Math.max(5,Math.round(m/5)*5):Math.round(m/10)*10}
export const near=(km:number,accuracyM=0)=>km*1000<=Math.max(15,Math.min(accuracyM,60))
export const weak=(accuracy?:number)=>accuracy===undefined||accuracy<=1
const winds=['north','north-east','east','south-east','south','south-west','west','north-west'] as const
export const wind=(b:number)=>winds[Math.round(norm(b)/45)%8]
// Moves a marker smoothly between two server updates.
export function glide(from:Point,to:Point,part:number):Point{
 const k=Math.min(1,Math.max(0,part)),e=k<.5?2*k*k:1-2*(1-k)**2
 return {lat:from.lat+(to.lat-from.lat)*e,lng:from.lng+(to.lng-from.lng)*e}
}
