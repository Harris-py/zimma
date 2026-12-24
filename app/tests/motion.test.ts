import test from 'node:test'
import assert from 'node:assert/strict'
import {detect,type Motion,type Sample} from '../src/motion'
const run=(g:number[],gap=0)=>g.reduce<Motion>((m,v,i)=>detect(m,{g:v,ms:i*20+(i>=5?gap:0),spin:1},'drop'),{})
const low=Array(5).fill(.2) as number[]
for(const [name,g] of Object.entries({
 'walking':[1,.8,.7,.9,1.2,1.3,.9],
 'running':[.9,.25,.25,.25,1.2,3.2,1,.4],
 'sitting down hard':[1,.65,.4,.5,.7,3.2,.9],
 'phone put on table':[1,1,.8,.7,3.5,.86],
 'thrown and caught without hard impact':[5,...low,.8,2.4,1],
 'strict lower boundary':Array(8).fill(.4).concat(4),
 'strict impact boundary':[...low,2.5],
 'too short':[...low.slice(1),3],
 'too late':[...low,...Array(26).fill(1),3]
}))test(name,()=>assert.equal(run(g).event,undefined))
test('real drop and hard landing at the threshold time',()=>{
 assert.deepEqual(run([...low,3]).event,{kind:'fall',sensor:{peakG:3,freeFallMs:100,spin:1}})
 assert.equal(run([...low,...Array(25).fill(1),3]).event?.kind,'fall')
})
test('thrown and hard landing matches the same test rule',()=>assert.equal(run([6,...low,5]).event?.kind,'fall'))
test('sensor gap breaks a drop',()=>assert.equal(run([...low,3],200).event,undefined))
test('the same reading delivered twice does not lose a drop',()=>{
 let m:Motion={}
 const g=[...low,.2,3]
 g.forEach((v,i)=>{for(let n=0;n<2;n++)if(!m.event)m=detect(m,{g:v,ms:i*20,spin:1},'drop')})
 assert.equal(m.event?.kind,'fall')
})
function vehicle(start:number,impact:number,stop:number,after:number){
 const points:Sample[]=[{ms:0,g:1,spin:1,speed:start},{ms:20,g:impact,spin:4,speed:start}]
 for(let ms=120;ms<20+after;ms+=100)points.push({ms,g:1,spin:0})
 points.push({ms:20+after,g:1,spin:0,speed:stop})
 return points.reduce<Motion>((m,v)=>detect(m,v,'vehicle'),{}).event
}
test('vehicle requires motion, impact and stop in order',()=>{
 assert.equal(vehicle(26,4.1,4,10000)?.kind,'crash')
 assert.equal(vehicle(25,5,0,1000),undefined)
 assert.equal(vehicle(30,4,0,1000),undefined)
 assert.equal(vehicle(30,5,5,1000),undefined)
 assert.equal(vehicle(30,5,0,10001),undefined)
})
