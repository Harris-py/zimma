import {z} from 'zod'
import {groups,services} from './db.ts'

const teams=['emergency','surgery','anaesthesia','children','heart','brain'] as const
// PostgreSQL text and JSONB cannot store a zero byte, and JSONB no half of an emoji, which a cut-off text can end with.
const plainText=z.string().overwrite(t=>t.replace(/\p{Cs}/gu,'\ufffd')).trim().regex(/^[^\0]*$/u)
export const text=plainText.max(1600)
export const short=plainText.min(1).max(160)
// A call for help is never refused because its note is long. The end is cut.
const cutText=z.string().transform(t=>t.trim().slice(0,1600).replace(/[\ud800-\udbff]$/,'')).pipe(text)
export const id=z.uuid()
export const kinds=['fall','crash','hurt','ill','other_person'] as const
export const lat=z.number().min(-90).max(90),lng=z.number().min(-180).max(180)
const accuracyM=z.number().min(0).max(10000000).transform(Math.round).optional()
export const timestamp=z.iso.datetime({offset:true})
const point={lat,lng,accuracyM}
export const landmark=plainText.max(120).regex(/^[^<>\p{Cc}]*$/u).optional()
export const location=z.object({...point,at:timestamp,battery:z.number().min(0).max(100).transform(Math.round).optional(),landmark})
export const dangers=z.object({tags:z.array(z.enum(['crash','fire','trapped','electric'])).max(4)})
// A landmark may be the only clue there is, so it may come without a position.
export const place=z.union([location,z.object({lat:z.undefined().optional(),lng:z.undefined().optional(),at:timestamp,landmark:landmark.unwrap(),battery:location.shape.battery})])
export const yesNo=z.enum(['yes','no'])
const maybe=z.enum(['yes','no','unsure']).optional()
export const answers=z.object({awake:maybe,breathing:maybe,bleeding:maybe,at:timestamp}).refine(a=>a.awake||a.breathing||a.bleeding)
export const promptCard=z.enum(['safe_to_talk','see_ambulance','someone_with_you','inside_building','meet_at_road'])
const need=z.enum(services),until=timestamp.nullable().optional()
export const rule=z.object({need,take:z.enum(['yes','call_first','not_now']).optional(),keep:z.int().min(0).max(100000).optional(),until,reason:plainText.max(300).nullable().optional()})
export const kit=z.object({item:z.enum(['ct','mri','xray','ultrasound','cath_lab','lab_24h','blood_bank','burns_unit','neonatal','dialysis','oxygen']),state:z.enum(['working','down','none'])})
const many=z.int().min(0).max(100000).optional()
export const flow=z.object({inEr:many,waiting:many,waitingIcu:many,arrivedToday:many,sentToday:many,longestWaitMin:many.nullable()})
export const spot=z.enum(['resus','minor_theatre','theatre','surgical','medical','ortho','neuro','labour','children'])
export const bringTo=z.object({spot,gate:plainText.max(40).optional()})
const named=plainText.max(80)
export const onCall=z.object({shift:z.enum(['morning','evening','night']),dms:named.min(1),cmo:z.array(named.min(1)).max(10).default([]),unitMedical:named.default(''),unitSurgical:named.default(''),handOver:z.boolean().default(false)})
export const disaster=z.object({on:z.boolean(),confirmedBy:named.min(1),reason:plainText.max(300).default(''),hospitalId:id.optional()})
const severity=z.enum(['red','yellow','green','dead'])
export const casualty=z.object({severity,area:spot,police:z.boolean().default(false)})
export const casualtyPatch=z.object({severity:severity.optional(),area:spot.optional(),police:z.boolean().optional(),handedOver:z.boolean().optional()})
export const advice=z.object({needs:z.array(need).min(1).max(5),text:plainText.max(300).optional()})
export const bloodRequest=z.object({group:z.enum(groups),component:z.enum(['red_cells','plasma','platelets']),bags:z.int().min(1).max(50),neededBy:timestamp,
 urgency:z.union([z.literal(1),z.literal(2),z.literal(3)]),targets:z.array(short).min(1).max(5).refine(t=>new Set(t).size===t.length)})
export const bloodAnswer=z.object({yes:z.boolean(),bags:z.int().min(1).max(50).optional(),reason:plainText.max(300).optional()})
export const call=z.object({...point,kind:z.enum(kinds),note:cutText.optional(),people:z.int().min(1).max(1000).default(1),
  locationAt:timestamp.optional(),sensor:z.object({peakG:z.number(),freeFallMs:z.number(),spin:z.number(),speedKmh:z.number().optional()}).optional(),
  demo:z.boolean().default(false),clientId:short.optional(),
  // A wrong number must not stop the alert, and must not bring back the sender's card either.
  forFamily:z.int().min(0).max(5).catch(-1).optional(),forFamilyName:plainText.max(1600).optional().catch(undefined)})
