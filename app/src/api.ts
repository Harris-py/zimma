import type { State, Emergency, Profile,Point } from '../../shared/types'
import type { Report } from './domain'
export type Config={demoMode:boolean;networkOn:boolean;smsNumber:string|null;checkSeconds:number;center:[number,number];relayKey?:string}
export type Place=Point & {id:string;name:string}

export class HttpError extends Error{
 constructor(text:string,readonly status:number){super(text)}
}
export async function request<T>(base:string,path:string,token?:string,body?:unknown,method=body?'POST':'GET'):Promise<T>{
 if(!base)throw Error('Set the server address in Settings.')
 const controller=new AbortController()
 const timeout=setTimeout(()=>controller.abort(),5500)
 try{
   const r=await fetch(base+'/api/'+path,{method,signal:controller.signal,headers:{
    ...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:JSON.stringify(body)})
   if(r.status===401)throw new HttpError('Please reconnect.',401)
   const data=await r.json()
   if(!r.ok)throw new HttpError(data?.error||'Please try again.',r.status)
   return data
 }finally{clearTimeout(timeout)}
}
export async function testServer(base:string){
 const h=await request<{ok:boolean}>(base,'health')
 if(h.ok!==true)throw Error('Check the server address.')
}
export class Api {
 token=''
 private auth?:Promise<string>
 constructor(public base:string,private deviceId:string){}
 async login(){
   if(this.token)return this.token
   this.auth??=request<{token:string}>(this.base,'device',undefined,{deviceId:this.deviceId}).then(d=>{
    if(!d.token)throw Error('Check the server address.')
    return this.token=d.token
   }).finally(()=>{this.auth=undefined})
   return this.auth
 }
 async call<T>(path:string,body?:unknown,method?:string):Promise<T>{
   const token=await this.login()
   try{return await request<T>(this.base,path,token,body,method)}
   catch(err){
    // 401 means nothing was done, so signing in again and repeating once is safe.
    if(!(err instanceof HttpError)||err.status!==401)throw err
    if(this.token===token)this.token=''
    return request<T>(this.base,path,await this.login(),body,method)
   }
 }
 config(){return request<Config>(this.base,'config')}
 state(){return this.call<State>('state')}
 profile(p:Profile){return this.call<Profile>('me/profile',p,'PUT')}
 emergency(id:string){return this.call<Emergency>('emergencies/'+encodeURIComponent(id))}
 create(report:Report){return this.call<Emergency>('emergencies',report)}
 async familyLink(id:string){
  const {url}=await this.call<{url:string}>('emergencies/'+encodeURIComponent(id)+'/family-link',{})
  if(typeof url!=='string'||!/^\/\?family=[\w-]+$/.test(url))throw Error('The server did not return a link.')
  return this.base+url
 }
 action(id:string,verb:string,body?:unknown){return this.call<Emergency>('emergencies/'+encodeURIComponent(id)+'/'+verb,body??{})}
}
