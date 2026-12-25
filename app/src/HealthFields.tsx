import {useEffect,useState} from 'react'
import {View} from 'react-native'
import type {Blood,Profile} from '../../shared/types'
import {request,type Place} from './api'
import {center,distance} from './domain'
import {useApp} from './runtime'
import {Button,Chips,Field,Hint,Pick,Row,c} from './ui'
// The same fields in the first setup and on the medical card.
type Patch=(change:Partial<Profile>)=>void
const groups:Blood[]=['A+','A-','B+','B-','AB+','AB-','O+','O-','unknown']
export const lists=[['allergies','Allergies'],['conditions','Illnesses'],['medicines','Medicines']] as const
export function Lists({p,patch}:{p:Profile;patch:Patch}){
 const {t}=useApp()
 return <>{lists.map(([k,label])=><View key={k} style={{gap:8}}><Field label={t(label)} value={p[k].join(',')} onChangeText={v=>patch({[k]:v?v.split(/[,،]/):[],...(v.trim()?{noneKnown:p.noneKnown?.filter(x=>x!==k)}:{})})}/>
 {!p[k].join('').trim()&&<Chips options={[['none',t('None known')]] as const} value={p.noneKnown?.includes(k)?['none']:[]} change={v=>patch({noneKnown:[...(p.noneKnown??[]).filter(x=>x!==k),...(v.length?[k]:[])]})}/>}</View>)}
 <Hint>{t('Separate items with a comma.')}</Hint></>
}
export function BloodPick({p,patch,from='self'}:{p:Profile;patch:Patch;from?:'self'|'report'}){
 const {t}=useApp()
 return <Pick options={groups.filter(b=>from==='self'||b!=='unknown').map(b=>[b,b==='unknown'?t('Not known'):b] as const)} value={from==='report'&&p.bloodFrom!=='report'?undefined:p.blood} change={b=>patch({blood:b,bloodFrom:from})}/>
}
export function Hospitals({choose}:{choose:(h:Place)=>void}){
 const {s,fix,t}=useApp(),base=s.data.base
 const [places,setPlaces]=useState<Place[]>(),[failed,fail]=useState(false),[query,search]=useState('')
 useEffect(()=>{
  let dead=false
  fail(false);setPlaces(undefined)
  request<{hospitals:Place[]}>(base,'places').then(d=>{if(!dead)setPlaces(d.hospitals)}).catch(()=>{if(!dead)fail(true)})
  return ()=>{dead=true}
 },[base,s.online])
 const nearby=places?.filter(h=>h.name.toLowerCase().includes(query.trim().toLowerCase())).map(h=>({...h,km:distance(fix??center,h)})).sort((a,b)=>a.km-b.km)
 return <><Field label={t('Search Lahore hospitals')} value={query} onChangeText={search}/>
 <Hint>{t(fix?'OpenStreetMap contributors · Distance from your last location':'OpenStreetMap contributors · Distance from Lahore centre')}</Hint>
 {failed?<Hint color={c.amber}>{t('List unavailable. Type a name and phone below.')}</Hint>:!nearby?<Hint>{t('Loading hospitals…')}</Hint>:!nearby.length?<Hint>{t('No matching hospitals.')}</Hint>:nearby.slice(0,query.trim()?20:8).map(h=><Row key={h.id} label={h.name} detail={t('{n} km',{n:h.km.toFixed(1)})} onPress={()=>choose(h)}/>)}</>
}
