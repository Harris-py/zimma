// The 3-second card and family cards. An empty list is "not filled" unless the person said there is none.
import type {Profile} from '../../shared/types'
import {blank,type Report} from './domain'
export type List='allergies'|'conditions'|'medicines'
export const listState=(p:Profile,k:List):'filled'|'none'|'empty'=>p[k].length?'filled':p.noneKnown?.includes(k)?'none':'empty'
export function tidy(p:Profile):Profile{
 const next={...p,name:p.name.trim()}
 for(const k of ['allergies','conditions','medicines'] as const)next[k]=p[k].map(x=>x.trim()).filter(Boolean)
 next.noneKnown=p.noneKnown?.filter(k=>!next[k].length)
 if(!next.noneKnown?.length)delete next.noneKnown
 if(!next.watch?.length)delete next.watch
 if(!next.support?.length)delete next.support
 if(!next.hospitalFileNo?.trim())delete next.hospitalFileNo
 if(!next.relation?.trim())delete next.relation
 if(next.blood==='unknown')delete next.bloodFrom
 else next.bloodFrom??='self'
 if(!next.myHospital?.name&&!next.myHospital?.phone)delete next.myHospital
 return next
}
export const person=(owner:Profile,who?:number):Profile=>who===undefined?owner:owner.family?.[who]??{...blank,share:owner.share}
// A family card never holds a family of its own, and one switch decides sharing for all cards.
export function put(owner:Profile,who:number|undefined,p:Profile):Profile{
 if(who===undefined)return share({...p,family:owner.family},p.share)
 const {family:_,...card}=p,family=[...owner.family??[]]
 family[who]=card
 return share({...owner,family},owner.share)
}
export function remove(owner:Profile,who:number):Profile{
 const family=owner.family?.filter((_,i)=>i!==who),next={...owner,family}
 if(!family?.length)delete next.family
 return next
}
function share(p:Profile,on:boolean):Profile{
 const next={...p,share:on}
 if(p.family?.length)next.family=p.family.map(f=>({...f,share:on}));else delete next.family
 return next
}

// Cards written before family cards and explicit "none" choices may lack list fields.
export function restoreCard(raw:Partial<Profile>={},owner=true):Profile{
 const strings=(v:unknown):string[]=>(Array.isArray(v)?v:[v]).filter(x=>typeof x==='string'&&x.trim())
 const {family,...card}=raw
 const p:Profile={...blank,...card,share:raw.share===true,
  name:typeof raw.name==='string'?raw.name:'',phone:typeof raw.phone==='string'?raw.phone:'',
  allergies:strings(raw.allergies),medicines:strings(raw.medicines),conditions:strings(raw.conditions),
  contacts:Array.isArray(raw.contacts)?raw.contacts.filter(c=>typeof c?.name==='string'&&typeof c.phone==='string'):[]}
 p.noneKnown=Array.isArray(raw.noneKnown)?raw.noneKnown.filter(k=>['allergies','conditions','medicines'].includes(k)&&!p[k].length):undefined
 p.watch=Array.isArray(raw.watch)?raw.watch.filter(w=>['blood_thinner','insulin','heart_device','pregnant'].includes(w)):undefined
 p.support=Array.isArray(raw.support)?raw.support.filter(w=>['blind','deaf','no_speech','wheelchair','confused'].includes(w)):undefined
 if(owner&&Array.isArray(family))p.family=family.map(f=>restoreCard(f??{},false))
 return p
}

// Use the selected card offline too. An old index alone cannot identify a relative.
export function helperCard(owner:Profile,body:Report){
 if(body.kind!=='other_person')return owner
 const member=body.forFamily===undefined?undefined:owner.family?.[body.forFamily]
 return body.forFamilyName&&member?.name===body.forFamilyName?member:undefined
}
