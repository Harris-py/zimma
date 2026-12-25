import {describe,it,expect} from 'vitest'
import type {Connection,Hospital,Unit} from '../../shared/types'
import {askFirst,redCells,referralProblem,rankHospitals,leaveOrder,connectionView,canSend,unitText,shareToken,type Group} from './rules'
import {checkCsv} from './mockConnect'

describe('red cell table',()=>{
  const abo=(g:Group)=>g.slice(0,-1).replace('O','')
  it('matches the ABO and Rh rules for all 64 pairs',()=>{
    const groups=Object.keys(redCells) as Group[]
    expect(groups).toHaveLength(8)
    for(const patient of groups)for(const donor of groups){
      const ok=[...abo(donor)].every(a=>abo(patient).includes(a))&&(donor.endsWith('-')||patient.endsWith('+'))
      expect(redCells[patient].includes(donor),donor+' to '+patient).toBe(ok)
    }
    expect(redCells['O-']).toEqual(['O-'])
    expect(redCells['AB+']).toHaveLength(8)
  })
})
describe('referral form',()=>{
  const form={gate:'stable',reason:'ICU',condition:'Awake',tests:'None',treatment:'Fluids',familyAgrees:false,escort:'none'}
  it('passes a complete form, including a family that does not agree',()=>{
    expect(referralProblem(form,1,1)).toBe('')
  })
  it('requires the gate and every written field',()=>{
    for(const field of ['gate','reason','condition','tests','treatment','familyAgrees','escort'])
      expect(referralProblem({...form,[field]:undefined},1,1),field).not.toBe('')
    expect(referralProblem({...form,gate:'other'},1,1)).toContain('moved')
    expect(referralProblem({...form,treatment:'   '},1,1)).toContain('treatment')
  })
  it('requires a need and 1 to 5 hospitals',()=>{
    expect(referralProblem(form,0,1)).not.toBe('')
    expect(referralProblem(form,1,0)).not.toBe('')
    expect(referralProblem(form,1,6)).not.toBe('')
  })
})
describe('hospital order for a crew',()=>{
  const here={lat:31.5,lng:74.3}
  // away: how far north of the crew, in hundredths of a degree
  const h=(id:string,away:number,more:Partial<Hospital>={}):Hospital=>({id,name:id,lat:31.5+away/100,lng:74.3,services:['general'],safetyNet:true,teams:[],status:'can_be_asked',...more})
  const burns:Partial<Hospital>={services:['general','burns']}
  const rank=(list:Hospital[],want:Hospital['services'],ready:string[]=[])=>rankHospitals(list,here,want,ready).map(x=>x.id)
  const leave=(list:Hospital[],want?:Hospital['services'])=>leaveOrder(list,here,want).map(x=>x.id)
  it('ticks only the nearest three that can treat it, and none before a need is picked',()=>{
    const list=[h('far',9,burns),h('no',1),h('busy',2,{...burns,majorIncident:true}),h('a',3,burns),h('b',4,burns),h('c',5,burns)]
    expect(askFirst(list,here,['burns'])).toEqual(['a','b','c'])
    expect(askFirst(list,here,[])).toEqual([])
    expect(askFirst([h('no',1)],here,['burns'])).toEqual([])
  })
  it('puts every needed service above an offer',()=>{
    expect(rank([h('offered',1),h('able',9,{...burns,status:'call_first'})],['burns'],['offered'])).toEqual(['able','offered'])
  })
  it('counts only a hospital with all the services, not some',()=>{
    expect(rank([h('some',1,burns),h('all',9,{services:['burns','icu']})],['burns','icu'],['some'])).toEqual(['all','some'])
  })
  it('puts an offer first among equals, even call first and far',()=>{
    expect(rank([h('near',1,burns),h('offered',9,{...burns,status:'call_first'})],['burns'],['offered'])).toEqual(['offered','near'])
  })
  it('puts can be asked before call first, then nearest',()=>{
    expect(rank([h('call',1,{...burns,status:'call_first'}),h('far',9,burns),h('near',5,burns)],['burns'])).toEqual(['near','far','call'])
  })
  it('keeps a major incident last, even able, offered and near',()=>{
    expect(rank([h('incident',1,{...burns,majorIncident:true}),h('unable',9,{status:'call_first'})],['burns'],['incident'])).toEqual(['unable','incident'])
  })
  it('uses offered then nearest when no need is picked',()=>{
    expect(rank([h('far',5),h('call',1,{status:'call_first'}),h('offered',9)],[],['offered'])).toEqual(['offered','call','far'])
  })
  it('leaves first for a hospital with the services, then the nearest',()=>{
    const list=[h('near',1),h('able far',9,burns),h('able',5,burns)]
    expect(leave(list,['burns'])).toEqual(['able','able far','near'])
    expect(leave(list)).toEqual(['near','able','able far'])
  })
  it('never hides a hospital and never changes the list it was given',()=>{
    const list=[h('b',2,{status:'call_first',majorIncident:true}),h('a',1)]
    expect(leave(list,['burns'])).toEqual(['a','b'])
    expect(rank(list,['burns'])).toEqual(['a','b'])
    expect(list.map(x=>x.id)).toEqual(['b','a'])
  })
})
describe('connection display',()=>{
  const now=Date.parse('2026-06-01T10:00:00Z')
  const c:Connection={id:'1',name:'Partner',on:true,scopes:[],keyHint:'zk',in:0,out:0,waiting:0,failed:0,lastSeen:'2026-06-01T09:59:30Z'}
  it('never shows an off, silent or failing partner as healthy',()=>{
    expect(connectionView(c,now)).toEqual({tone:'safe',label:'On',seen:'30s ago'})
    expect(connectionView({...c,on:false,failed:2},now).label).toBe('Off')
    expect(connectionView({...c,failed:2},now).tone).toBe('warn')
    expect(connectionView({...c,lastSeen:undefined},now)).toEqual({tone:'',label:'On · not seen yet',seen:'Never'})
    expect(connectionView({...c,lastSeen:'2026-06-01T09:00:00Z'},now).label).toBe('On · quiet')
  })
  it('reads the token out of a shared link',()=>{
    expect(shareToken('/?share=abc&mock=1')).toBe('abc')
  })
  it('reports bad CSV rows before import',()=>{
    expect(checkCsv('units','external_id,label,kind,lat,lng\nA,One,ambulance,31.5,74.3\nB,Two,ambulance,999,74')).toMatchObject({rows:2,ok:1,errors:[{row:3}]})
    expect(checkCsv('units','name\nx').ok).toBe(0)
  })
})
describe('units',()=>{
  const u={onDuty:true,busy:false,kind:'transport'} as Unit
  it('never offers an emergency to a transport vehicle',()=>{
    expect(canSend(u)).toBe(false)
    expect(canSend({...u,kind:'motorbike'})).toBe(true)
    expect(unitText({kind:'motorbike',partner:'Demo Dispatch'})).toBe('Motorbike · via Demo Dispatch')
  })
})
