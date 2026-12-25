import type { Emergency, Kind, Media, Point, Profile, YesNo } from '../../shared/types'
import type {Question} from './signals'
export type Fix=Point & {locationAt:string;accuracyM?:number}
export type Report=Fix & {clientId:string;kind:Kind;note?:string;people?:number;demo?:boolean;sensor?:Emergency['sensor'];forFamily?:number;forFamilyName?:string}
export type Upload={clientId:string;kind:Media['kind']}
// No state: not sent yet. 'lost': this server cannot take it, so never say it arrived.
export type Extra<T>={value:T;at:number;state?:'sent'|'lost'}
export type Danger=NonNullable<Emergency['dangers']>[number]
export type Home={landmark:string;floor:string}
export type Pending={
 body:Report;created:number; deadline?:number; id?:string; attempted?:boolean
 action?:'ok'|'send-now'; muted?:boolean; offered?:boolean; unknown?:boolean; going?:boolean; late?:boolean; uploads?:Upload[]
 given?:Partial<Record<Question,Extra<YesNo>>>; skipped?:boolean; replies?:Record<string,Extra<'yes'|'no'>>; landmark?:Extra<string>
 dangers?:Extra<Danger[]>; noCard?:boolean; swapped?:string
 silent?:boolean; noisy?:Extra<true>; ringDone?:string; ringTold?:string
}
export const center={lng:74.3436,lat:31.5497}
export const blank:Profile={name:'',phone:'',blood:'unknown',contacts:[],allergies:[],medicines:[],conditions:[],notes:'',share:false}
export const closed=(e:Emergency)=>e.status==='closed'||e.status==='false_alarm'
export const seconds=(kind:Kind)=>kind==='fall'?10:kind==='crash'?30:0
export function validFix(point?:Fix):Fix|undefined{
 if(!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng)||Math.abs(point.lat)>90||Math.abs(point.lng)>180||!Number.isFinite(Date.parse(point.locationAt)))return
 const {lat,lng,locationAt,accuracyM}=point
 return {lat,lng,locationAt,...(accuracyM!==undefined&&accuracyM>=0&&accuracyM<=1e7?{accuracyM}:{})}
}
// The server clips future timestamps, so equality of timestamps cannot identify the fallback pin.
export const unknownPlace=(p:Pending,e:Point)=>!!p.unknown&&e.lat===center.lat&&e.lng===center.lng
export function createReport(clientId:string,kind:Kind,fix?:Fix,extra:Partial<Pick<Report,'people'|'note'|'sensor'|'forFamily'|'forFamilyName'>>={},created=Date.now()):Pending{
 const duration=seconds(kind)
 fix=validFix(fix)
 if(extra.note)extra={...extra,note:extra.note.replace(/\0/g,'')}
 const body:Report={clientId,kind,...(fix??{...center,locationAt:new Date(created).toISOString()}),...extra,demo:kind==='fall'}
 if(!fix)body.note=['Location unknown. Phone the sender.',extra.note].filter(Boolean).join(' ')
 return {body,created,unknown:!fix,deadline:duration?created+duration*1000:undefined}
}
// A question the background service asked while the app was away. The same clientId, so the server keeps one emergency.
export interface Asked{clientId:string;body:Report;created:number;deadline:number;unknown?:boolean;choice?:'send-now'|'ok';tried?:boolean}
export function fromGuard(q:Asked,now=Date.now()):Pending{
 // "I'm OK" is handed over only when it came too late to stop the server.
 return {body:q.body,created:q.created,deadline:q.deadline,unknown:!!q.unknown,attempted:!!q.tried,action:q.choice??(now>=q.deadline?'send-now':undefined)}
}
export function smsText(p:Pending,name:string,now=Date.now()){
 const b=p.body
 const age=Math.max(0,Math.floor((now-Date.parse(b.locationAt))/60000))
 const location=p.unknown?'':` ${b.lat},${b.lng} ${age}`
 return `ZIMMA HELP ${b.kind}${location} ${name.trim().replace(/\s+/g,' ')}`.trim()
}
// Contract ruling 1: 1122 and 042-1122 are blocked, 0300 1231122 is an ordinary mobile.
function emergencyNumber(digits:string){
 const n=digits.replace(/^(00)?92/,'').replace(/^0+/,'')
 return /^(1122|15|16|115|130|911|112|1020)$/.test(n)||n.length<=7&&/^\d{2,4}(1122|1020|115|130|911|112)$/.test(n)
}
// Normalize once and only pass this exact number to the OS. Reject extensions and multiple recipients.
export function recipient(raw:string){
 const n=raw.normalize('NFKC').replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/[\s().-]/g,'')
 return /^\+?\d{6,15}$/.test(n)&&!emergencyNumber(n.replace('+',''))?n:null
}
export function distance(a:Point,b:Point){
 const r=Math.PI/180
 return 12742*Math.asin(Math.min(1,Math.sqrt(Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r/2)**2)))
}
export function pin(lat:string,lng:string):Fix|undefined{
 if(![lat,lng].every(v=>/^-?\d+(\.\d+)?$/.test(v.trim()))||Math.abs(+lat)>90||Math.abs(+lng)>180)return
 return {lat:+lat,lng:+lng,locationAt:new Date().toISOString()}
}
export function serverAddress(raw:string){
 const url=raw.trim().replace(/\/+$/,'')
 if(!/^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(url))throw Error('Enter the server address, including http:// or https://')
 return url
}
// A link or a QR code may only point to a computer on the same network, or to a safe https address.
export function invited(link:string|null|undefined){
 const raw=/^zimma:\/\/\/?connect\/?\?(?:.*&)?server=([^&#]+)/.exec(link??'')?.[1]
 if(!raw)return
 try{
  const url=serverAddress(decodeURIComponent(raw)),host=url.replace(/^https?:\/\//,'').replace(/:\d+$/,'')
  if(url.startsWith('https://')||/^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host))return url
 }catch{/* not an address */}
}
export const delay=(failures:number)=>Math.min(30000,1000*2**failures)
