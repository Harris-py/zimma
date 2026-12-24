import {View} from 'react-native'
import Svg,{Polyline,Line} from 'react-native-svg'
import {useApp} from '../src/runtime'
import {statusLine} from '../src/signals'
import {Page,T,c,st,Hint,Toggle,Pick} from '../src/ui'
export default function Sensors(){
 const {s,t,graph,motion,armed,watch,arm,mode,choose,location}=useApp()
 const last=graph.at(-1),status=statusLine({base:s.data.base,loading:s.loading,online:s.online,networkOn:s.state?.networkOn,watch,location})
 const line=(label:string,value:string)=><View style={st.row}><T color={c.muted} style={st.grow}>{label}</T><T medium>{value}</T></View>
 return <Page title={t('Protection')}>
 <T medium color={status.attention?c.amber:c.muted}>{status.parts.map(k=>t(k)).join(' ')}</T>
 <Toggle label={t('Fall and crash watch')} value={armed} change={arm}/>
 <Pick options={[['vehicle',t('Vehicle')],['drop',t('Drop test')]] as const} value={mode} change={choose}/>
 <Hint>{t(mode==='drop'?'TEST · Below 0.4 g for 100 ms, then above 2.5 g within 0.5 s. You have 10 seconds to answer.':'Above 25 km/h, then a hit above 4 g, then below 5 km/h within 10 seconds. You have 30 seconds to answer.')}</Hint>
 {armed&&graph.length?<View style={{direction:'ltr'}}><Svg width="100%" height={150} viewBox="0 0 300 160" preserveAspectRatio="none">
 {[10,80,150].map(y=><Line key={y} x1={0} y1={y} x2={300} y2={y} stroke={c.line}/>)}
 {(['g','spin'] as const).map(k=><Polyline key={k} strokeWidth={2} strokeDasharray={k==='spin'?[4,3]:undefined} fill="none" stroke={k==='g'?c.ink:c.moving} points={graph.map((v,i)=>`${300-(graph.length-1-i)*3.33},${150-Math.min(140,v[k]*(k==='g'?28:12))}`).join(' ')}/>)}
 </Svg><Hint>{t('Solid line: g. Dashed line: spin.')}</Hint></View>:<Hint>{t(armed?'Waiting for motion…':'Turn protection on to see live readings.')}</Hint>}
 <View style={{gap:8}}>
 {line(t('Motion'),(last?.g.toFixed(2)??'…')+' g')}{line(t('Spin'),(last?.spin.toFixed(2)??'…')+' rad/s')}{line(t('Last free fall'),(motion.lastFall??0).toFixed(0)+' ms')}{line(t('Peak'),(motion.peak?.toFixed(2)??'0')+' g')}{line(t('Speed'),last?.speed===undefined?'…':last.speed.toFixed(1)+' km/h')}
 </View>
 <Hint>{t('Keep the app open. Detection pauses when locked. A throw can look like a fall. Protection comes back by itself 5 seconds after a check ends.')}</Hint>
 </Page>
}
