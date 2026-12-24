import {lazy,type ComponentType} from 'react'
// On a bad network a part of the page may not arrive. Keep asking for it, so the list and buttons around it never go blank.
export const again=<P,>(load:()=>Promise<{default:ComponentType<P>}>)=>{
  const ask=():Promise<{default:ComponentType<P>}>=>load().catch(()=>new Promise(r=>setTimeout(r,3000)).then(ask))
  return lazy(ask)
}
