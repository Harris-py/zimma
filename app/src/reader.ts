// Text reading happens on the phone. The native part is only in an installed build, never in Expo Go.
import {requireOptionalNativeModule} from 'expo'
import {File,Paths} from 'expo-file-system'
interface Native{isSupported?:boolean;extractTextFromImage(path:string):Promise<string[]>}
// Android: our own part, with the reader inside the app. iPhone: Apple's reader.
const native=requireOptionalNativeModule<Native>('ZimmaGuard')??requireOptionalNativeModule<Native>('ExpoTextExtractor')
export const canRead=!!native&&native.isSupported!==false
export async function readText(uri:string){
 if(!native)throw Error('No text reader.')
 return native.extractTextFromImage(uri.replace('file://',''))
}
// Only our own temporary copy is deleted, never a picture in the person's gallery.
export function forget(uri:string){try{if(uri.startsWith(Paths.cache.uri)){const f=new File(uri);if(f.exists)f.delete()}}catch{/* the phone clears its cache */}}
