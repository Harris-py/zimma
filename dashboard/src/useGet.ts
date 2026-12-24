import {useCallback,useEffect,useRef,useState} from 'react'
import {api,errorText,ApiError,Expired} from './api'

// Poll one GET. Keeps the last good data and says when it was fetched.
export function useGet<T>(path:string,token?:string,every=5000){
  const [state,set]=useState<{data?:T;at?:number;error:string;status?:number}>({error:''})
  const run=useRef<()=>Promise<void>>(async()=>{})
  useEffect(()=>{
    let active=true,latest=0
    async function load(){
      const n=++latest
      try{
        const data=await api.call<T>(path,token)
        if(active&&n===latest)set({data,at:Date.now(),error:''})
      }catch(e){
        if(active&&n===latest)set(old=>({...old,error:errorText(e),status:e instanceof Expired?401:e instanceof ApiError?e.status:undefined}))
      }
    }
    run.current=load
    void load()
    const timer=setInterval(load,every)
    return ()=>{active=false;clearInterval(timer)}
  },[path,token,every])
  const reload=useCallback(()=>run.current(),[])
  return {...state,reload}
}