export const phoneCall=call.required({clientId:true,locationAt:true})
export const blood=z.enum([...groups,'unknown'])
const list=z.array(text).max(50)
const contact=z.object({name:text,phone:plainText.max(64)})
const card=contact.extend({age:z.int().min(0).max(130).optional(),blood,allergies:list,conditions:list,medicines:list,
  notes:text,contacts:z.array(contact).max(10),myHospital:contact.extend({id:text.optional()}).optional(),share:z.boolean(),checkedAt:timestamp.optional(),
  noneKnown:z.array(z.enum(['allergies','conditions','medicines'])).max(3).optional(),watch:z.array(z.enum(['blood_thinner','insulin','heart_device','pregnant'])).max(4).optional(),
  support:z.array(z.enum(['blind','deaf','no_speech','wheelchair','confused'])).max(5).optional(),
  hospitalFileNo:plainText.max(64).optional(),bloodFrom:z.enum(['self','report']).optional(),relation:plainText.max(60).optional()})
export const profile=card.extend({family:z.array(card).max(6).optional()})
export const info=z.object({services:z.array(z.enum(services)).max(services.length).optional(),dutyDoctor:text.optional(),
  roster:z.array(z.object({team:z.enum(teams),name:short,onDuty:z.boolean()})).max(60).optional()})
export const transfer=z.object({needs:z.array(z.enum([...services,'ot'])).min(1).max(11),urgency:z.union([z.literal(1),z.literal(2),z.literal(3)]),
 age:z.enum(['child','adult','elderly']),blood:blood.optional(),note:text.default(''),treatment:text.default(''),reason:text.default(''),
 targets:z.array(id).min(1).max(5).refine(t=>new Set(t).size===t.length),mediaIds:z.array(id).max(4).default([])})
export const answer=z.object({yes:z.boolean(),reason:text.optional(),confirmedBy:text.optional()})
// A hospital may also advise: {advise:{needs,text}} in place of a yes or no.
export const reply=z.union([z.object({advise:advice}),answer])
export const unit=z.object({onDuty:z.boolean().optional(),lat:lat.optional(),lng:lng.optional()}).refine(u=>(u.lat==null)===(u.lng==null))
export const count=z.int().min(0).max(100000)
export const bed=z.object({bed:z.enum(['er','icu','ventilator','ot']),total:count,occupied:count,reserve:count,down:count.optional()})
export const sim=z.object({running:z.boolean().optional(),auto:z.boolean().optional(),speed:z.int().min(1).max(20).optional(),perMinute:z.int().min(0).max(30).optional()})
// The written record a hospital must give before it may send a patient away.
export const gate=z.object({gate:z.enum(['stable','no_treatment_here']),condition:text.default(''),tests:text.default(''),
 familyAgrees:z.boolean().default(false),escort:z.enum(['none','nurse','doctor']).default('none')})
export const prep=z.object({done:z.array(z.enum(['resus_bay','blood','theatre','specialist'])).max(4)})

export const partnerKind=z.enum([...kinds,'accident','medical'])
export const partner=z.object({external_id:short,kind:partnerKind,lat,lng,accuracy_m:accuracyM,happened_at:timestamp,note:text.optional(),
 people:z.int().min(1).max(1000).default(1),consent:z.literal(true)})
export const partnerPatch=z.object({at:timestamp,lat:lat.optional(),lng:lng.optional(),note:text.optional()}).refine(p=>(p.lat==null)===(p.lng==null))
export const partnerAnswer=z.object({unit_external_id:short,yes:z.boolean(),at:timestamp})
export const partnerStatus=z.object({unit_external_id:short,status:z.enum(['arrived','done']),at:timestamp})
export const partnerUnit=z.object({label:short,kind:z.enum(['ambulance','motorbike','transport']),lat,lng,state:z.enum(['free','busy','off']),at:timestamp})
export const partnerReply=z.object({at:timestamp,yes:z.boolean().optional(),reason:text.optional(),confirmed_by:text.optional(),advise:advice.optional()}).refine(b=>(b.yes===undefined)!==(b.advise===undefined))
export const partnerService=z.object({take:z.enum(['yes','call_first','not_now']),keep:count.optional(),until,at:timestamp})
export const partnerBeds=z.object({bed:z.enum(['er','icu','ventilator','ot']),total:count,occupied:count,reserve:count,down:count.optional(),at:timestamp})
export const partnerReady=z.object({ready:z.boolean(),at:timestamp})
export const partnerHospital=z.object({status:z.enum(['can_be_asked','call_first']),at:timestamp})
const scopes=z.array(z.enum(['emergencies','units','hospitals','referrals','signals'])).min(1).max(5)
const link=z.union([z.literal('').transform(()=>null),z.string().max(500)]).nullable().optional()
export const connection=z.object({name:short,scopes,webhookUrl:link,pullUrl:link})
export const connectionPatch=z.object({on:z.boolean().optional(),scopes:scopes.optional(),webhookUrl:link,pullUrl:link,hospitalIds:z.array(id).max(200).optional()})
