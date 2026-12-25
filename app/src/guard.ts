// Protection while Zimma is closed or the phone is locked. The native part is only in the installed Android app, never in Expo Go or on iPhone.
import {requireOptionalNativeModule} from 'expo'
import {center,type Asked} from './domain'
import type {Lang} from './words'
interface State{running:boolean;sleeps:boolean;fullScreen:boolean;notifications:boolean;unrestricted:boolean;listens:'yes'|'no'|'add'|'mic'|'unknown'}
interface Native{configure(json:string):void;take():string|null;test():void;addSpeech():void;state():State;open(what:'fullScreen'|'app'):void
 links():Links;relay(clientId:string,body:string):boolean;relayed(clientId:string):Relayed;unrelay(clientId:string):void;connect(what:Way):boolean}
export type Relayed='off'|'looking'|'carried'|'delivered'
export type Way='internet'|'airplane'|'bluetooth'
export interface Links{airplane:boolean;wifi:boolean|null;data:boolean|null;linked:boolean;internet:boolean;bluetooth:boolean;canRelay:boolean;mayRelay:boolean;carrying:number}
export const guard=requireOptionalNativeModule<Native>('ZimmaGuard')
export function configure(v:{on:boolean;busy:boolean;base:string;deviceId:string;lang?:Lang;near?:boolean;relayKey?:string}){
 // Protection in the app still works if the service cannot start.
 try{guard?.configure(JSON.stringify({...v,...center}))}catch{/* shown as off on the Protection screen */}
}
export function take():Asked|undefined{
 try{const q=guard?.take();return q?JSON.parse(q):undefined}catch{return}
}
// The one next step that can get the alert out. Fixed rules, most useful first. Nothing here is switched on without the person.
export type Step='airplane'|'internet'|'nowhere'|'bluetooth'|'allow'|'near'
export function nextStep(l:Links):Step{
 if(l.airplane&&!l.linked)return 'airplane'
 if(!l.linked&&(l.wifi===false||l.data===false))return 'internet'
 if(l.canRelay&&!l.mayRelay)return 'allow'
 if(l.canRelay&&!l.bluetooth)return 'bluetooth'
 return l.canRelay?'near':l.linked?'nowhere':'internet'
}
