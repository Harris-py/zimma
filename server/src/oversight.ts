// Totals for a government viewer. No patient, bed, reserve or rule. A group with fewer than five is left out.
import type {Oversight,Totals} from '../../shared/types.ts'
import type {Tx} from './db.ts'

const few=5
const median=(what:string)=>`round(percentile_cont(0.5) within group(order by extract(epoch from ${what})))::int`
async function totals(tx:Tx,days:number):Promise<Totals>{
 const [all]=await tx.query<Record<keyof Totals,number|null>&{known:number}>(`select count(*)::int requests,${median('r.accepted_at-r.created_at')} "medianYesSec",
   count(*) filter(where r.accepted_at is null and r.status<>'open')::int unanswered,count(r.nearest_first)::int known,
   round(100.0*count(*) filter(where r.nearest_first)/nullif(count(r.nearest_first),0))::int "nearestFirstPct",count(*) filter(where i.sim)::int simulated
  from requests r left join incidents i on i.request_id=r.id where r.created_at>now()-make_interval(days=>$1)`,[days])
 // "Other" gathers reasons that were given fewer than five times. Rare ones could describe one patient.
 const byHospital=await tx.query<Totals['byHospital'][number]>(`with t as (select t.*,r.status,r.accepted_by_facility from targets t join requests r on r.id=t.request_id where r.created_at>now()-make_interval(days=>$1) and t.reply::text<>'warned'),
   why as (select facility_id,lower(trim(decline_reason)) reason,count(*)::int n from t where reply='declined' group by 1,2),
   shown as (select facility_id,case when n>=${few} then reason else 'other' end reason,sum(n)::int n from why group by 1,2)
  select f.id,f.name,count(*)::int asked,count(*) filter(where t.reply='accepted')::int yes,count(*) filter(where t.reply='declined')::int "no",
   count(*) filter(where t.reply::text='advised')::int advised,count(*) filter(where t.reply='no_answer')::int "noAnswer",${median("case when t.reply='accepted' then t.replied_at-t.asked_at end")} "medianYesSec",
   coalesce((select jsonb_agg(jsonb_build_object('reason',reason,'count',n) order by n desc) from shown where facility_id=f.id and n>=${few}),'[]') reasons
  from t join facilities f on f.id=t.facility_id group by f.id,f.name having count(*)>=${few} order by f.name`,[days])
 const byService=await tx.query<Totals['byService'][number]>(`select n need,count(*)::int requests,${median('r.accepted_at-r.created_at')} "medianYesSec",
   count(*) filter(where r.accepted_at is null and r.status<>'open')::int unanswered from requests r cross join lateral unnest(r.needs) n
  where r.created_at>now()-make_interval(days=>$1) group by n having count(*)>=${few} order by n`,[days])
 const {known,...sum}=all
 if(all.requests!<few)return {requests:null,medianYesSec:null,unanswered:null,nearestFirstPct:null,simulated:null,byHospital:[],byService:[]}
 return {...sum,nearestFirstPct:known<few?null:sum.nearestFirstPct,byHospital,byService} as Totals
}
export async function oversight(tx:Tx):Promise<Oversight>{
 const [{n}]=await tx.query<{n:number}>('select reserve_percent n from city_settings')
 return {day:await totals(tx,1),week:await totals(tx,7),reserveLimit:n}
}
