import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'

test('round 3 in the database',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 grant usage on schema auth,public to anon,authenticated;`)
 for(const name of ['schema','incidents','family','network','guard','live','connect','round3'])
  await db.exec(readFileSync(new URL('./'+name+'.sql',import.meta.url),'utf8'))
 const all=async(sql,...args)=>(await db.query(sql,args)).rows
 const q=async(sql,...args)=>(await all(sql,...args))[0]
 const as=uid=>q("select set_config('app.uid',$1,false)",uid)
 const hospital=async(safety=false)=>{
  const id=randomUUID()
  await q('insert into auth.users values($1)',id)
  await q("insert into accounts(id,role,label) values($1,'hospital','h')",id)
  await q("insert into facilities(id,name,kind,city,lat,lng,safety_net) values($1,'H','public','Lahore',31.5,74.3,$2)",id,safety)
  await q('insert into staff(user_id,facility_id) values($1,$1)',id)
  await q("insert into facility_services values($1,'general'),($1,'burns')",id)
  await q("insert into beds(facility_id,bed,total,occupied,reserve) values($1,'er',10,2,2)",id)
  await q("insert into blood_stock(facility_id,blood_group,bags) values($1,'B+',5)",id)
  return id
 }
 const [a,b,c]=[await hospital(),await hospital(true),await hospital()]
 const word=async(f,need='burns')=>(await q('select status from need_public where facility_id=$1 and need=$2',f,need)).status
 const rule=(f,take,keep=0,until=null)=>q("insert into rules(facility_id,need,take,keep,until) values($1,'burns',$2,$3,$4) on conflict(facility_id,need) do update set take=$2,keep=$3,until=$4,updated_at=now()",f,take,keep,until)

 await t.test('1 the public word: hidden, safety net, kept places, broken beds, city limit, old numbers',async()=>{
  assert.equal(await word(a),'can_be_asked')
  await rule(a,'not_now');assert.equal(await word(a),null)
  await rule(b,'not_now');assert.equal(await word(b),'call_first')
  await rule(a,'yes',8);assert.equal(await word(a),'call_first')
  await q('update city_settings set reserve_percent=50');assert.equal(await word(a),'can_be_asked')
  await q("update beds set down=3 where facility_id=$1",a);assert.equal(await word(a),'call_first')
  await q('update beds set down=0');await rule(a,'yes')
  // An old bed count holds while the hospital has just said "Can take", and not after that is old too.
  await q("update beds set updated_at=now()-interval '121 minutes' where facility_id=$1",a);assert.equal(await word(a),'can_be_asked')
  await q("update rules set updated_at=now()-interval '121 minutes' where facility_id=$1",a);assert.equal(await word(a),'call_first')
  await rule(a,'yes')
  await q('update beds set updated_at=now()');await q('update city_settings set reserve_percent=100')
  await assert.rejects(q('update beds set down=9 where facility_id=$1',a))
  await q("insert into disasters(facility_id,confirmed_by,reason) values($1,'x','y')",a);assert.equal(await word(a),'call_first')
  await assert.rejects(q("insert into disasters(facility_id,confirmed_by,reason) values($1,'x','y')",a))
  await q('update disasters set ended_at=now()');assert.equal(await word(a),'can_be_asked')
 })
 await t.test('2 advice is not a no: they may still say yes, and the last answer escalates',async()=>{
  await as(a)
  const {id}=await q("select send_request('{burns}',1,'adult',null,'','','',array[$1::uuid,$2::uuid]) id",b,c)
  await as(b)
  assert.equal((await q("select advise($1,'{burns}','t') r",id)).r,'advised')
  await as(c);await q("select answer($1,false,'full')",id)
  assert.equal((await q('select status from requests where id=$1',id)).status,'escalated')
  await as(a);await assert.rejects(q("select advise($1,'{burns}','t')",id),/not asked/)
  await as(b);assert.equal((await q("select answer($1,true,null,'Dr') r",id)).r,'accepted')
  await as(c);assert.equal((await q("select advise($1,'{burns}','t') r",id)).r,'closed')
 })
 await t.test('3 blood: promises never pass the need, stock never goes below zero',async()=>{
  const {id}=await q("insert into blood_requests(from_facility,blood_group,component,bags,needed_by,urgency) values($1,'B+','red_cells',7,now(),1) returning id",a)
  for(const f of [b,c])await q("insert into blood_targets(request_id,place,facility_id,name) values($1,$2::text,$2::uuid,'H')",id,f)
  await as(b);assert.equal((await q('select blood_reply($1,true,6,null) r',id)).r,'accepted')
  await as(c);assert.equal((await q('select blood_reply($1,true,6,null) r',id)).r,'accepted')
  assert.deepEqual((await all('select bags from blood_targets where request_id=$1 order by bags',id)).map(x=>x.bags),[1,6])
  await as(b);await assert.rejects(q('select blood_send($1)',id),/not enough/)
  assert.equal((await q('select blood_reply($1,false,null,$2) r',id,'mistake')).r,'declined')
  assert.equal((await q('select state from blood_requests where id=$1',id)).state,'open')
  await q('select blood_reply($1,true,5,null)',id)
  await q('select blood_send($1)',id);await as(c);await q('select blood_send($1)',id)
  await as(a);await q('select blood_receive($1,null)',id)
  assert.deepEqual((await q('select state,blood_left(id) l from blood_requests where id=$1',id)),{state:'open',l:1})
  assert.equal((await q("select sum(bags)::int n from blood_stock")).n,15)
  await as(b);await assert.rejects(q('select blood_cancel($1)',id))
  await as(a);await q('select blood_cancel($1)',id)
 })
 await t.test('4 hospitals asked later get their own three minutes',async()=>{
  await as(a)
  const {id}=await q("select send_request('{burns}',1,'adult',null,'','','',array[$1::uuid,$2::uuid]) id",b,c)
  await q("update targets set asked_at=now()-interval '4 minutes' where request_id=$1 and facility_id=$2",id,b)
  await q('select escalate_stale()')
  assert.deepEqual((await all('select reply from targets where request_id=$1 order by asked_at',id)).map(x=>x.reply),['no_answer','pending'])
  assert.equal((await q('select status from requests where id=$1',id)).status,'open')
  await q("update targets set asked_at=now()-interval '4 minutes' where request_id=$1",id)
  await q('select escalate_stale()')
  assert.equal((await q('select status from requests where id=$1',id)).status,'escalated')
 })
 await t.test('5 private tables stay private',async()=>{
  await db.exec('set role authenticated')
  for(const table of ['prompts','locate_links','rules','kit','flow','on_call','disasters','casualties','need_public','ready_offers','media_sends','media_views','signal_runs','blood_requests','blood_targets','city_settings'])
   await assert.rejects(q('select * from '+table),/permission denied/)
  await db.exec('reset role')
 })
 await t.test('6 upgrade preserves existing clues and deduplicates answers per incident',async()=>{
  await as(a)
  const {id}=await q("select report('victim_button',31.51,74.32) id")
  await q("update incidents set landmark='Gate',battery=7 where id=$1",id)
  await db.exec(readFileSync(new URL('./retries.sql',import.meta.url),'utf8'))
  assert.deepEqual(await q('select landmark,battery,battery_at=location_at dated from incidents where id=$1',id),{landmark:'Gate',battery:7,dated:true})
  const record=()=>q("insert into timeline(incident_id,who,body,answer_key) values($1,'Person','Awake','same')",id)
  await record()
  await assert.rejects(record(),/answer_once/)
 })
})
