import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import type {Point} from '../../shared/types.ts'

// A name keeps the plan of a big query between calls. Planning took five times longer than running it.
export type Query = <T = Record<string,unknown>>(sql:string, values?:unknown[], name?:string)=>Promise<T[]>
export interface Tx {query:Query; exec:(sql:string)=>Promise<void>}
export interface DB extends Tx {
  transaction<T>(work:(tx:Tx)=>Promise<T>):Promise<T>
  close():Promise<void>
}
export async function as(tx:Tx,id:string) {
  await tx.query("select set_config('app.uid',$1,true)",[id],'act_as')
}

export const root = fileURLToPath(new URL('../../', import.meta.url))
export const places = JSON.parse(readFileSync(root+'data/lahore.json','utf8')) as {
  hospitals:(Point & {name:string,id:string})[]
  bloodBanks:(Point & {name:string,id:string})[]
}
export const groups=['A+','A-','B+','B-','AB+','AB-','O+','O-'] as const
// Rough blood group shares in Lahore, and 91 percent Rh positive.
export const bloodShare=Object.fromEntries(Object.entries({A:.23,B:.34,AB:.09,O:.33})
  .flatMap(([g,n])=>[[g+'+',n*.91],[g+'-',n*.09]])) as Record<typeof groups[number],number>
export const services=['trauma','neurosurgery','cardiac','icu','ventilator','burns','children','maternity','orthopaedic','general'] as const
export const center:Point={lat:31.5497,lng:74.3436}

// Only values that need no escaping are written into the text. Anything else takes the normal way.
const plain=(v:unknown)=>v==null?'null':typeof v==='boolean'||Number.isSafeInteger(v)?String(v):typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?`'${v}'`:undefined
async function connect(url?:string,dir?:string):Promise<DB>{
  if(url){
    const pool=new pg.Pool({connectionString:url,max:10})
    const adapter=(db:pg.Pool|pg.PoolClient):Tx=>({
      query:async(sql,values,name)=>(await db.query({text:sql,values,name})).rows,
      exec:async(sql)=>{await db.query(sql)}
    })
    const once=async<T>(work:(tx:Tx)=>Promise<T>)=>{
      const c=await pool.connect()
      try{await c.query("begin"); const result=await work(adapter(c));await c.query("commit");return result}
      catch(e){await c.query("rollback").catch(()=>{});throw e}finally{c.release()}
    }
    return {...adapter(pool),close:()=>pool.end(),async transaction(work){
      // Postgres cancels one side of a deadlock. That side can safely run again.
      for(let n=0;;n++)try{return await once(work)}
      catch(e){if(n>2||!['40P01','40001'].includes((e as {code?:string}).code??''))throw e}
    }}
  }
  const p=new PGlite(dir)
  await p.exec('set plan_cache_mode=force_generic_plan')
  const kept=new Map<string,string>()
  const adapter=(db:Pick<PGlite,'exec'|'query'>):Tx=>({
    query: async<T>(sql:string,values:unknown[]=[],name?:string)=>{
      const args=name?values.map(plain):[]
      if(!name||args.includes(undefined))return (await db.query<T>(sql,values)).rows
      // PGlite has no named queries, so the same is done with PREPARE. It lasts as long as the one connection.
      if(!kept.has(name)){await db.exec(`prepare ${name} as ${sql}`);kept.set(name,sql)}
      else if(kept.get(name)!==sql)throw new Error('Two queries are named '+name)
      return (await db.query<T>(`execute ${name}${args.length?`(${args})`:''}`)).rows
    },
    exec:async sql=>{await db.exec(sql)}
  })
  // PGlite queues transactions on its single connection.
  return {...adapter(p),transaction:work=>p.transaction(t=>work(adapter(t))),close:()=>p.close()}
}
export async function database(url?:string,dir?:string){
  const db=await connect(url,dir)
  try{
    await db.transaction(async tx=>{
      await tx.query("select pg_advisory_xact_lock(4100)")
      const [schema]=await tx.query("select to_regclass('public.incidents') base,to_regclass('public.simulation') live")
      if(!schema.base){
        await tx.exec(`do $$ begin
          if not exists(select from pg_roles where rolname='anon') then create role anon; end if;
          if not exists(select from pg_roles where rolname='authenticated') then create role authenticated; end if;
        end $$;
        create schema if not exists auth;
        create table if not exists auth.users(id uuid primary key);
        do $$ begin
          if to_regprocedure('auth.uid()') is null then
            create function auth.uid() returns uuid language sql stable as $f$
              select nullif(current_setting('app.uid',true),'')::uuid $f$;
          end if;
        end $$;
        grant usage on schema auth,public to anon,authenticated;`)
        for(const name of ['schema','incidents','family','network','guard'])
          await tx.exec(readFileSync(root+'db/'+name+'.sql','utf8'))
      }
      const [link]=await tx.query("select to_regclass('public.connections') t")
      if(!schema.live){
        await tx.exec(readFileSync(root+'db/live.sql','utf8'))
        await seed(tx)
      }
      if(!link.t){
        await tx.exec(readFileSync(root+'db/connect.sql','utf8'))
        await seedConnect(tx,!schema.live)
      }
      const [round]=await tx.query("select to_regclass('public.city_settings') t")
      if(!round.t){
        await tx.exec(readFileSync(root+'db/round3.sql','utf8'))
        await seedRound3(tx)
      }
      const [retries]=await tx.query("select to_regclass('public.answer_once') t")
      if(!retries.t)await tx.exec(readFileSync(root+'db/retries.sql','utf8'))
      const [ai]=await tx.query("select to_regclass('public.hearings') t")
      if(!ai.t)await tx.exec(readFileSync(root+'db/ai.sql','utf8'))
      const [relay]=await tx.query("select to_regclass('public.relay_key') t")
      if(!relay.t)await tx.exec(readFileSync(root+'db/relay.sql','utf8'))
      await tx.exec(readFileSync(root+'db/fixes.sql','utf8'))
      await tx.query('update simulation set running=false')
    })
    return db
  }catch(e){await db.close(); throw e}
}

