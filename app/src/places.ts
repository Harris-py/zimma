// The name of a place without internet, from the same OpenStreetMap list as the server (a test keeps the copies equal).
import type {Emergency,Point} from '../../shared/types'
interface Name{n:string;u?:string}
interface File{areas:(Name&Point)[];roads:(Name&{p:[number,number][]})[]}
let file:File|undefined
// Read on first use, so it never slows down the start of the app.
const names=()=>file??=require('./places-names.json') as File
export function placeOf(at:Point,accuracyM=0):Emergency['place']{
 const wide=Math.cos(at.lat*Math.PI/180),far=(lat:number,lng:number)=>Math.hypot(lat-at.lat,(lng-at.lng)*wide)*111195
 let road:Name|undefined,area:Name|undefined,near=150,close=1500
 // A rough position must not name a street.
 if(accuracyM<=150)for(const r of names().roads)for(const [lat,lng] of r.p){const d=far(lat,lng);if(d<=near){near=d;road=r}}
 if(accuracyM<=1500)for(const a of names().areas){const d=far(a.lat,a.lng);if(d<=close){close=d;area=a}}
 if(road&&area)return {en:`${road.n}, near ${area.n}`,...(road.u&&area.u?{ur:`${road.u}، ${area.u} کے قریب`}:{})}
 const one=road??area
 return one&&{en:one.n,...(one.u?{ur:one.u}:{})}
}
