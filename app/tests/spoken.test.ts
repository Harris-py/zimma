import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {Emergency} from '../../shared/types'
import {blank,createReport} from '../src/domain'
import {news,wantsVoice} from '../src/spoken'
import {restoreCard,tidy} from '../src/medical'

const e=(o:object={})=>({id:'e',status:'open',prompts:[],log:[],media:[],...o}) as unknown as Emergency
const unit={id:'u',label:'Unit 1 (demo)',etaMin:6}
test('voice is on for a blind person, and their own choice wins',()=>{
 assert.equal(wantsVoice({profile:blank}),false)
 assert.equal(wantsVoice({profile:{...blank,support:['blind']}}),true)
 assert.equal(wantsVoice({profile:{...blank,support:['blind']},aloud:false}),false)
 assert.equal(wantsVoice({profile:blank,aloud:true}),true)
})
test('each change is said once, and minutes ticking down are not a change',()=>{
 const p={...createReport('a','hurt'),skipped:true}
 const open=news(p,e()),coming=news(p,e({status:'assigned',unit})),later=news(p,e({status:'assigned',unit:{...unit,etaMin:5}}))
 assert.notEqual(open.id,coming.id);assert.equal(coming.id,later.id)
 assert.equal(coming.say('en'),'An ambulance is coming. About 6 min. Look for: Unit 1 (demo).')
 assert.notEqual(news(p,e({status:'assigned',unit:{...unit,id:'v'}})).id,coming.id)
 assert.equal(news(p,e({status:'assigned',unit:{...unit,etaMin:0}})).say('en'),'An ambulance is coming. Arriving now. Look for: Unit 1 (demo).')
 assert.match(coming.say('ur'),/[\u0600-\u06ff]/)
})
test('a question from the team is said before anything else',()=>{
 const p=createReport('a','hurt'),card={id:'c',card:'inside_building',at:new Date().toISOString()}
 assert.equal(news(p,e()).say('en'),'Help is asked for. Breathing normally?')
 assert.equal(news(createReport('a','fall'),e()).say('en'),'Help is asked for. Awake?')
 assert.equal(news(p,e({prompts:[card]})).say('en'),'Are you inside a building?')
})
test('old or broken cards stay readable',()=>{
 assert.deepEqual(restoreCard({support:['deaf','x'] as never}).support,['deaf'])
 assert.equal('support' in tidy({...blank,support:[]}),false)
})
