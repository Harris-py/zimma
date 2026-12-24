import test from 'node:test'
import assert from 'node:assert/strict'
import {start} from './help.ts'

// The road answer (33, 44) is far from any straight distance guess, so a guess cannot pass.
test('once the road is known, everyone sees the same minutes',async t=>{
 let n=0
 const x=await start({router:async(a,b)=>({line:[[a.lng,a.lat],[b.lng,b.lat]],km:9,min:n++?44:33})})
 t.after(()=>x.app.close())
 const {call,login,device,state,create}=x
 const c=await login('control'),crew=await login('amb1'),h=await login('hosp1'),user=await device()
 await x.db.query('update units set on_duty=(id=$1),seen_at=now()',[crew.me.unitId])
 const e=await create(user),path='emergencies/'+e.id,unit=async(token:string)=>(await state(token)).emergencies.find(i=>i.id===e.id)!.unit!.etaMin
 await call(path+'/respond',crew.token,{yes:true})
 const guess=await unit(c.token)
 assert.notEqual(guess,33)
 await call(path+'/route',crew.token)
 for(const token of [c.token,crew.token,user])assert.equal(await unit(token),33)
 const {url}=await call<{url:string}>(path+'/family-link',user,{})
 assert.equal((await call<any>('family/'+url.split('=').pop())).unit.etaMin,33)
 await call(path+'/arrived',crew.token,{})
 const {requestId}=await call(path+'/ask-hospitals',crew.token,{needs:['trauma'],urgency:1,age:'adult',note:'n',treatment:'t',targets:[h.me.hospitalId]}) as any
 const mine=async(token:string)=>(await state(token)).referrals!.find(r=>r.id===requestId)!.etaMin
 assert.ok((await mine(h.token))!>=0,'an asked hospital sees minutes before it answers')
 await call('referrals/'+requestId+'/answer',h.token,{yes:true,confirmedBy:'Dr'})
 await call(path+'/leave',crew.token,{})
 const road=await call<{min:number}>(path+'/route',crew.token)
 assert.equal(road.min,44)
 for(const token of [h.token,crew.token])assert.equal(await mine(token),44)
})
