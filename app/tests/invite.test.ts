import test from 'node:test'
import assert from 'node:assert/strict'
import {invited} from '../src/domain'
test('a scanned link may only point to a nearby computer or https',()=>{
 const link=(s:string)=>invited('zimma://connect?server='+encodeURIComponent(s))
 assert.equal(link('http://192.168.1.10:4200'),'http://192.168.1.10:4200')
 assert.equal(link('https://demo.example.org'),'https://demo.example.org')
 for(const bad of ['http://example.org','http://192.168.1.10.evil.com:4200','http://8.8.8.8:4200','javascript:alert(1)','http://a@192.168.1.2',''])assert.equal(link(bad),undefined,bad)
 assert.equal(invited('zimma://settings'),undefined)
 assert.equal(invited(null),undefined)
})