async function addStaff(tx:Tx,account:string|null,role:string,label:string){
  const id=randomUUID()
  await tx.query('insert into auth.users(id) values($1)',[id])
  await tx.query('insert into accounts(id,account,role,label) values($1,$2,$3,$4)',[id,account,role,label])
  return id
}
async function seed(tx:Tx){
 const q=tx.query,staff=(account:string|null,role:string,label:string)=>addStaff(tx,account,role,label)
 const d=await staff('control','control','Control room')
 await q("insert into dispatchers(user_id,lat,lng,range_km) values($1,$2,$3,45)",[d,center.lat,center.lng])
 const indices=[19,16,3,18,7,28,0,2,6,8,9,11,12,13,15,17,21,25,26,27]
 for(const [i,index] of indices.entries()){
   const h=places.hospitals[index], name=h.name+' (demo)', id=randomUUID()
   const user=await staff(i<6?'hosp'+(i+1):null,'hospital',name)
   await q(`insert into facilities(id,name,kind,city,lat,lng,safety_net,simulated,duty_doctor)
     values($1,$2,'public','Lahore',$3,$4,$5,$6,$7)`,[id,name,h.lat,h.lng,[0,1,3,12,18].includes(i),i>=6,'Dr '+['Ali','Khan','Sara','Noor'][i%4]+' (demo)'])
   await q("insert into staff(user_id,facility_id) values($1,$2)",[user,id])
   await q("insert into facility_services select $1,unnest($2::text[])",[id,services.filter((s,j)=>i<2||s==='general'||(i+j)%3!==0)])
   await q(`insert into beds(facility_id,bed,total,occupied,reserve)
     values($1,'er',24,$2,3),($1,'icu',12,$3,2),($1,'ventilator',8,3,1),($1,'ot',6,2,1)`,[id,8+i%5*4,3+i%9])
   await q("insert into blood_stock(facility_id,blood_group,bags) select $1,g,0 from unnest($2::text[]) g",[id,groups])
 }
 for(let i=0;i<18;i++){
   const label='Unit '+(i+1)+' (demo)', id=await staff(i<6?'amb'+(i+1):null,'ambulance',label)
   const p=i<3?{lat:center.lat+i*0.003,lng:center.lng-i*0.004}:places.hospitals[indices[i]]
   await q('insert into units(user_id,service,label,lat,lng,on_duty,sim) values($1,$2,$3,$4,$5,$6,$7)',
    [id,['City Rescue (demo)','Blue Crescent (demo)','Care (demo)'][i%3],label,p.lat,p.lng,i<6,i>=6])
 }
}

