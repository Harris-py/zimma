import {Directory,File,Paths} from 'expo-file-system'
import type {Upload} from './domain'
// Evidence waits here, not in the cache, so a restart can finish the upload.
const folder=()=>new Directory(Paths.document,'evidence')
const fileOf=(u:Upload)=>new File(folder(),u.clientId+(u.kind==='voice'?'.m4a':'.jpg'))
export async function keep(uri:string,u:Upload){
 const dir=folder()
 if(!dir.exists)dir.create({intermediates:true,idempotent:true})
 await new File(uri).move(fileOf(u))
}
export const uriOf=(u:Upload)=>fileOf(u).uri
export const present=(u:Upload)=>{try{return fileOf(u).exists}catch{return false}}
export function discard(uri:string){try{const f=new File(uri);if(f.exists)f.delete()}catch{/* already gone */}}
export function clearUploads(){try{const d=folder();if(d.exists)d.delete()}catch{/* tried again next time */}}
