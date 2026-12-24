// Loaded first by index.js, so Android can run it when it starts the app without any screen.
import type * as Location from 'expo-location'
import * as Tasks from 'expo-task-manager'
import * as Secure from 'expo-secure-store'
import type {Fix} from './domain'
export const locationKey='zimma.fix'
export const task='zimma-location'
export function fixOf({coords,timestamp}:Location.LocationObject):Fix{
 return {lat:coords.latitude,lng:coords.longitude,accuracyM:coords.accuracy??undefined,locationAt:new Date(timestamp).toISOString()}
}
Tasks.defineTask<{locations:Location.LocationObject[]}>(task,async({data,error})=>{
 const point=data?.locations?.at(-1)
 if(!error&&point)await Secure.setItemAsync(locationKey,JSON.stringify(fixOf(point)))
})
