// Small pure rules used by the screens. Tested in rules.test.ts.
import type {Blood,Connection,Hospital,Need,Point,Scope,Team,Unit,Referral} from '../../shared/types'
import {km,since,words} from './model'
import {t} from './strings'

export type Group=Exclude<Blood,'unknown'>
// Standard ABO/Rh red cell table. Rows are the patient, values are donor groups.
export const redCells:Record<Group,Group[]>={
  'O-':['O-'],'O+':['O-','O+'],'A-':['O-','A-'],'A+':['O-','O+','A-','A+'],'B-':['O-','B-'],'B+':['O-','O+','B-','B+'],
  'AB-':['O-','A-','B-','AB-'],'AB+':['O-','O+','A-','A+','B-','B+','AB-','AB+']
}

export const unitKinds:Record<Unit['kind'],string>={ambulance:'Ambulance',motorbike:'Motorbike',transport:'Transport only'}
export const unitText=(u:{kind?:Unit['kind'];partner?:string})=>t(unitKinds[u.kind??'ambulance'])+(u.partner?' · '+t('via {x}',{x:u.partner}):'')
// A transport vehicle is never offered an emergency.
export const canSend=(u:Unit)=>u.onDuty&&!u.busy&&u.kind!=='transport'

export const teams:Record<Team,string>={emergency:'Emergency',surgery:'Surgery',anaesthesia:'Anaesthesia',children:'Children',heart:'Heart',brain:'Brain'}
export const prepSteps={resus_bay:'Resus bay ready',blood:'Blood ready',theatre:'Theatre ready',specialist:'Specialist called'}
export const gates={stable:'Patient is stable',no_treatment_here:"We don't have the treatment here"}
export const escorts={none:'No escort',nurse:'Nurse',doctor:'Doctor'}

// The referral gate. Returns what is missing, or '' when it can be sent.
export function referralProblem(f:Record<string,unknown>,needs:number,targets:number){
  const filled=(k:string)=>typeof f[k]==='string'&&!!(f[k] as string).trim()
  if(!needs)return 'Choose what the patient needs.'
  if(f.gate!=='stable'&&f.gate!=='no_treatment_here')return 'Choose why the patient can be moved.'
  if(!filled('reason'))return 'Write the reason for referral.'
  if(!filled('condition'))return 'Write the condition on leaving.'
  if(!filled('tests'))return 'Write the tests done, or "None".'
  if(!filled('treatment'))return 'Write the treatment given.'
  if(typeof f.familyAgrees!=='boolean')return 'Say if the family agrees.'
  if(!['none','nurse','doctor'].includes(f.escort as string))return 'Choose the escort.'
  if(targets<1||targets>5)return 'Choose 1 to 5 hospitals.'
  return ''
}
const hasAll=(h:Hospital,want:Need[])=>want.every(n=>h.services.includes(n))
// Best first: has every needed service, offered to take this patient, can be asked, then nearest in a straight line.
// A hospital in a major incident is last. This only sorts: nothing is hidden, and a person chooses.
// The crew asks these unless it changes them: the nearest that have everything the patient needs.
export const askFirst=(list:Hospital[],origin:Point,want:Need[],ready:string[]=[])=>want.length?rankHospitals(list.filter(h=>hasAll(h,want)&&!h.majorIncident),origin,want,ready).slice(0,3).map(h=>h.id):[]
export function rankHospitals<H extends Hospital>(list:H[],origin:Point,want:Need[],ready:string[]=[]){
  const score=(h:H)=>(h.majorIncident?8:0)+(hasAll(h,want)?0:4)+(ready.includes(h.id)?0:2)+(want.length&&h.status==='call_first'?1:0)
  return [...list].sort((a,b)=>score(a)-score(b)||km(origin,a)-km(origin,b))
}
// Where a crew may go without a yes: has every needed service first, then nearest. Every hospital stays in the list.
export const leaveOrder=<H extends Hospital>(list:H[],origin:Point,want:Need[]=[])=>
  [...list].sort((a,b)=>Number(hasAll(b,want))-Number(hasAll(a,want))||km(origin,a)-km(origin,b))
export const accepted=(r:Referral)=>r.direction==='in'&&r.myReply==='accepted'&&r.status!=='cancelled'

export const scopes:Record<Scope,string>={emergencies:'Emergencies',units:'Units',hospitals:'Hospitals',referrals:'Referrals',signals:'Signals'}
export function connectionView(c:Connection,now:number){
  const seen=c.lastSeen?since(c.lastSeen,now):t('Never')
  if(!c.on)return {tone:'',label:'Off',seen}
  if(c.failed>0)return {tone:'warn',label:'Needs attention',seen}
  if(!c.lastSeen)return {tone:'',label:'On · not seen yet',seen}
  // Quiet partners are not shown as live.
  if(now-Date.parse(c.lastSeen)>5*60000)return {tone:'warn',label:'On · quiet',seen}
  return {tone:'safe',label:'On',seen}
}
export const scopeText=(list:Scope[])=>list.map(words).join(', ')||t('Nothing shared')
export const shareToken=(url:string)=>new URL(url,'http://x').searchParams.get('share')??''
