import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'

test('connectors in the database',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 grant usage on schema auth,public to anon,authenticated;`)
 for(const name of ['schema','incidents','family','network','guard','live','connect'])
  await db.exec(readFileSync(new URL('./'+name+'.sql',import.meta.url),'utf8'))
 const all=async(sql,...args)=>(await db.query(sql,args)).rows
 const q=async(sql,...args)=>(await all(sql,...args))[0]
 const as=uid=>q("select set_config('app.uid',$1,false)",uid)
 const partner=async name=>{
  const {id}=await q("insert into connections(name,key_hash,key_hint,secret,scopes) values($1,$1,'','s','{emergencies,units,hospitals}') returning id",name)
  await q('insert into feed_heads(connection_id) values($1)',id)
  return id
 }
 const unit=async(lat,extra='')=>{
  const id=randomUUID()
  await q('insert into auth.users values($1)',id)
  await q("insert into accounts(id,role,label) values($1,'ambulance','u')",id)
  const u=await q("insert into units(user_id,service,label,lat,lng,on_duty) values($1,'S','U',$2,74.3,true) returning id",id,lat)
  if(extra)await q(`update units set ${extra} where id=$1`,u.id)
  return {id:u.id,user:id}
 }
 const [a,b]=[await partner('a'),await partner('b')]
 const person=randomUUID()
 await q('insert into auth.users values($1)',person)
 await q("insert into accounts(id,role,label) values($1,'person','p')",person)
 await q(`insert into profiles values($1,'{"share":true,"blood":"B+","allergies":["Penicillin"],"conditions":["SECRET"],"phone":"SECRET"}')`,person)
 const theirs=await unit(31.51,`connection_id='${a}',external_id='A1'`)
 const ours=await unit(31.52)
 const idle=[await unit(31.5001,"kind='transport'"),await unit(31.5002,'partner_busy=true')]
 const feed=async c=>(await all('select seq::int,type,data from changes where connection_id=$1 order by seq',c))
 await as(person)
 const {id}=await q("select report('victim_button',31.50123,74.30123) id")

 await t.test('1 transport and busy partner units are never asked',async()=>{
  const asked=(await all('select unit_id from offers')).map(x=>x.unit_id)
  assert.deepEqual(asked.sort(),[theirs.id,ours.id].sort())
  assert.ok(idle.every(u=>!asked.includes(u.id)))
 })
 await t.test('2 units of a connection that is off are never asked',async()=>{
  await q('update connections set is_on=false where id=$1',a)
  await q('delete from offers')
  await q('select offer_nearest($1)',id)
  assert.deepEqual((await all('select unit_id from offers')).map(x=>x.unit_id),[ours.id])
  await q('update connections set is_on=true where id=$1',a)
  await q('select offer_nearest($1)',id)
 })
 await t.test('3 a new emergency reaches every partner, rounded, once',async()=>{
  for(const c of [a,b]){
   const [x,...rest]=await feed(c)
   assert.equal(rest.length,0)
   assert.equal(x.type,'emergency.opened')
   assert.deepEqual([x.data.lat,x.data.lng,x.data.exact],[31.5,74.3,false])
  }
 })
 await t.test('4 the partner that caused a change does not get it back, but gets the exact place',async()=>{
  await as(theirs.user)
  await db.transaction(async tx=>{
   await tx.query("select set_config('app.origin',$1,true)",[a])
   assert.equal((await tx.query("select respond($1,true) r",[id])).rows[0].r,'accepted')
  })
  const mine=(await feed(a)).at(-1),other=(await feed(b)).at(-1)
  assert.equal(mine.type,'emergency.updated')
  assert.equal(mine.data.lat,31.50123)
  assert.deepEqual(mine.data.patient,{blood:'B+',allergies:['Penicillin']})
  assert.equal((await feed(a)).filter(x=>x.type==='unit.accepted').length,0)
  assert.equal(other.type,'unit.accepted')
  assert.ok(!other.data.patient&&!other.data.unit.external_id&&other.data.lat===31.5)
  assert.ok(!JSON.stringify([await feed(a),await feed(b)]).includes('SECRET'))
 })
 await t.test('5 only the latest position is kept, at most every 3 seconds, rounded for others',async()=>{
  await q('select feed_tick()')   // units seen for the first time
  await q("update units set feed_at=null")
  await q("delete from changes where type='unit.moved'")
  for(let n=0;n<5;n++){
   await q('update units set lat=$2 where id=$1',ours.id,31.53123+n/100)
   if(n===4)await q("update units set feed_at=now()-interval '4 seconds' where id=$1",ours.id)
   await q('select feed_tick()')
  }
  const moves=(await feed(b)).filter(x=>x.type==='unit.moved')
  assert.equal(moves.length,1)
  assert.equal(moves[0].data.unit.lat,31.57)
 })
 await t.test('6 numbers only go up, and private tables stay private',async()=>{
  const list=(await feed(b)).map(x=>x.seq)
  assert.deepEqual(list,[...new Set(list)].sort((x,y)=>x-y))
  await db.exec('set role authenticated')
  for(const table of ['connections','changes','inbox','imports','share_links','watch_links','roster','feed_heads'])
   await assert.rejects(q('select * from '+table))
  await db.exec('reset role')
 })
})
