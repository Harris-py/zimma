import {useEffect,useState} from 'react'
import {Alert,View} from 'react-native'
import Svg,{Polyline,Line} from 'react-native-svg'
import {useApp,useReadings} from '../src/runtime'
import {statusLine} from '../src/signals'
import {guard} from '../src/guard'
import {allowNear} from '../src/device'
import {Button,Page,T,c,st,Hint,Toggle,Pick,Row,onBlack} from '../src/ui'
const hears={yes:'During the question the phone listens for “help”. The sound stays on this phone and is not saved.',
 no:'This phone cannot listen by itself. Use the buttons during the question.',
 add:'This phone can listen for “help” after you add its free speech language. If Urdu is not offered, Hindi also hears “madad”. Until then, use the buttons.',
 mic:'To listen for “help” during the question, Zimma needs the microphone. Until then, use the buttons.',
 unknown:'This phone may be able to listen for “help”. Do not depend on it. Use the buttons.'} as const
const read=()=>{try{return guard?.state()}catch{return}}
// What the phone still has to allow. Shown only in the installed Android app.
function Closed({on}:{on:boolean}){
 const {t}=useApp(),[now,set]=useState(read)
 useEffect(()=>{const id=setInterval(()=>set(read()),2000);return ()=>clearInterval(id)},[])
 if(!guard)return <Hint>{t('Keep the app open. Detection pauses when locked. A throw can look like a fall. Protection comes back by itself 5 seconds after a check ends.')}</Hint>
 return <View style={{gap:12}}>
 <T bold size={20}>{t('While Zimma is closed')}</T>
 <T medium color={on&&now?.running?c.green:c.muted}>{t(!on?'Protection off.':now?.running?'Also watching when Zimma is closed or the phone is locked.':'Protection is starting.')}</T>
 <View style={{flexDirection:'row',gap:12,backgroundColor:c.soft,borderRadius:18,padding:16}}><View style={{flex:1,gap:4}}><T bold>{t('AI fall check')}</T><Hint>{t('A small AI on this phone looks at the movement and decides if it was a fall. It works without internet. It only asks if you are OK.')}</Hint></View></View>
 <Hint>{t('A hard fall, then 2 seconds without moving, or a crash above 25 km/h. You have 30 seconds to answer.')}</Hint>
 {on&&!!now&&!now.unrestricted&&<View style={{gap:8}}><Hint color={c.amber}>{t('Your phone may stop Zimma to save battery. Open Battery and choose Unrestricted.')}</Hint><Button label={t('Open phone settings')} onPress={()=>guard?.open('app')}/></View>}
 {on&&!!now&&(!now.fullScreen||!now.notifications)&&<View style={{gap:8}}><Hint color={c.amber}>{t('Allow notifications and full screen, so the question shows on a locked phone.')}</Hint><Button label={t('Allow')} onPress={()=>guard?.open(now.notifications?'fullScreen':'app')}/></View>}
 <Hint>{t(hears[now?.listens??'no'])}</Hint>
 {now?.listens==='add'&&<Button label={t('Add the speech language')} onPress={()=>{try{guard?.addSpeech()}catch{/* the hint stays */}}}/>}
 {now?.listens==='mic'&&<Button label={t('Open phone settings')} onPress={()=>guard?.open('app')}/>}
 <Button label={t('Try the alarm')} disabled={!on} onPress={()=>Alert.alert(t('Try the alarm?'),t('It rings in 5 seconds. Lock the phone to test it. Tap I’m OK, or help is asked for in the demo.'),[{text:t('Cancel'),style:'cancel'},{text:t('Start'),onPress:()=>{try{guard?.test()}catch{/* nothing started */}}}])}/>
 </View>
}
// Carry a sealed call for help for somebody nearby who has no internet.
function Near(){
 const {s,t}=useApp(),on=!!s.data.near,[l,set]=useState<ReturnType<NonNullable<typeof guard>['links']>>()
 useEffect(()=>{if(!guard)return;const look=()=>{try{set(guard!.links())}catch{/* older app */}};look();const id=setInterval(look,2000);return ()=>clearInterval(id)},[])
 if(!guard||!l?.canRelay)return null
 return <View style={{gap:12}}>
 <T bold size={20}>{t('Help phones near you')}</T>
 <Toggle label={t('Carry calls for help')} value={on} change={v=>{if(!v)return void s.save({near:false});allowNear().then(ok=>ok?s.save({near:true}):Alert.alert(t('Bluetooth is not allowed'),t('Allow “Nearby devices” in phone settings.'))).catch(()=>{})}}/>
 <Hint>{t('If somebody close to you needs help and has no internet, your phone takes their sealed request over Bluetooth and sends it. You cannot read it.')}</Hint>
 {on&&!l.bluetooth&&<Button label={t('Turn on Bluetooth')} onPress={()=>guard?.connect('bluetooth')}/>}
 {on&&l.carrying>0&&<T medium color={c.amber}>{t('Carrying {n} now. Connect to the internet to send it.',{n:l.carrying})}</T>}
 </View>
}
export default function Sensors(){
 const {s,t,armed,watch,arm,mode,choose,location}=useApp()
 const {graph,motion}=useReadings()
 const [tools,show]=useState(mode==='drop')
 const last=graph.at(-1),status=statusLine({base:s.data.base,loading:s.loading,online:s.online,networkOn:s.state?.networkOn,watch,location})
 const line=(label:string,value:string)=><View style={st.row}><T color={c.muted} style={st.grow}>{label}</T><T medium>{value}</T></View>
 return <Page title={t('Protection')}>
 <T medium color={status.attention?c.amber:c.muted}>{status.parts.map(k=>t(k)).join(' ')}</T>
 <Toggle label={t('Fall and crash watch')} value={armed} change={arm}/>
 <Closed on={armed}/>
 <Near/>
 <View><Row icon="clock" label={t('Test and live readings')} detail={mode==='drop'?t('Drop test'):undefined} open={tools} onPress={()=>show(!tools)}/>
 {tools&&<View style={{gap:16,paddingTop:8}}>
 <Pick options={[['vehicle',t('Vehicle')],['drop',t('Drop test')]] as const} value={mode} change={choose}/>
 <Hint>{t(mode==='drop'?'TEST · Below 0.4 g for 100 ms, then above 2.5 g within 0.5 s. You have 10 seconds to answer.':'Above 25 km/h, then a hit above 4 g, then below 5 km/h within 10 seconds. You have 30 seconds to answer.')}</Hint>
 {armed&&graph.length?<View style={{direction:'ltr'}}><Svg width="100%" height={150} viewBox="0 0 300 160" preserveAspectRatio="none">
 {[10,80,150].map(y=><Line key={y} x1={0} y1={y} x2={300} y2={y} stroke={c.line}/>)}
 {(['g','spin'] as const).map(k=><Polyline key={k} strokeWidth={2} strokeDasharray={k==='spin'?[4,3]:undefined} fill="none" stroke={k==='g'?c.ink:onBlack(c.moving)} points={graph.map((v,i)=>`${300-(graph.length-1-i)*3.33},${150-Math.min(140,v[k]*(k==='g'?28:12))}`).join(' ')}/>)}
 </Svg><Hint>{t('Solid line: g. Dashed line: spin.')}</Hint></View>:<Hint>{t(armed?'Waiting for motion…':'Turn protection on to see live readings.')}</Hint>}
 <View style={{gap:8}}>
 {line(t('Motion'),(last?.g.toFixed(2)??'…')+' g')}{line(t('Spin'),(last?.spin.toFixed(2)??'…')+' rad/s')}{line(t('Last free fall'),(motion.lastFall??0).toFixed(0)+' ms')}{line(t('Peak'),(motion.peak?.toFixed(2)??'0')+' g')}{line(t('Speed'),last?.speed===undefined?'…':last.speed.toFixed(1)+' km/h')}
 </View>
 </View>}</View>
 </Page>
}
