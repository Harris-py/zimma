-- Features F1 to F6 and round 3. Load after connect.sql. Tested with round3.test.mjs.
-- Who may see each thing is decided in server/src/view.ts. Partners still see only what feed_data() and the two *_event() functions return.
alter table accounts drop constraint accounts_role_check;
alter table accounts add constraint accounts_role_check check(role in ('control','person','ambulance','hospital','signals','overseer'));

-- F1 to F6: facts about the person. "circle" lines are for control, the assigned crew, the accepting hospital and the person.
alter table timeline add column circle boolean not null default false;
alter table incidents add column seen_control timestamptz, add column seen_unit timestamptz, add column seen_hospital timestamptz,
  add column answers jsonb, add column ring_until timestamptz, add column ring_heard timestamptz, add column ring_refused boolean not null default false,
  add column battery int check(battery between 0 and 100), add column landmark text check(length(landmark)<=120),
  add column dangers text[] not null default '{}' check(dangers<@array['crash','fire','trapped','electric']);
create table prompts (id uuid primary key default gen_random_uuid(), incident_id uuid not null references incidents on delete cascade,
  card text not null check(card in ('safe_to_talk','see_ambulance','someone_with_you','inside_building','meet_at_road')),
  at timestamptz not null default clock_timestamp(), answer text check(answer in ('yes','no')), answered_at timestamptz);
create index on prompts(incident_id);
create unique index prompt_waiting on prompts(incident_id,card) where answer is null;
create table locate_links (digest text primary key, incident_id uuid not null references incidents on delete cascade,
  sent_at timestamptz not null default now(), expires timestamptz not null default now()+interval '30 minutes', shared_at timestamptz);
create index on locate_links(incident_id);

-- Whose medical card is it? Decided per report, once. Helping somebody else never carries the sender's own card.
alter table incident_reports add column for_other boolean not null default false, add column card jsonb;
update incident_reports r set for_other=true from incidents i where i.id=r.incident_id and i.kind='other_person';
create function patient_card(i uuid, who uuid) returns jsonb language sql stable as $$
  select case when r.for_other then r.card else (select data from profiles where owner_id=who) end-'family'
    from incident_reports r join incidents n on n.id=r.incident_id where r.incident_id=i and r.reporter=who and n.linked_to is null $$;

-- What a hospital has, and its private rules.
alter table beds add column down int not null default 0 check(down>=0);
alter table beds drop column usable;
alter table beds add column usable int generated always as (total-down-occupied-held) stored, add constraint beds_fit check(down+occupied+held<=total);
create table city_settings (singleton boolean primary key default true check(singleton),
  reserve_percent int not null default 100 check(reserve_percent between 0 and 100));   -- the most a hospital may keep back
insert into city_settings default values;
create table rules (facility_id uuid references facilities on delete cascade, need text, take text not null default 'yes' check(take in ('yes','call_first','not_now')),
  keep int not null default 0 check(keep>=0), until timestamptz, reason text, by text not null default '', updated_at timestamptz not null default now(),
  primary key(facility_id,need));
create table kit (facility_id uuid references facilities on delete cascade, item text check(item in
  ('ct','mri','xray','ultrasound','cath_lab','lab_24h','blood_bank','burns_unit','neonatal','dialysis','oxygen')),
  state text not null check(state in ('working','down','none')), updated_at timestamptz not null default now(), primary key(facility_id,item));
-- Three numbers go on counting by themselves from the moment they were typed, so each has its own time.
create table flow (facility_id uuid primary key references facilities on delete cascade,
  in_er int not null default 0, in_er_at timestamptz not null default now(), arrived int not null default 0, arrived_at timestamptz not null default now(),
  sent int not null default 0, sent_at timestamptz not null default now(), waiting int not null default 0, waiting_icu int not null default 0,
  longest_wait int, updated_at timestamptz not null default now());
create table on_call (id bigint generated always as identity primary key, facility_id uuid not null references facilities on delete cascade,
  shift text not null check(shift in ('morning','evening','night')), dms text not null, cmo text[] not null default '{}',
  unit_medical text not null default '', unit_surgical text not null default '', since timestamptz not null default clock_timestamp());
create index on on_call(facility_id,id desc);
create table disasters (id uuid primary key default gen_random_uuid(), facility_id uuid not null references facilities on delete cascade,
  confirmed_by text not null, reason text not null, started_at timestamptz not null default now(), ended_at timestamptz, ended_by text);
