import {describe,it,expect} from 'vitest'
import type {Connection,Unit} from '../../shared/types'
import {redCells,referralProblem,connectionView,canSend,unitText,shareToken,type Group} from './rules'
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
