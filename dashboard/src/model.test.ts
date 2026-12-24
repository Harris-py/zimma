import {describe,it,expect} from 'vitest'
import type {Emergency,Hospital,Referral} from '../../shared/types'
import {center,queue,attention,duration,since,clock,km,estimate,mapData,privateAccess,demoName,incoming} from './model'

function event(id:string,props:Partial<Emergency>={}):Emergency{
  return {id,code:id,kind:'ill',status:'open',at:'2026-06-01T10:00:00Z',sim:false,demo:true,...center,locationAt:'2026-06-01T09:59:59Z',exact:true,source:'app',people:1,reports:1,suspect:false,needsHuman:false,media:[],log:[],volunteers:0,...props}
}
const assigned=event('crew',{status:'assigned',unit:{...center,lat:31.5,id:'1',label:'Unit 1',service:'Demo',km:4,etaMin:9}})
const accepted=event('bed',{...assigned,hospital:{id:'2',name:'Hospital (demo)',confirmedBy:'Duty doctor'}})
const complete=event('closed',{status:'closed',needsHuman:true})
describe('queue',()=>{
  it('surfaces manual checks then the oldest waiting person without mutating the live list',()=>{
    const list=[assigned,complete,event('later',{at:'2026-06-01T10:00:10Z'}),event('first'),event('check',{needsHuman:true,status:'on_scene'})]
    expect(queue(list).map(e=>e.id)).toEqual(['check','first','later','crew','closed'])
    expect(list[0]).toBe(assigned)
    expect(attention(complete)).toBe(false)
  })
  it('keeps a safe report open for a phone check',()=>{
    expect(attention(event('a',{saysSafe:{at:'2026-06-01T10:00:10Z',by:'person'}}))).toBe(true)
  })
})
describe('time text',()=>{
  it('uses Pakistan time and handles missing, subsecond and stale values',()=>{
    expect(clock('2026-06-01T21:05:03Z')).toBe('02:05:03')
    expect([null,-2,59.9,60,125,3600,90000].map(duration)).toEqual(['—','0s','59s','1m','2m 5s','1h 0m','1d 1h'])
    expect(since('2026-06-01T21:05:03Z',Date.parse('2026-06-01T21:05:10Z'))).toBe('7s ago')
  })
})
describe('map data',()=>{
  it('keeps the selected marker separate and draws a straight unit-patient-hospital line, longitude first',()=>{
    const hospital:Hospital={id:'2',name:'Hospital (demo)',lat:31.51,lng:74.35,safetyNet:false,status:'call_first',services:['icu'],teams:[]}
    const {points,line}=mapData([event('other'),complete,accepted],accepted,[hospital])
    expect(points.features.map(f=>f.properties.id)).toEqual(['other'])
    expect(line.features[0].geometry.coordinates).toEqual([[74.3436,31.5],[74.3436,31.5497],[74.35,31.51]])
    expect(mapData([],event('none')).line.features).toEqual([])
  })
  it('supports 40 points and estimates travel time',()=>{
    expect(mapData(Array.from({length:40},(_,i)=>event(String(i)))).points.features).toHaveLength(40)
    expect(km(center,center)).toBe(0)
    expect(km(center,assigned.unit!)).toBeCloseTo(5.53,1)
    expect(estimate(10)).toBe(29)
  })
})
describe('permission display',()=>{
  it('only shows card and media to control and the matching crew and hospital',()=>{
    expect(privateAccess('control',assigned)).toBe(true)
    expect(privateAccess('ambulance',assigned,'1')).toBe(true)
    expect(privateAccess('ambulance',assigned,'2')).toBe(false)
    expect(privateAccess('hospital',accepted,undefined,'2')).toBe(true)
    expect(privateAccess('hospital',accepted,undefined,'1')).toBe(false)
    expect(privateAccess('hospital',event('empty'))).toBe(false)
    expect(privateAccess('ambulance',event('empty'))).toBe(false)
  })
  it('keeps the demo suffix exactly once',()=>{
    expect(demoName(demoName('Mayo Hospital'))).toBe('Mayo Hospital (demo)')
  })
  it('does not ask for another reply after another hospital accepts',()=>{
    const r={direction:'in',status:'open',myReply:'pending'} as Referral
    expect(incoming(r)).toBe(true)
    expect(incoming({...r,status:'accepted'})).toBe(false)
    expect(incoming({...r,myReply:'declined'})).toBe(false)
    expect(incoming({...r,status:'departed',myReply:'warned'})).toBe(false)
  })
})