create unique index one_disaster on disasters(facility_id) where ended_at is null;
create table casualties (id uuid primary key default gen_random_uuid(), disaster_id uuid not null references disasters on delete cascade,
  severity text not null check(severity in ('red','yellow','green','dead')), area text not null, police boolean not null default false,
  handed_over boolean not null default false, at timestamptz not null default clock_timestamp());
create index on casualties(disaster_id);

create function rule_now(take text, until timestamptz, updated_at timestamptz) returns text language sql stable as $$
  select case when take is null then 'yes' when until>now() then take when until is null and updated_at>now()-interval '2 hours' then take
    else 'call_first' end $$;
-- The one public answer per need. Null: hidden from everybody else. A safety-net hospital is never hidden.
create view need_public as
  select f.id facility_id,n.need,case
    when rule_now(r.take,r.until,r.updated_at)='not_now' and not f.safety_net then null
    when d.id is not null or rule_now(r.take,r.until,r.updated_at)<>'yes' then 'call_first'
    when partner_speaks(f) then f.partner_status
    -- Tapping "Can take" also says the bed count still holds.
    when greatest(b.updated_at,r.updated_at)>now()-interval '2 hours' and b.usable>least(greatest(b.reserve,coalesce(r.keep,0)),b.total*c.reserve_percent/100) then 'can_be_asked'
    else 'call_first' end status
  from facilities f cross join city_settings c
  cross join lateral (select service need from facility_services where facility_id=f.id union select 'general') n
  left join rules r on r.facility_id=f.id and r.need=n.need
  left join beds b on b.facility_id=f.id and b.bed=bed_kind(array[n.need])
  left join disasters d on d.facility_id=f.id and d.ended_at is null;
create or replace function public_status(f facilities) returns text language sql stable as $$
  select coalesce((select status from need_public where facility_id=f.id and need='general'),'call_first') $$;
update facilities f set last_public=public_status(f);

create table ready_offers (incident_id uuid references incidents on delete cascade, facility_id uuid references facilities on delete cascade,
  needs text[] not null, at timestamptz not null default now(), primary key(incident_id,facility_id));

-- Hospital answers: yes, no, or advice. Advice is not a no: that hospital may still say yes.
alter type reply add value 'advised';
alter table targets add column advice_needs text[], add column advice_text text;
alter table requests add column nearest_first boolean, add column bring_spot text, add column bring_gate text, add column police_case boolean;
create function advise(r uuid, p_needs text[], p_text text) returns text language plpgsql security definer set search_path=public as $$
declare f uuid:=my_facility(); s req_status; t reply; begin
  select status into s from requests where id=r for update;
  select reply into t from targets where request_id=r and facility_id=f;
  if t is null then raise exception 'not asked'; end if;
  if s not in ('open','escalated') then return 'closed'; end if;
  if t in ('accepted','declined') then return t::text; end if;
  update targets set reply='advised',advice_needs=p_needs,advice_text=p_text,replied_by=auth.uid(),replied_at=now() where request_id=r and facility_id=f;
  if not exists(select 1 from targets where request_id=r and reply='pending') then update requests set status='escalated' where id=r; end if;
  insert into events(request_id,actor,kind) values(r,auth.uid(),'advised');
  return 'advised';
end $$;
-- Nobody has said yes: the crew asks more hospitals about the same patient.
create function ask_more(r uuid, p_needs text[], p_urgency int, p_age text, p_note text, p_treatment text, p_targets uuid[], p_blood text) returns uuid
language plpgsql security definer set search_path=public as $$
declare q requests; n int; begin
  select * into q from requests where id=r for update;
  if q.from_unit is distinct from my_unit() then raise exception 'only the crew at the scene'; end if;
  if q.status not in ('open','escalated') then raise exception 'already asked'; end if;
  if coalesce(cardinality(p_targets),0) not between 1 and 5 then raise exception 'choose 1 to 5 hospitals'; end if;
  insert into targets(request_id,facility_id) select r,x from unnest(p_targets) x
    on conflict(request_id,facility_id) do update set reply='pending',asked_at=now(),replied_at=null,replied_by=null
    where targets.reply in ('no_answer','advised');
  get diagnostics n=row_count;
  if n=0 then raise exception 'already asked'; end if;
  if (select count(*) from targets where request_id=r and reply='pending')>5 then raise exception 'choose 1 to 5 hospitals'; end if;
  update requests set status='open',needs=p_needs,urgency=p_urgency,age_band=p_age,clinical_note=p_note,treatment_given=p_treatment,
    blood_group=coalesce(p_blood,blood_group) where id=r;
  insert into events(request_id,actor,kind) values(r,auth.uid(),'asked more');
  return r;
