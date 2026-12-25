import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cover,ground,helperNote,search,shift,world,type Names} from '../src/pinning'
import {distance} from '../src/domain'
const names=JSON.parse(readFileSync(new URL('../src/places-names.json',import.meta.url),'utf8')) as Names
const mall={lat:31.5497,lng:74.3436}
test('map arithmetic goes there and back, and the pictures cover the whole window',()=>{
 for(const z of [11,16,18]){const w=world(mall,z);assert.ok(distance(ground(w.x,w.y,z),mall)<1e-4)}
 const there=shift(mall,120,-80,16);assert.ok(there.lng<mall.lng&&there.lat<mall.lat,'dragging right shows the west')
 assert.ok(distance(shift(there,-120,80,16),mall)<1e-4)
 const p=cover(mall,16,360,500)
 assert.ok(Math.min(...p.map(x=>x.left))<=0&&Math.max(...p.map(x=>x.left))+256>=360&&Math.min(...p.map(x=>x.top))<=0&&Math.max(...p.map(x=>x.top))+256>=500)
 assert.deepEqual(cover(mall,16,0,0).length<=1,true)
})
test('a place is found without internet, in English and Urdu, nearest first',()=>{
 assert.equal(search(names,'mozang',mall)[0].n,'Mozang');assert.equal(search(names,'مزنگ',mall)[0].n,'Mozang')
 const road=search(names,'mall road',mall);assert.ok(road.length&&road[0].km<5)
 assert.deepEqual(search(names,'m',mall),[]);assert.deepEqual(search(names,'zzzzqq',mall),[]);assert.ok(search(names,'road',mall).length<=8)
})
test('the note carries only what the helper ticked or wrote',()=>{
 assert.equal(helperNote([],[],'  '),'')
 assert.equal(helperNote(['road','bleeding'],['deaf'],' near the blue gate '),'Road accident, Bleeding. near the blue gate. Sender cannot hear: do not phone, ask on the screen.')
})
