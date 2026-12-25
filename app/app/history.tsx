import {useEffect} from 'react'
import {View} from 'react-native'
import type {Emergency} from '../../shared/types'
import {Page,T,Hint,Button,time,c} from '../src/ui'
import {useApp} from '../src/runtime'
import {known,type Key} from '../src/words'
const kinds:Record<Emergency['kind'],Key>={fall:'Fall',crash:'Crash',hurt:'Hurt',ill:'Ill',other_person:'Someone else'}
const states:Record<Emergency['status'],Key>={checking:'Checking',open:'Open now',assigned:'On the way',on_scene:'At the scene',to_hospital:'To hospital',closed:'Closed',false_alarm:'Cancelled'}
export default function History(){
 const {s,t}=useApp()
 useEffect(()=>{s.refresh()},[s])
 const items=s.state?.emergencies??[]
 return <Page title={t('History')} footer={<Button label={t('Refresh')} onPress={()=>s.refresh()}/>}>
 {s.loading?<Hint>{t('Loading reports…')}</Hint>:!s.online?<Hint color={c.amber}>{t('Offline. Only reports already loaded are shown.')}</Hint>:!items.length&&<Hint>{t('No reports yet.')}</Hint>}
 {items.map(e=><View key={e.id} style={{gap:4,paddingBottom:16}}>
 <T medium size={20}>{(e.demo?t('TEST')+' · ':'')+t(kinds[e.kind])}</T>
 <T color={c.muted}>{t(states[e.status])}</T>
 <Hint>{e.code} · {new Date(e.at).toLocaleDateString('en-GB')} · {time(e.at)}</Hint>
 {e.log.map((l,i)=><Hint key={i}>{time(l.at)} · {known(t,l.text)}</Hint>)}
 </View>)}
 </Page>
}