end $$;
-- As in schema.sql, but hospitals asked later keep their own full three minutes.
create or replace function escalate_stale(wait interval default '3 minutes') returns int language plpgsql security definer set search_path=public as $$
declare n int; begin
  with late as (update targets t set reply='no_answer' from requests q where q.id=t.request_id and q.status in ('open','escalated')
      and t.reply='pending' and t.asked_at<now()-wait returning t.request_id),
  up as (update requests q set status='escalated' where status='open' and id in (select request_id from late)
      and not exists(select 1 from targets where request_id=q.id and reply='pending' and asked_at>=now()-wait) returning id)
  insert into events(request_id,kind) select id,'escalated' from up;
  get diagnostics n=row_count; return n;
end $$;
-- For the oversight totals: was the nearest hospital that could be asked among the first ones asked?
create function note_nearest(r uuid) returns void language plpgsql as $$
declare q requests; at record; best uuid; begin
  select * into q from requests where id=r;
  if q.from_facility is not null then select lat::float8 lat,lng::float8 lng,simulated sim into at from facilities where id=q.from_facility;
  else select lat,lng,sim into at from incidents where request_id=r; end if;
  select f.id into best from need_public p join facilities f on f.id=p.facility_id
    where p.need=q.needs[1] and p.status='can_be_asked' and f.id is distinct from q.from_facility and (f.simulated or not at.sim)
    order by km(f.lat::float8,f.lng::float8,at.lat,at.lng) limit 1;
  update requests set nearest_first=exists(select 1 from targets where request_id=r and facility_id=best) where id=r and best is not null;
end $$;

-- Injury photos. The crew picks which ones go with the request.
alter table media add column body_part text;
create table media_sends (media_id uuid references media on delete cascade, request_id uuid references requests on delete cascade, primary key(media_id,request_id));
create table media_views (media_id uuid not null references media on delete cascade, account_id uuid references accounts on delete set null, at timestamptz not null default clock_timestamp());
create index on media_views(media_id);
create function injury_open(m uuid, f uuid) returns boolean language sql stable as $$
  select exists(select 1 from media_sends s join requests q on q.id=s.request_id join targets t on t.request_id=q.id and t.facility_id=f
    where s.media_id=m and ((t.reply='pending' and q.status in ('open','escalated')) or (q.accepted_by_facility=f and q.status<>'cancelled'
      and (q.arrived_at is null or q.arrived_at>now()-interval '1 day')))) $$;

-- Signals on the way of each moving unit. Written by the server once a second. A simulation: nothing real is switched.
create table signal_runs (incident_id uuid references incidents on delete cascade, junction_id text, pos int not null, eta int not null,
  state text not null check(state in ('normal','asked','clearing','passed')), touched boolean not null default false,
  at timestamptz not null default now(), primary key(incident_id,junction_id));

-- Blood between hospitals. Counts stay with their owner: a promise is only what that hospital typed.
create table blood_requests (id uuid primary key default gen_random_uuid(), code text unique not null default 'B-'||upper(substr(gen_random_uuid()::text,1,6)),
  from_facility uuid not null references facilities, blood_group text not null, component text not null check(component in ('red_cells','plasma','platelets')),
  bags int not null check(bags between 1 and 50), needed_by timestamptz not null, urgency int not null check(urgency between 1 and 3),
  state text not null default 'open' check(state in ('open','promised','sent','received','cancelled')), sim boolean not null default false,
  at timestamptz not null default now());
create table blood_targets (request_id uuid references blood_requests on delete cascade, place text, facility_id uuid references facilities, name text not null,
  reply text not null default 'pending' check(reply in ('pending','yes','no','phone')), step text check(step in ('promised','sent','received')),
  bags int check(bags>0), reason text, at timestamptz, primary key(request_id,place));
create index on blood_targets(facility_id);
create function blood_left(r uuid) returns int language sql stable as $$
  select q.bags-coalesce((select sum(bags) from blood_targets where request_id=r and step is not null),0)::int from blood_requests q where id=r $$;
create function blood_settle(r uuid) returns void language sql as $$
  update blood_requests set state=case when blood_left(r)>0 then 'open'
    when not exists(select 1 from blood_targets where request_id=r and step in ('promised','sent')) then 'received'
    when not exists(select 1 from blood_targets where request_id=r and step='promised') then 'sent' else 'promised' end where id=r $$;
