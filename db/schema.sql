-- Zimma: one database behind the hospital, public and government versions. Tested with schema.test.mjs (PGlite).
create type facility_kind as enum ('public','private','trust');
create type staff_role as enum ('duty_officer','coordinator');
create type req_status as enum ('open','accepted','departed','arrived','escalated','cancelled');
create type reply as enum ('pending','accepted','declined','no_answer','warned');

create table facilities (id uuid primary key default gen_random_uuid(), name text not null, kind facility_kind not null,
  city text not null, lat numeric, lng numeric, er_phone text,
  safety_net boolean not null default false,   -- agreed fallback that is warned when nobody accepts
  simulated boolean not null default true);
create table facility_services (facility_id uuid references facilities(id) on delete cascade, service text not null,
  primary key (facility_id, service));                       -- what it normally offers, never how many are free
create table staff (user_id uuid primary key references auth.users(id) on delete cascade,
  facility_id uuid not null references facilities(id), role staff_role not null default 'duty_officer', active boolean not null default true);
create table overseers (user_id uuid primary key references auth.users(id) on delete cascade, city text not null);

create table requests (id uuid primary key default gen_random_uuid(),
  ref_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  family_token uuid not null unique default gen_random_uuid(),
  from_facility uuid not null references facilities(id), created_by uuid not null default auth.uid(),
  needs text[] not null check (cardinality(needs) > 0), urgency smallint not null check (urgency between 1 and 3),
  age_band text not null check (age_band in ('child','adult','elderly')), blood_group text,
  clinical_note text not null, reason text not null, treatment_given text not null,   -- the written record the law asks for
  status req_status not null default 'open', accepted_by_facility uuid references facilities(id),
  going_to uuid references facilities(id), confirmed_by text,   -- named consultant or officer who agreed
  created_at timestamptz not null default now(), accepted_at timestamptz, departed_at timestamptz, arrived_at timestamptz);
create index on requests(status, created_at);  create index on requests(from_facility, created_at desc);
create table targets (request_id uuid references requests(id) on delete cascade, facility_id uuid references facilities(id),
  reply reply not null default 'pending', decline_reason text, replied_by uuid, asked_at timestamptz not null default now(),
  replied_at timestamptz, primary key (request_id, facility_id), check (reply <> 'declined' or decline_reason is not null));
create index on targets(facility_id, reply);
create table events (id bigint generated always as identity primary key, request_id uuid not null references requests(id),
  actor uuid, kind text not null, detail text, at timestamptz not null default now());

create function my_facility() returns uuid language sql stable security definer set search_path=public
  as $$ select facility_id from staff where user_id=auth.uid() and active $$;
create function can_see(r uuid) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from requests where id=r and from_facility=my_facility())
      or exists(select 1 from targets where request_id=r and facility_id=my_facility()) $$;

create function send_request(p_needs text[], p_urgency int, p_age text, p_blood text, p_note text, p_reason text, p_treatment text, p_targets uuid[])
returns uuid language plpgsql security definer set search_path=public as $$
declare f uuid := my_facility(); r uuid; begin
  if f is null then raise exception 'not hospital staff'; end if;
  if coalesce(cardinality(p_targets),0) not between 1 and 5 or f = any(p_targets) then raise exception 'choose 1 to 5 other hospitals'; end if;
  insert into requests(from_facility,needs,urgency,age_band,blood_group,clinical_note,reason,treatment_given)
    values (f,p_needs,p_urgency,p_age,p_blood,p_note,p_reason,p_treatment) returning id into r;
  insert into targets(request_id,facility_id) select r, unnest(p_targets);
  insert into events(request_id,actor,kind) values (r,auth.uid(),'sent'); return r;
end $$;

-- First yes wins. The row lock stops two hospitals both being told "the patient is coming to you".
create function answer(r uuid, yes boolean, why text default null, who text default null) returns text language plpgsql security definer set search_path=public as $$
declare f uuid := my_facility(); s req_status; t reply; begin
  select status into s from requests where id=r for update;
  select reply into t from targets where request_id=r and facility_id=f;
  if t is null then raise exception 'not asked'; end if;
  if s not in ('open','escalated') then return 'closed'; end if;
  if t in ('accepted','declined') then return t::text; end if;
  if yes then
    if coalesce(trim(who),'')='' then raise exception 'name who confirmed'; end if;
    update targets set reply='accepted',replied_by=auth.uid(),replied_at=now() where request_id=r and facility_id=f;
    update requests set status='accepted',accepted_by_facility=f,going_to=f,confirmed_by=who,accepted_at=now() where id=r;
  else
    if coalesce(trim(why),'')='' then raise exception 'a reason is required'; end if;
    update targets set reply='declined',decline_reason=why,replied_by=auth.uid(),replied_at=now() where request_id=r and facility_id=f;
    if not exists(select 1 from targets where request_id=r and reply='pending') then update requests set status='escalated' where id=r; end if;
  end if;
  insert into events(request_id,actor,kind,detail) values (r,auth.uid(),case when yes then 'accepted' else 'declined' end,why);
  return case when yes then 'accepted' else 'declined' end;