// Runs once, when connect.sql is first added to a new or an older demo database.
async function seedConnect(tx:Tx,fresh:boolean){
 const q=tx.query
 for(const [kind,labels] of [['motorbike',[5,9,14]],['transport',[12,17]]] as const)
   await q("update units set kind=$1 where label=any($2::text[])",[kind,labels.map(n=>'Unit '+n+' (demo)')])
 const names=['Ayesha','Bilal','Hina','Imran','Sana','Usman','Zara','Omar']
 const special={children:'children',cardiac:'heart',neurosurgery:'brain'} as Record<string,string>
 const list=await q<{id:string;simulated:boolean;services:string[]}>(`select id,simulated,
   array(select service from facility_services where facility_id=f.id) services from facilities f order by name`)
 for(const [i,f] of list.entries()){
   const teams=['emergency','surgery','anaesthesia',...f.services.flatMap(x=>special[x]??[])]
   for(const [j,team] of teams.entries())await q('insert into roster values($1,$2,$3,$4)',
     [f.id,team,'Dr '+names[(i+j)%names.length]+' (demo)',team==='emergency'||(i+j)%4!==0])
   if(fresh||f.simulated)for(const g of groups)await q('update blood_stock set bags=$3 where facility_id=$1 and blood_group=$2',
     [f.id,g,Math.round((30+i*13%50)*bloodShare[g])])
 }
}

// Runs once, when round3.sql is first added. Everything here is invented.
async function seedRound3(tx:Tx){
  await tx.query('update city_settings set reserve_percent=25')   // a demo figure, changed on the Oversight screen
 const q=tx.query
 await addStaff(tx,'signals','signals','Signal desk (demo)')
 await q('insert into overseers values($1,$2)',[await addStaff(tx,'gov','overseer','Oversight (demo)'),'Lahore'])
 await q("update beds set down=1 where bed='ventilator' and total-occupied-held>1")
 const items=['ct','mri','xray','ultrasound','cath_lab','lab_24h','blood_bank','burns_unit','neonatal','dialysis','oxygen'],names=['Ayesha','Bilal','Hina','Imran','Sana','Usman','Zara','Omar']
 const list=await q<{id:string;services:string[]}>('select id,array(select service from facility_services where facility_id=f.id) services from facilities f order by name')
 for(const [i,f] of list.entries()){
  const lacks=(item:string)=>item==='burns_unit'?!f.services.includes('burns'):item==='cath_lab'?!f.services.includes('cardiac'):item==='neonatal'?!f.services.includes('children'):item==='mri'&&i%3===1
  for(const [j,item] of items.entries())await q('insert into kit(facility_id,item,state) values($1,$2,$3)',[f.id,item,lacks(item)?'none':(i*3+j)%13===0&&item!=='oxygen'?'down':'working'])
  await q("insert into rules(facility_id,need,by) select $1,unnest($2::text[]),'Demo start'",[f.id,f.services])
  await q('insert into flow(facility_id,in_er,waiting,waiting_icu,arrived,sent,longest_wait) values($1,$2,$3,$4,$5,$6,$7)',[f.id,18+i*7%30,4+i*5%14,i%4,40+i*11%60,i%5,15+i*9%70])
  const dr=(n:number)=>'Dr '+names[(i+n)%names.length]+' (demo)'
  await q("insert into on_call(facility_id,shift,dms,cmo,unit_medical,unit_surgical) values($1,'evening',$2,$3,$4,$5)",[f.id,dr(0),[dr(1),dr(2)],'Medical Unit '+(1+i%4),'Surgical Unit '+(1+i%3)])
 }
}