create function blood_reply(r uuid, yes boolean, n int, why text) returns text language plpgsql security definer set search_path=public as $$
declare q blood_requests; t blood_targets; need int; begin
  select * into q from blood_requests where id=r for update;
  select * into t from blood_targets where request_id=r and facility_id=my_facility();
  if t.request_id is null then raise exception 'not asked'; end if;
  if yes and t.step is not null then return 'accepted'; end if;
  if q.state in ('cancelled','received') or t.step in ('sent','received') then return 'closed'; end if;
  if yes then
    need:=blood_left(r);
    if need<=0 then return 'closed'; end if;
    update blood_targets set reply='yes',step='promised',bags=least(need,coalesce(n,need)),reason=null,at=now() where request_id=r and place=t.place;
  else
    if coalesce(trim(why),'')='' then raise exception 'a reason is required'; end if;
    update blood_targets set reply='no',step=null,bags=null,reason=why,at=now() where request_id=r and place=t.place;
  end if;
  perform blood_settle(r);
  return case when yes then 'accepted' else 'declined' end;
end $$;
-- We count red cells only, so only red cells change the stock.
create function blood_send(r uuid) returns void language plpgsql security definer set search_path=public as $$
declare q blood_requests; t blood_targets; begin
  select * into q from blood_requests where id=r for update;
  update blood_targets set step='sent',at=now() where request_id=r and facility_id=my_facility() and step='promised' and q.state<>'cancelled' returning * into t;
  if t.request_id is null then raise exception 'step not allowed'; end if;
  if q.component='red_cells' then
    update blood_stock set bags=bags-t.bags,updated_at=now() where facility_id=t.facility_id and blood_group=q.blood_group and bags>=t.bags;
    if not found then raise exception 'not enough bags in your own stock'; end if;
  end if;
  perform blood_settle(r);
end $$;
create function blood_receive(r uuid, giver uuid) returns void language plpgsql security definer set search_path=public as $$
declare q blood_requests; n int; begin
  select * into q from blood_requests where id=r and from_facility=my_facility() for update;
  if q.id is null then raise exception 'step not allowed'; end if;
  with got as (update blood_targets set step='received',at=now() where request_id=r and step='sent' and (giver is null or facility_id=giver) returning bags)
    select sum(bags) into n from got;
  if n is null then raise exception 'step not allowed'; end if;
  if q.component='red_cells' then
    insert into blood_stock(facility_id,blood_group,bags) values(q.from_facility,q.blood_group,n)
      on conflict(facility_id,blood_group) do update set bags=blood_stock.bags+n,updated_at=now();
  end if;
  perform blood_settle(r);
end $$;
create function blood_cancel(r uuid) returns void language plpgsql security definer set search_path=public as $$ begin
  update blood_requests q set state='cancelled' where id=r and from_facility=my_facility() and state in ('open','promised')
    and not exists(select 1 from blood_targets where request_id=r and step='sent');
  if not found then raise exception 'step not allowed'; end if;
  update blood_targets set step=null where request_id=r and step='promised';
end $$;

-- As in connect.sql, but with the card of the person who is hurt.
create or replace function feed_data(c uuid, i uuid) returns jsonb stable language plpgsql as $$
declare q incidents; u units; k jsonb; exact boolean; mine boolean; d jsonb; begin
  select * into q from incidents where id=i;
  if q.id is null then return null; end if;
  select * into u from units where id=q.unit_id;
  mine:=coalesce(u.connection_id=c,false) and q.status in ('assigned','on_scene');
  exact:=mine or coalesce(q.connection_id=c,false);
  d:=jsonb_build_object('zimma_id',q.id,'code',q.code,'kind',q.kind,'exact',exact,'people',q.people,
    'lat',feed_round(q.lat,exact),'lng',feed_round(q.lng,exact),
    'status',case when q.status='on_scene' and exists(select 1 from requests where id=q.request_id and status='departed')
      then 'to_hospital' else q.status::text end);
  if q.sim then d:=d||'{"sim":true}'; end if;
  d:=d||coalesce((select jsonb_build_object('external_id',external_id) from partner_ids where partner=c::text and incident_id=i limit 1),'{}');
  if u.id is not null and q.status in ('assigned','on_scene') then
    d:=d||jsonb_build_object('unit',unit_data(c,u,exact)||jsonb_build_object('eta_min',
      ceil(1.35*km(feed_round(q.lat,exact),feed_round(q.lng,exact),feed_round(u.lat,exact),feed_round(u.lng,exact))*60/28)));
  end if;
  d:=d||coalesce((select jsonb_build_object('hospital',jsonb_build_object('id',f.id,'name',f.name))
    from requests r join facilities f on f.id=r.going_to where r.id=q.request_id and r.status in ('accepted','departed','arrived')),'{}');
  if mine then
    k:=patient_card(i,q.reporter);
    if k->>'share'='true' then
      -- An empty list is not the same as "none". Say which it is.
      d:=d||jsonb_build_object('patient',jsonb_build_object('blood',k->'blood','allergies',k->'allergies')||case when jsonb_array_length(k->'allergies')>0 then '{}'
        when k->'noneKnown' ? 'allergies' then '{"allergies_state":"none_known"}' else '{"allergies_state":"not_filled"}' end::jsonb);
    end if;
  end if;
  return d;
