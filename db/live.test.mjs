import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'

test('atomic holds, protected stock, deadlines and cancellation',async t=>{
 const db=new PGlite()
 t.after(()=>db.close())
 await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
 grant usage on schema auth,public to anon,authenticated;`)
 for(const name of ['schema','incidents','family','network','guard','live']){
  await db.exec(readFileSync(new URL('./'+name+'.sql',import.meta.url),'utf8'))
 }
 const q=async(sql,...args)=>(await db.query(sql,args)).rows[0]
 const as=uid=>q("select set_config('app.uid',$1,false)",uid)
 const [a,b]=[randomUUID(),randomUUID()]
 for(const id of [a,b]){
  await q('insert into auth.users values($1)',id)
  await q("insert into facilities(id,name,kind,city) values($1,'Demo','public','Lahore')",id)
  await q('insert into staff(user_id,facility_id) values($1,$1)',id)
 }
 await q("insert into beds(facility_id,bed,total,occupied,reserve) values($1,'icu',2,1,1)",b)
 const bed=()=>q("select held,occupied,usable,usable>reserve ask from beds")
 assert.deepEqual(await bed(),{held:0,occupied:1,usable:1,ask:false})
 const send=async()=>{await as(a);return (await q("select send_request('{icu}',1,'adult',null,'','','',array[$1::uuid]) id",b)).id}
 const [r,s]=[await send(),await send()]
 await as(b)
 const yes=id=>q("select answer($1,true,null,'Duty officer') result",id)
 assert.equal((await yes(r)).result,'accepted')
 assert.equal((await yes(r)).result,'closed')
 await assert.rejects(yes(s),/No bed/)
 assert.deepEqual(await bed(),{held:1,occupied:1,usable:0,ask:false})
 assert.equal((await q('select status from requests where id=$1',s)).status,'open')
 await assert.rejects(q('update beds set occupied=2'))
 await q("update requests set status='cancelled' where id=$1",r)
 assert.equal((await bed()).held,0)
 await yes(s)
 await as(a);await q("select move($1,'departed')",s)
 await as(b);await q("select move($1,'arrived')",s)
 await assert.rejects(q("select move($1,'arrived')",s))
 assert.deepEqual(await bed(),{held:0,occupied:2,usable:0,ask:false})
 assert.deepEqual(await q("select bed_kind('{ot}') a,bed_kind('{ventilator}') b,bed_kind('{general}') c"),{a:'ot',b:'ventilator',c:'er'})
 const {id}=await q("select report('phone_sensor',31.5,74.3) id")
 await q("update incidents set check_until=now()-interval '1 second' where id=$1",id)
 assert.deepEqual((await q('select maintain_live() r')).r.opened,[id])
 await q("select im_safe($1)",id)
 assert.deepEqual(await q('select status,safe_by,needs_human from incidents where id=$1',id),{status:'open',safe_by:'person',needs_human:true})
 await q("update targets set asked_at=now()-interval '4 minutes' where request_id=$1",await send())
 await q('select maintain_live()')
 assert.ok(await q("select 1 from targets where reply='no_answer'"))
 await db.exec('set role authenticated')
 for(const table of ['bed_holds','beds','blood_stock','profiles','sessions','sms_log','media'])
    await assert.rejects(q('select * from '+table))
})