end $$;

-- Run every minute: silence is recorded and pushed to a human, never ignored.
create function escalate_stale(wait interval default '3 minutes') returns int language plpgsql security definer set search_path=public as $$
declare n int; begin
  with late as (update targets t set reply='no_answer' from requests q where q.id=t.request_id and q.status='open'
      and t.reply='pending' and t.asked_at < now()-wait returning t.request_id),
  up as (update requests set status='escalated' where id in (select request_id from late) returning id)
  insert into events(request_id,kind) select id,'escalated' from up;
  get diagnostics n = row_count; return n;
end $$;

-- The app must never trap a patient. The sender may leave for the safety-net hospital at any time before a yes.
create function leave_now(r uuid, dest uuid) returns void language plpgsql security definer set search_path=public as $$
declare q requests; begin
  select * into q from requests where id=r for update;
  if q.from_facility is distinct from my_facility() or q.status not in ('open','escalated') then raise exception 'not allowed'; end if;
  if dest = q.from_facility or not exists(select 1 from facilities where id=dest and safety_net) then raise exception 'not a safety-net hospital'; end if;
  insert into targets(request_id,facility_id,reply) values (r,dest,'warned') on conflict (request_id,facility_id) do update set reply='warned';
  update requests set status='departed',going_to=dest,departed_at=now() where id=r;
  insert into events(request_id,actor,kind) values (r,auth.uid(),'left_without_acceptance');
end $$;

create function move(r uuid, step text) returns void language plpgsql security definer set search_path=public as $$
declare q requests; f uuid := my_facility(); begin
  select * into q from requests where id=r for update;
  if step='departed' and q.status='accepted' and q.from_facility=f then update requests set status='departed',departed_at=now() where id=r;
  elsif step='arrived' and q.status='departed' and q.going_to=f then update requests set status='arrived',arrived_at=now() where id=r;
  else raise exception 'step not allowed'; end if;
  insert into events(request_id,actor,kind) values (r,auth.uid(),step);
end $$;

-- PUBLIC version: the family opens a private link. No diagnosis, no name, no list of refusals.
create function family_view(token uuid) returns table(status req_status, going_to text, phone text, lat numeric, lng numeric)
language sql stable security definer set search_path=public as $$
  select q.status,f.name,f.er_phone,f.lat,f.lng from requests q left join facilities f on f.id=q.going_to
  where q.family_token=token and q.created_at > now()-interval '48 hours' $$;

-- GOVERNMENT version: totals only; groups smaller than 5 are hidden.
create function city_report(days int default 30) returns table(service text, requests bigint, median_minutes numeric, unanswered bigint)
language sql stable security definer set search_path=public as $$
  select n, count(*), round((percentile_cont(0.5) within group (order by extract(epoch from q.accepted_at-q.created_at)/60))::numeric,1),
         count(*) filter (where q.accepted_at is null)
  from requests q cross join lateral unnest(q.needs) n join facilities f on f.id=q.from_facility
  where f.city=(select city from overseers where user_id=auth.uid()) and q.created_at > now()-make_interval(days=>days)
  group by n having count(*) >= 5 $$;

alter table facilities enable row level security; alter table facility_services enable row level security;
alter table staff enable row level security; alter table overseers enable row level security;
alter table requests enable row level security; alter table targets enable row level security; alter table events enable row level security;
create policy f_all on facilities for select using (true);
create policy fs_all on facility_services for select using (true);
create policy st_self on staff for select to authenticated using (user_id=auth.uid());
create policy r_see on requests for select to authenticated using (can_see(id));
create policy t_see on targets for select to authenticated using (facility_id=my_facility()
  or exists(select 1 from requests q where q.id=request_id and q.from_facility=my_facility()));
create policy e_see on events for select to authenticated using (can_see(request_id));
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select on facilities, facility_services to anon, authenticated;
grant select on staff, requests, targets, events to authenticated;    -- every change goes through the functions
grant execute on function family_view(uuid) to anon, authenticated;
grant execute on function my_facility(), can_see(uuid), answer(uuid,boolean,text,text), leave_now(uuid,uuid), move(uuid,text), city_report(int),
  send_request(text[],int,text,text,text,text,text,uuid[]) to authenticated;
