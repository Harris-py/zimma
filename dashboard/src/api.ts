import type { Me, Role } from '../../shared/types'
import {Expired,ApiError} from './errors'
import {t,tServer} from './strings'
export {Expired,ApiError}
export type Account = {account:string;role:Exclude<Role,'person'>;label:string}
export type Session = {token:string;me:Me}
export type Body = Record<string,unknown>
export type Client = {
  call<T>(path:string,token?:string,body?:Body,method?:string):Promise<T>
  upload<T>(path:string,token:string,form:FormData):Promise<T>
  listen(token:string,change:()=>void,lost:()=>void,open:()=>void):()=>void
}
async function ask(path:string,token:string|undefined,init:RequestInit,wait=9000){
    const res=await fetch('/api'+path,{...init,headers:{...(token?{Authorization:'Bearer '+token}:{}),...init.headers},signal:AbortSignal.timeout(wait),cache:'no-store'})
    if(res.status===401&&token)throw new Expired('Your session ended. Sign in again.')
    if(res.status===204)return {}
    const data=await res.json().catch(()=>null)
    if(!res.ok||data===null)throw new ApiError(data?.error||'Cannot reach the server. Check the connection.',res.status)
    return data
}
const real:Client={
  call:(path,token,body,method=body?'POST':'GET')=>ask(path,token,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}),
  // Photos may be 8 MB on a slow phone network.
  upload:(path,token,form)=>ask(path,token,{method:'POST',body:form},60000),
  listen(token,change,lost,open){
    let stream:EventSource|undefined,retry:ReturnType<typeof setTimeout>|undefined,stopped=false
    function connect(){
      if(stopped||stream)return
      const s=stream=new EventSource('/api/stream?token='+encodeURIComponent(token))
      s.addEventListener('change',change)
      s.onopen=open
      // The browser gives up after a bad response, so start a new stream ourselves.
      s.onerror=()=>{lost();if(s.readyState===2&&stream===s){stream=undefined;clearTimeout(retry);retry=setTimeout(connect,5000)}}
    }
    // A browser allows six connections to one address. A tab nobody sees gives its own back and keeps its slow check.
    function seen(){
      clearTimeout(retry)
      if(document.hidden){stream?.close();stream=undefined}
      else if(!stream){connect();change()}
    }
    if(!document.hidden)connect()
    document.addEventListener('visibilitychange',seen)
    return ()=>{stopped=true;clearTimeout(retry);document.removeEventListener('visibilitychange',seen);stream?.close()}
  }
}
export const isMock=import.meta.env.DEV&&typeof location!=='undefined'&&new URLSearchParams(location.search).get('mock')==='1'
export const api:Client=isMock?(await import('./mock')).mock:real
export const key=isMock?'zimma.mock':'zimma.staff'
// Mock pictures are made in the browser. Real ones are always asked for with the staff token.
export const mediaUrl=(m:{id:string;url:string},token:string)=>isMock?m.url:'/api/media/'+encodeURIComponent(m.id)+'?token='+encodeURIComponent(token)
export const errorText=(e:unknown)=>e instanceof TypeError||e instanceof DOMException?t('Cannot reach the server. Check the connection.'):tServer((e as Error).message)
