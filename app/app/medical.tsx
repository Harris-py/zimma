import {useLocalSearchParams} from 'expo-router'
import Card from '../src/Card'
// "?part=family" opens that part at once, from the reminder on Home.
export default function Medical(){return <Card start={useLocalSearchParams<{part?:string}>().part}/>}
