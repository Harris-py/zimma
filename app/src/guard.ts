// Protection while Zimma is closed or the phone is locked. The native part is only in the installed Android app, never in Expo Go or on iPhone.
import {requireOptionalNativeModule} from 'expo'
import {center,type Asked} from './domain'
import type {Lang} from './words'
interface State{running:boolean;sleeps:boolean;fullScreen:boolean;notifications:boolean;unrestricted:boolean;listens:'yes'|'no'|'add'|'mic'|'unknown'}
interface Native{configure(json:string):void;take():string|null;test():void;addSpeech():void;state():State;open(what:'fullScreen'|'app'):void}
export const guard=requireOptionalNativeModule<Native>('ZimmaGuard')
export function configure(v:{on:boolean;busy:boolean;base:string;deviceId:string;lang?:Lang}){
 // Protection in the app still works if the service cannot start.
 try{guard?.configure(JSON.stringify({...v,...center}))}catch{/* shown as off on the Protection screen */}
}
export function take():Asked|undefined{
 try{const q=guard?.take();return q?JSON.parse(q):undefined}catch{return}
}
