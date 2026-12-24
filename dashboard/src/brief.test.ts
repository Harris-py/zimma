import {afterEach,describe,it,expect} from 'vitest'
import type {Profile} from '../../shared/types'
import {brief,briefWords,groups,helpWith,toldOf} from './brief'
import {setLang,t,tServer,ur} from './strings'

const now=Date.parse('2026-06-01T10:10:00Z'),min=(n:number)=>new Date(now-n*60000).toISOString()
const card=(p:Partial<Profile>)=>({name:'A',phone:'',blood:'unknown',allergies:[],conditions:[],medicines:[],notes:'',contacts:[],share:true,...p}) as Profile
const crash={kind:'crash' as const,people:3,dangers:['crash' as const,'fire' as const],answers:{awake:'no' as const,breathing:'yes' as const,bleeding:'yes' as const,by:'crew' as const,at:min(3),from:{awake:{by:'crew' as const,at:min(3)},bleeding:{by:'crew' as const,at:min(3)},breathing:{by:'person' as const,at:min(8)}}}}
afterEach(()=>setLang('en'))
describe('two lines for the hospital',()=>{
  it('says kind, danger, people and condition, with who said it',()=>{
    expect(brief(crash,now).what).toBe('Road crash. Fire. 3 people at the scene. Not awake, heavy bleeding (checked by the crew, 3m ago). Breathing normally (told by the person, 8m ago).')
  })
  it('says what is not known, and does not repeat one person',()=>{
    expect(brief({kind:'ill',people:1},now)).toEqual({what:'Feeling ill. Condition not known.',help:[]})
    expect(brief({kind:'fall',people:1,answers:{awake:'unsure',by:'control',at:min(1)}},now).what).toBe('Fall. Not sure if awake (written by control, 1m ago). Not known: breathing, bleeding.')
  })
  it('uses hospital words for how to help, and leaves allergies and blood to the card',()=>{
    const b=brief({kind:'ill',people:1,profile:card({support:['deaf','wheelchair'],allergies:['Latex'],blood:'O-'})},now)
    expect(b.help).toEqual([{name:'Deaf or hard of hearing',how:'Show text on a screen.'},{name:'Uses a wheelchair',how:'Have a wheelchair ready.'}])
    expect(JSON.stringify(b)).not.toMatch(/Latex|O-|phone/)
    expect(helpWith('wheelchair',false)).toBe('Bring the wheelchair too.')
  })
  it('never shows what a computer only thinks it heard',()=>{
    const e={...crash,answers:undefined,dangers:undefined,media:[{id:'1',kind:'voice' as const,url:'',at:min(1),heard:{state:'done' as const,text:'SECRET',signs:[{k:'fire' as const,said:'SECRET'},{k:'awake' as const,said:'SECRET'}]}}]}
    expect(brief(e,now).what).toBe('Crash. 3 people at the scene. Condition not known.')
  })
  it('speaks Urdu with no English left',()=>{
    for(const w of briefWords.filter(Boolean))expect(ur[w],w).toBeTruthy()
    setLang('ur')
    const b=brief({...crash,profile:card({support:['blind','deaf','no_speech','wheelchair','confused']})},now)
    expect(b.what+JSON.stringify(b.help.map(h=>h.name+h.how))).not.toMatch(/[a-z]/i)
  })
})
describe('who said each answer',()=>{
  it('reads old records with one source for all',()=>{
    const old={awake:'yes' as const,bleeding:'no' as const,by:'person' as const,at:min(4)}
    expect(toldOf(old,'awake')).toEqual({by:'person',at:min(4)});expect(toldOf(old,'breathing')).toBeUndefined()
    expect(groups(old,now)).toEqual([{by:'person',when:'4m ago',asks:['awake','bleeding']}])
  })
})
it('translates the line about a second report and keeps the caller’s words',()=>{
  const line='Another report joined. Crash. People: 3. Note: Two are trapped. Hurry'
  expect(tServer(line)).toBe(line)
  setLang('ur');expect(tServer(line)).toBe(t('Another report joined. {x}. People: {n}.',{x:ur.Crash,n:3})+' '+ur.Note+': Two are trapped. Hurry')
})
