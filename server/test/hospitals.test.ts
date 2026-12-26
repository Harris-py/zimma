import test from 'node:test'
import assert from 'node:assert/strict'
import {addAllHospitals,database} from '../src/db.ts'

test('every Lahore hospital is added once and has all it needs',async()=>{
 const db=await database(undefined,'memory://')
 try{
  assert.ok(await addAllHospitals(db)>=100)
  assert.equal(await addAllHospitals(db),0)
  assert.equal((await db.query("select 1 from facilities where name ~* 'cancer|TB Hospital|mother care|basic health'")).length,0,'no crew may be offered a cancer centre')
  assert.equal((await db.query('select 1 from facilities')).length,130,'the number in the README')
  const [n]=await db.query<{all:number;names:number;near:number;bare:number}>(`select count(*)::int "all",count(distinct name)::int names,
   (count(*) filter(where abs(lat-31.4704)<.045 and abs(lng-74.4109)<.053))::int near,
   (count(*) filter(where not exists(select 1 from beds b where b.facility_id=f.id) or not exists(select 1 from kit k where k.facility_id=f.id) or name not like '%(demo)'))::int bare from facilities f`)
  assert.equal(n.all,n.names);assert.ok(n.near>=6);assert.equal(n.bare,0)
 }finally{await db.close()}
})
