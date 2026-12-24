import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fromGuard,type Asked} from '../src/domain'
import {read} from '../src/report'
const q:Asked={clientId:'c-1',created:1000,deadline:31000,body:{clientId:'c-1',kind:'fall',lat:31.5,lng:74.3,locationAt:'2026-12-24T10:00:00.000Z',demo:false,sensor:{peakG:4,freeFallMs:200,spin:0}}}
test('a question from the background keeps its id and its time',()=>{
 const p=fromGuard(q,5000)
 assert.equal(p.body.clientId,'c-1');assert.equal(p.deadline,31000);assert.equal(p.action,undefined)
 assert.equal(fromGuard(q,31000).action,'send-now') // nobody answered
 assert.equal(fromGuard({...q,choice:'send-now',tried:true},5000).attempted,true)
 assert.equal(fromGuard({...q,choice:'ok'},40000).action,'ok') // too late, the app then shows that help was asked for
})
test('a medicine with a dose is found without a heading, a result is not',()=>{
 const found=(l:string[])=>read(l).found.map(f=>f.field+': '+f.value)
 assert.deepEqual(found(['Metformin 500 mg twice daily','2. Warfarin 5 mg']),['medicines: Metformin 500 mg twice daily','medicines: Warfarin 5 mg'])
 assert.deepEqual(found(['Digoxin 1.2 ng/ml','Warfarin','No aspirin 75 mg','Insulin 5 - 25 uIU/ml','Stopped Metformin 500 mg']),[])
 assert.deepEqual(found(['Allergies:','Aspirin 75 mg']),['allergies: Aspirin 75 mg'])
})
test('the background rules are the same numbers as the rules in the app',()=>{
 const kt=readFileSync(new URL('../modules/zimma-guard/android/src/main/java/pk/zimma/guard/Detector.kt',import.meta.url),'utf8')
 for(const rule of ['g < 0.4','fall >= 100','g > 2.5','ms - fallEnd <= 500','speed > 25','g > 4','speed < 5','< 5_000','> 10_000'])assert.ok(kt.includes(rule),rule)
})
