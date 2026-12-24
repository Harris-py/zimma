// Where is the place, seen from this phone? Pure maths, no sensors. Angles in degrees, sensor angles in radians.
import type {Point} from '../../shared/types'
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
// The way the person faces: the top edge when flat, the camera when upright.
export const facing=(p:Pose,offset:number)=>norm(Math.atan2(p.top[0]+p.ahead[0],p.top[1]+p.ahead[1])*deg+offset)
export interface Aim{inside:boolean;x:number;y:number;turn:number;side:'left'|'right'}
// Screen position of a place on the horizon. Outside the picture it is held at the edge the person must turn to.
export function aim(p:Pose,offset:number,to:number,width:number,height:number,fov=64,margin=60):Aim{
 const a=(to-offset)/deg,d:V=[Math.sin(a),Math.cos(a),0]
 const x=dot(d,p.right),y=dot(d,p.top),z=dot(d,p.ahead)
 const f=height/2/Math.tan(fov/2/deg)
 const px=width/2+x/z*f,py=height/2-y/z*f
 const inside=z>.05&&px>=0&&px<=width&&py>=0&&py<=height
 const side=x>=0?'right':'left'
 const hold=(v:number,max:number)=>Math.min(max-margin,Math.max(margin,v))
 return {inside,side,turn:turn(facing(p,offset),to),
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
