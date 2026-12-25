import {Alert, Linking, PermissionsAndroid, Platform} from 'react-native'
import {isRunningInExpoGo} from 'expo'
import * as Location from 'expo-location'
import * as Secure from 'expo-secure-store'
import {task} from './background'
import * as SMS from 'expo-sms'
import {Camera} from 'expo-camera'
import {requestRecordingPermissionsAsync} from 'expo-audio'
import {recipient} from './domain'
import type {Key,Say} from './words'
import type {Point} from '../../shared/types'
import {vault} from './storage'

// Expo Go on Android can report itself as 'bare', so ask Expo directly.
export const go=isRunningInExpoGo()
export const canTrack=Platform.OS==='android'&&!go
export const canMap=go||Platform.OS==='ios'
export const disk=vault(Secure,'zimma.v1')
export {task,locationKey,fixOf} from './background'
export async function track(enabled:boolean){
 if(!canTrack)return
 if(!enabled){
   if(await Location.hasStartedLocationUpdatesAsync(task))await Location.stopLocationUpdatesAsync(task)
   return
 }
 if(!(await Location.requestForegroundPermissionsAsync()).granted||!(await Location.requestBackgroundPermissionsAsync()).granted)
   throw Error('Choose “Allow all the time” in phone settings.')
 await Location.startLocationUpdatesAsync(task,{accuracy:Location.Accuracy.Balanced,timeInterval:30000,distanceInterval:30,
 foregroundService:{notificationTitle:'Zimma location is on',notificationBody:'Saving the last location on this phone. Open Zimma to turn it off.'}})
}
async function notifications(){
 const n=await import('expo-notifications')
 const answer=await n.requestPermissionsAsync()
 // Some phones fail here. Updates still show, on the default channel.
 if(Platform.OS==='android')await n.setNotificationChannelAsync('alerts',{name:'Emergency updates',importance:n.AndroidImportance.HIGH}).catch(()=>{})
 return answer
}
export const permissions:{title:Key;info:Key;icon:'pin'|'text'|'camera'|'mic';ask:()=>Promise<{granted:boolean}>}[]=[
 {title:'Share your location',icon:'pin',info:'Show responders where to go. Your last location stays on this phone until you request help.',ask:Location.requestForegroundPermissionsAsync},
 {title:'Get updates',icon:'text',info:'See local updates if the ambulance status changes while the app is running. There are no remote alerts.',ask:notifications},
 {title:'Share photos',icon:'camera',info:'After you send for help, Zimma can take a front and back photo while open. You can skip before capture.',ask:Camera.requestCameraPermissionsAsync},
 {title:'Share a voice note',icon:'mic',info:'After sending help, record ten seconds of sound while the app is open. Tap Skip to stop.',ask:requestRecordingPermissionsAsync}
]
export function directions(p:Point,t:Say){
 Linking.openURL('https://www.google.com/maps/dir/?api=1&destination='+p.lat+','+p.lng).catch(()=>Alert.alert(t('Cannot open directions.')))
}
export async function notify(text:string){
 const n=await import('expo-notifications')
 n.setNotificationHandler({handleNotification:async()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:false,shouldSetBadge:false})})
 if((await n.getPermissionsAsync()).granted)await n.scheduleNotificationAsync({content:{title:'Zimma',body:text},trigger:Platform.OS==='android'?{channelId:'alerts'}:null})
}
// Old updates must not stay on the lock screen after the emergency is over.
export async function clearNotes(){if(Platform.OS!=='web')await (await import('expo-notifications')).dismissAllNotificationsAsync()}
export async function dial(number:string,t:Say){
 const target=recipient(number)
 if(!target)return Alert.alert(t('Demo: no call was made'))
 try{await Linking.openURL('tel:'+target)}catch{Alert.alert(t('Cannot open the phone app.'))}
}
export async function textTo(numbers:string[],message:string,t:Say){
 const safe=numbers.map(recipient)
 if(!safe.length||safe.some(n=>!n))return Alert.alert(t('No text was sent'),t('Check the numbers. Emergency numbers are blocked.'))
 try{
 if(await SMS.isAvailableAsync())await SMS.sendSMSAsync(safe as string[],message)
 else Alert.alert(t('This phone cannot send texts.'))
 }catch{Alert.alert(t('Cannot open Messages.'))}
}
// Bluetooth to phones nearby. Android 12 and newer ask for it by name, older ones ask for the location.
export async function allowNear(){
 if(Platform.OS!=='android')return false
 const p=PermissionsAndroid.PERMISSIONS,want=Number(Platform.Version)>=31?[p.BLUETOOTH_SCAN,p.BLUETOOTH_ADVERTISE,p.BLUETOOTH_CONNECT]:[p.ACCESS_FINE_LOCATION]
 const got=await PermissionsAndroid.requestMultiple(want)
 return want.every(k=>got[k]==='granted')
}