// Every other named hospital in Lahore from OpenStreetMap, so the map is complete. Places are real, all figures are invented.
// Cancer, TB and mother care centres and basic health units do not take emergencies, so no crew may be offered them.
const notEmergency=/cancer|\bTB\b|mother care|basic health unit/i
// Runs at each start of the demo and adds only what is missing.
export async function addAllHospitals(db:DB){
 const file=JSON.parse(readFileSync(root+'data/lahore-more.json','utf8')) as {hospitals:{name:string;lat:number;lng:number}[]}
 return db.transaction(async tx=>{
  const q=tx.query,have=new Set((await q<{name:string}>('select name from facilities')).map(f=>f.name))
  const missing=file.hospitals.map((h,i)=>({...h,i,name:h.name+' (demo)'})).filter(h=>!have.has(h.name)&&!notEmergency.test(h.name))
  const items=['ct','mri','xray','ultrasound','cath_lab','lab_24h','blood_bank','burns_unit','neonatal','dialysis','oxygen']
  for(const {i,name,lat,lng} of missing){
   const id=randomUUID(),user=await addStaff(tx,null,'hospital',name)
   const can=['general',...['trauma','maternity','children','orthopaedic','icu','cardiac'].filter((_,j)=>(i+j)%3===0)]
   const has=(item:string)=>['xray','ultrasound','oxygen'].includes(item)||item==='cath_lab'&&can.includes('cardiac')||item==='neonatal'&&can.includes('children')||item==='lab_24h'&&i%2===0
   await q(`insert into facilities(id,name,kind,city,lat,lng,safety_net,simulated,duty_doctor) values($1,$2,'public','Lahore',$3,$4,false,true,'Dr Ali (demo)')`,[id,name,lat,lng])
   await q('insert into staff(user_id,facility_id) values($1,$2)',[user,id])
   await q('insert into facility_services select $1,unnest($2::text[])',[id,can])
   await q("insert into beds(facility_id,bed,total,occupied,reserve) values($1,'er',10,$2,1),($1,'icu',4,$3,1),($1,'ventilator',2,1,0),($1,'ot',2,1,0)",[id,3+i%6,1+i%3])
   await q('insert into blood_stock(facility_id,blood_group,bags) select $1,g,2 from unnest($2::text[]) g',[id,groups])
   await q("insert into roster select $1,t,'Dr Sana (demo)',true from unnest(array['emergency','surgery','anaesthesia']) t",[id])
   for(const item of items)await q('insert into kit(facility_id,item,state) values($1,$2,$3)',[id,item,has(item)?'working':'none'])
   await q("insert into rules(facility_id,need,by) select $1,unnest($2::text[]),'Demo start'",[id,can])
   await q('insert into flow(facility_id,in_er,waiting,waiting_icu,arrived,sent,longest_wait) values($1,$2,2,0,12,1,15)',[id,3+i%6])
   await q("insert into on_call(facility_id,shift,dms,cmo,unit_medical,unit_surgical) values($1,'evening','Dr Zara (demo)',array['Dr Omar (demo)','Dr Hina (demo)'],'Medical Unit 1','Surgical Unit 1')",[id])
  }
  return missing.length
 })
}
