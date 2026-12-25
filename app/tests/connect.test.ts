import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import type {Links} from '../src/guard'
// guard.ts loads the native part, so only its one pure rule is taken from the file.
const source=readFileSync(new URL('../src/guard.ts',import.meta.url),'utf8').match(/export function nextStep\(l:Links\):Step(\{[\s\S]*?\n\})/)![1]
const nextStep=new Function('l',source.slice(1,-1)) as (l:Links)=>string
const off:Links={airplane:false,wifi:true,data:true,linked:false,internet:false,bluetooth:true,canRelay:true,mayRelay:true,carrying:0}
test('one next step when help is not sent yet',()=>{
 const of=(v:Partial<Links>)=>nextStep({...off,...v})
 assert.equal(of({airplane:true}),'airplane')
 assert.equal(of({airplane:true,linked:true}),'near','airplane mode with Wi-Fi on is not the problem')
 assert.equal(of({wifi:false}),'internet');assert.equal(of({data:false}),'internet')
 assert.equal(of({mayRelay:false,bluetooth:false}),'allow','Android refuses to switch Bluetooth on without permission')
 assert.equal(of({bluetooth:false}),'bluetooth')
 assert.equal(of({}),'near');assert.equal(of({wifi:null,data:null}),'near')
 assert.equal(of({canRelay:false,linked:true}),'nowhere');assert.equal(of({canRelay:false}),'internet')
})
