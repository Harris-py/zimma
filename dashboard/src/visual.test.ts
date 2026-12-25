import {describe,it,expect} from 'vitest'
import type {Emergency,Me,OwnRule,Profile,SignalRun,State} from '../../shared/types'
import {bearing,danger,frame,journey,news,onSvg,peaks,sensorWords} from './visual'
import {arrivals,bedParts,othersSee,sameJunction} from './next'
import {filled,whatsapp} from './marks'
import {setLang,t,tServer,ur} from './strings'
import {account,run,seed,state,tidy} from './mock'
import {advance,drive,roadLine} from './mockWorld'
import {center} from './model'
import * as rules from './rules'

const event=(p:Partial<Emergency>={}):Emergency=>({id:'1',code:'Z-1',kind:'fall',status:'open',at:'2026-06-01T10:00:00Z',sim:false,demo:true,...center,locationAt:'2026-06-01T10:00:00Z',exact:true,source:'app',people:1,reports:1,suspect:false,needsHuman:false,volunteers:0,media:[],log:[],...p})
describe('pictures',()=>{
  it('says the sensor reading in plain words',()=>{
    const s={peakG:3.5,freeFallMs:385,spin:2}
    expect(sensorWords(event({sensor:s}))).toBe('Hard hit after a fall')
    expect(sensorWords(event({kind:'crash',sensor:{...s,peakG:7}}))).toBe('Very hard hit while moving')
    expect(sensorWords(event({sensor:{...s,freeFallMs:0,peakG:1}}))).toBe('Light hit')
    expect(sensorWords(event())).toBe('')
  })
  it('fills the journey only from real events',()=>{
    expect(journey(event()).map(s=>s.state)).toEqual(['now','next','next','next','next','next'])
    const e=event({status:'on_scene',seen:{controlAt:'2026-06-01T10:00:20Z'},times:{accepted:'2026-06-01T10:01:00Z',arrived:'2026-06-01T10:08:00Z'}})
    expect(journey(e).map(s=>s.state)).toEqual(['done','done','done','now','next','next'])
    expect(journey({...e,seen:undefined}).find(s=>s.key==='seen')!.state).toBe('next')
  })
  it('sorts by the answers and knows that yes is bad only for bleeding',()=>{
    const a=(p:object)=>danger({by:'person',at:'',...p})
    expect([a({breathing:'no'}),a({awake:'no'}),a({bleeding:'yes'}),a({bleeding:'no',awake:'yes'}),danger()]).toEqual([0,1,2,3,3])
  })
  it('points the unit the right way and keeps the small map inside its picture',()=>{
    expect(bearing({lat:31,lng:74},{lat:32,lng:74})).toBeCloseTo(0)
    expect(bearing({lat:31,lng:74},{lat:31,lng:75})).toBeCloseTo(90,0)
    expect(onSvg(center)).toBe(true)
    const f=frame([center,{lat:31.56,lng:74.36}],1.5)
    expect(f.x>=0&&f.y>=0&&f.x+f.w<=1500.01&&f.y+f.h<=1500.01).toBe(true)
  })
  it('makes bars from sound',()=>{expect(peaks([0,.5,0,1],2)).toEqual([.5,1])})
  it('shows three allergy states, and an empty list is not "none"',()=>{
    const p={allergies:[] as string[]} as Profile
    const allergyState=(p:Profile)=>filled(p,'allergies')
    expect(allergyState(p)).toBe('empty')
    expect(allergyState({...p,noneKnown:['allergies']})).toBe('none')
    expect(allergyState({...p,allergies:['Latex'],noneKnown:['allergies']})).toBe('names')
  })
})
describe('hospital helpers',()=>{
  it('draws exactly the total number of places',()=>{
    const b=bedParts({total:10,occupied:6,held:2,reserve:3,down:1})
    expect(b).toEqual({occupied:6,held:2,down:1,reserve:1,free:0})
  })
  it('never hides a safety net hospital and lets a rule end by itself',()=>{
    const r={need:'icu',take:'not_now',keep:0,by:'',updatedAt:'',old:false} as OwnRule
    expect(othersSee(r,false,1e12)).toBe('hidden')
    expect(othersSee(r,true,1e12)).toBe('call_first')
    expect(othersSee({...r,until:'2001-01-01T00:00:00Z'},false,1e12)).toBe('can_be_asked')
  })
  it('counts arrivals by the hour in Lahore, today only',()=>{
    const r=(arrivedAt:string)=>({direction:'in',arrivedAt}) as never
    const h=arrivals([r('2026-06-01T03:10:00Z'),r('2026-05-31T03:10:00Z')],Date.parse('2026-06-01T10:00:00Z'))
    expect(h[8]).toBe(1);expect(h.reduce((a,b)=>a+b)).toBe(1)
  })
  it('finds a signal that two units need',()=>{
    const run=(id:string,...j:string[])=>({emergencyId:id,junctions:j.map(id=>({id,state:'asked'}))}) as unknown as SignalRun
    expect(sameJunction([run('a','x','y'),run('b','y')]).map(j=>j.id)).toEqual(['y'])
  })
})
describe('notifications',()=>{
  const s=(p:Partial<State>)=>({v:1,me:{role:'control'} as Me,emergencies:[],...p}) as State
  it('stays quiet at first, then tells about a new SMS and a new emergency once',()=>{
    const after=s({emergencies:[event()],sms:[{id:'m',at:'',direction:'in',number:'1',text:'HELP',status:'received'}]})
    expect(news(undefined,after)).toEqual([])
    expect(news(s({}),after).map(n=>n.type)).toEqual(['emergency','sms'])
    expect(news(after,after)).toEqual([])
  })
  it('puts a burst in one line',()=>{
    expect(news(s({}),s({emergencies:Array.from({length:20},(_,i)=>event({id:String(i)}))}))).toHaveLength(1)
  })
})
describe('Urdu',()=>{
  // Every text a screen passes to t() must have an Urdu line.
  it('covers every text on the screens',()=>{
    const missing=new Set<string>()
    for(const [f,text] of Object.entries(import.meta.glob('./*.{ts,tsx}',{query:'?raw',import:'default',eager:true}) as Record<string,string>).filter(([f])=>!/test|mock|strings/.test(f)))
      for(const m of text.matchAll(/\bt\((?:'((?:[^'\\])+)'|"([^"]+)")/g)){const k=m[1]??m[2];if(!ur[k])missing.add(f+': '+k)}
    expect([...missing]).toEqual([])
  })
  it('covers the word lists and keeps every blank to fill',()=>{
    for(const list of [rules.gates,rules.escorts,rules.prepSteps,rules.scopes])for(const v of Object.values(list))expect(ur[v],v).toBeTruthy()
    for(const [k,v] of Object.entries(ur))expect([...v.matchAll(/\{\w+\}/g)].map(String).sort(),k).toEqual([...k.matchAll(/\{\w+\}/g)].map(String).sort())
  })
  it('switches and translates known server lines only',()=>{
    setLang('ur');expect(t('{n} min',{n:4})).toBe('4 منٹ');expect(tServer('Crew arrived.')).toBe(ur['Crew arrived.']);expect(tServer('Dr Sana said wait')).toBe('Dr Sana said wait')
    setLang('en');expect(t('{n} min',{n:4})).toBe('4 min')
  })
})
describe('demo adapter follows the privacy rules',()=>{
  const d=seed();tidy(d)
  const see=(id:string)=>state(d,account(id))
  it('gives the signal desk and the viewer no emergency, card or hospital',()=>{
    for(const id of ['signals','gov']){const s=see(id);expect(s.emergencies.length+s.hospitals.length+(s.referrals?.length??0)).toBe(0);expect(JSON.stringify(s)).not.toMatch(/Hina|Penicillin|Latex/)}
    expect(see('signals').signalRuns!.length).toBe(2)
  })
  it('shows a card only to control, the crew and the hospital that said yes',()=>{
    const names=(id:string)=>see(id).emergencies.filter(e=>e.profile).map(e=>e.profile!.name)
    expect(names('control')).toHaveLength(4)
    expect(names('hosp1')).toEqual(['Hina Tariq (demo)'])
    expect(names('hosp3')).toEqual([]);expect(names('amb1')).toEqual([])
  })
  it('sends injury photos to an asked hospital, and takes them back after a no',()=>{
    const r=()=>see('hosp1').referrals!.find(r=>r.myReply!=='accepted'&&r.emergencyId)!
    expect(r().injuries).toHaveLength(2);expect(r().targets).toBeUndefined()
    run('/referrals/'+r().id+'/answer',d,account('hosp1'),{yes:false,reason:'No space'})
    expect(r().injuries).toBeUndefined()
  })
  it('never tells others a rule, a number or a reason',()=>{
    run('/hospital/rules',d,account('hosp3'),{need:'general',take:'not_now',keep:3,reason:'staff leave'},'PUT');tidy(d)
    const seen=see('amb1'),h=seen.hospitals.find(h=>h.name===account('hosp3').label)!
    expect(h.byNeed!.general).toBeUndefined();expect(seen.own).toBeUndefined()
    expect(JSON.stringify(seen)).not.toMatch(/staff leave|reserve|"keep"|"bags"/)
  })
  it('works for 40 emergencies',()=>{
    run('/sim/burst',d,account('control'),{count:50})
    expect(see('control').stats!.live).toBe(40)
  })
})
describe('demo roads',()=>{
  it('finds a road line that starts and ends in the right places',()=>{
    const to={lat:31.51,lng:74.34},line=roadLine(center,to)!
    expect(line.length).toBeGreaterThan(20);expect(line[0]).toEqual([center.lng,center.lat]);expect(line.at(-1)).toEqual([to.lng,to.lat])
    const {route,junctions}=drive('t',center,to)
    expect(advance('t',center,Object.assign({extra:1},to),1e6)).toEqual(to)
    expect(route.traffic).toBe(false);expect(junctions.length).toBeGreaterThan(0)
    expect(junctions.filter(j=>j.state==='asked').length).toBeLessThanOrEqual(3)
  })
})

it('the WhatsApp link needs a full mobile number and never a service number',()=>{
  const e={code:'Z-1',lat:31.47,lng:74.41,place:{en:'DHA'}}
  expect(whatsapp('0300 1234567',e,'Ali')).toMatch(/^https:\/\/wa\.me\/923001234567\?text=Zimma%20demo.*31\.47/)
  expect(whatsapp('+92 300 1234567',{...e,place:undefined},'Ali')).toMatch(/wa\.me\/923001234567.*do%20not%20know/)
  for(const n of ['1122','15','115','042 1122','+92 42 1122','0421122','130',''])expect(whatsapp(n,e,'Ali'),n).toBeNull()
})