end $$;

-- Connectors: requests to a tied hospital, signals, and catching up.
create or replace function change_scope(t text) returns text immutable language sql as $$
  select case when t='unit.moved' then 'units' when t='hospital.status' then 'hospitals' when t='test' then null
    when t like 'request.%' then 'referrals' when t like 'signal.%' then 'signals' else 'emergencies' end $$;
-- A new partner first gets what is already open, oldest first. Writers wait, so nothing is missed or doubled.
create function feed_open(c uuid) returns void language plpgsql as $$
declare i uuid; begin
  lock table incidents in share mode;
  for i in select id from incidents where status in ('open','assigned','on_scene') order by coalesce(opened_at,created_at),code loop
    perform emit('emergency.opened',null,i,only_to=>c);
  end loop;
end $$;
-- Short on purpose: the clinical note is read with GET, never kept in the feed.
create function request_event(r uuid, f uuid) returns jsonb stable language sql as $$
  select jsonb_build_object('request_id',q.id,'hospital_id',f,'code',q.ref_code,'needs',q.needs,'urgency',q.urgency,'age',q.age_band,'status',case
    when q.status='cancelled' then 'closed'
    when q.going_to=f then case q.status when 'departed' then 'on_the_way' when 'arrived' then 'arrived' else 'accepted' end
    when t.reply::text='pending' then case when q.status in ('open','escalated') then 'waiting' else 'closed' end
    when t.reply::text='accepted' then 'closed' else t.reply::text end)
  from requests q join targets t on t.request_id=q.id and t.facility_id=f where q.id=r $$;
create function feed_target() returns trigger language plpgsql as $$
declare c uuid; begin
  select connection_id into c from facilities where id=new.facility_id;
  if c is null then return null; end if;
  if tg_op='UPDATE' then if new.reply=old.reply then return null; end if; end if;
  begin perform emit(case when new.reply='pending' then 'request.opened' else 'request.updated' end,cause(),null,null,request_event(new.request_id,new.facility_id),c);
  exception when others then raise warning 'feed: %',sqlstate; end;
  return null;
end $$;
create constraint trigger feed_target after insert or update on targets deferrable initially deferred for each row execute function feed_target();
create function feed_addressed() returns trigger language plpgsql as $$
declare t record; begin
  -- Back to open after a yes was taken back: hospitals still asked must hear that it is open again.
  if new.status=old.status or new.status in ('open','escalated') and old.status<>'accepted' then return null; end if;
  for t in select x.facility_id f,h.connection_id c,x.reply from targets x join facilities h on h.id=x.facility_id
    where x.request_id=new.id and h.connection_id is not null order by h.connection_id loop
    -- The hospital that just said yes already heard it from feed_target.
    if new.status='accepted' and t.reply='accepted' or t.reply in ('declined','no_answer') then continue; end if;
    begin perform emit('request.updated',cause(),null,null,request_event(new.id,t.f),t.c);
    exception when others then raise warning 'feed: %',sqlstate; end;
  end loop;
  return null;
end $$;
create constraint trigger feed_addressed after update on requests deferrable initially deferred for each row execute function feed_addressed();

revoke all on prompts,locate_links,city_settings,rules,kit,flow,on_call,disasters,casualties,need_public,ready_offers,media_sends,media_views,signal_runs,
  blood_requests,blood_targets from public,anon,authenticated;
revoke execute on function rule_now(text,timestamptz,timestamptz),advise(uuid,text[],text),ask_more(uuid,text[],int,text,text,text,uuid[],text),
  note_nearest(uuid),injury_open(uuid,uuid),blood_left(uuid),blood_settle(uuid),blood_reply(uuid,boolean,int,text),blood_send(uuid),blood_receive(uuid,uuid),
  blood_cancel(uuid),feed_open(uuid),request_event(uuid,uuid),feed_target(),feed_addressed(),patient_card(uuid,uuid) from public,anon,authenticated;
