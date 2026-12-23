-- Answers to three hard questions: two phones in one crash, fake reports, and "is anybody watching?"
-- Load last, after network.sql. Tested with guard.test.mjs.
create table incident_reports (incident_id uuid references incidents(id) on delete cascade, reporter uuid references auth.users(id),
  said_ok boolean not null default false, at timestamptz not null default now(), primary key (incident_id, reporter));
alter table incident_reports enable row level security; revoke all on incident_reports from anon, authenticated;
alter table incidents add column suspect boolean not null default false;   -- a warning for the control room. It never blocks help.

-- A phone that retries on bad signal joins its own report. A second phone nearby joins the same accident.
-- Two phones on one bike: the countdown keeps running, and it only cancels if BOTH people say they are OK.
create or replace function report(src incident_source, p_lat double precision, p_lng double precision, p_acc int default null, p_silent boolean default false)
returns uuid language plpgsql security definer set search_path=public as $$
declare q incidents; i uuid; mine boolean; bad boolean; begin
  if auth.uid() is null then raise exception 'sign in'; end if;
  perform pg_advisory_xact_lock(1122);
  select * into q from incidents where status in ('checking','open','assigned') and created_at > now()-interval '10 minutes'
    and km(lat,lng,p_lat,p_lng) <= 0.15 order by (reporter=auth.uid()) desc, created_at limit 1;
  if q.id is not null then
    mine := exists(select 1 from incident_reports where incident_id=q.id and reporter=auth.uid());
    if not mine then insert into incident_reports(incident_id,reporter) values (q.id,auth.uid()); update incidents set reports=reports+1 where id=q.id; end if;
    if q.status='checking' and src<>'phone_sensor' then update incidents set status='open',opened_at=now() where id=q.id; perform offer_nearest(q.id); end if;
    return q.id;
  end if;
  bad := (select count(*) from incidents where reporter=auth.uid() and status='false_alarm' and on_scene_at is not null and created_at > now()-interval '90 days') >= 2
      or (select count(*) from incidents where reporter=auth.uid() and opened_at > now()-interval '1 hour') >= 3;
  insert into incidents(source,lat,lng,accuracy_m,silent,suspect,status,opened_at) values (src,p_lat,p_lng,p_acc,p_silent,bad,
    case when src='phone_sensor' then 'checking' else 'open' end::incident_status, case when src<>'phone_sensor' then now() end) returning id into i;
  insert into incident_reports(incident_id,reporter) values (i,auth.uid());
  if src<>'phone_sensor' then perform offer_nearest(i); end if; return i;
end $$;

create or replace function im_ok(i uuid) returns void language plpgsql security definer set search_path=public as $$ begin
  perform 1 from incidents where id=i and status='checking' for update;
  if not found then raise exception 'too late, call the control room'; end if;
  update incident_reports set said_ok=true where incident_id=i and reporter=auth.uid();
  if not found then raise exception 'not allowed'; end if;
  if not exists(select 1 from incident_reports where incident_id=i and not said_ok) then update incidents set status='false_alarm',closed_at=now() where id=i; end if; end $$;

create or replace function help_status(i uuid) returns table(status incident_status, service text, label text, km_away numeric) language sql stable security definer set search_path=public as $$
  select q.status,u.service,u.label,km(q.lat,q.lng,u.lat,u.lng) from incidents q left join units u on u.id=q.unit_id
  where q.id=i and exists(select 1 from incident_reports p where p.incident_id=i and p.reporter=auth.uid()) $$;

-- Each person's own relatives are told, not only the first person's.
create or replace function make_links(i uuid) returns table(name text, phone text, token uuid) language plpgsql security definer set search_path=public as $$ begin
  if not exists(select 1 from incident_reports p where p.incident_id=i and p.reporter=auth.uid()) or not family_open(i) then raise exception 'not allowed'; end if;
  insert into family_links(incident_id,contact_id) select i,c.id from contacts c where c.owner=auth.uid() on conflict do nothing;
  update incidents set family_asked_at=coalesce(family_asked_at,now()) where id=i;
  return query select c.name,c.phone,l.token from family_links l join contacts c on c.id=l.contact_id where l.incident_id=i and c.owner=auth.uid();
end $$;

-- The app says "network on" only while a named person is on shift for that area. Otherwise it says "family only".
alter table dispatchers add column lat double precision, add column lng double precision, add column range_km numeric, add column seen_at timestamptz;
create function on_shift() returns void language plpgsql security definer set search_path=public as $$ begin
  update dispatchers set seen_at=now() where user_id=auth.uid(); if not found then raise exception 'control room only'; end if; end $$;
create function network_on(p_lat double precision, p_lng double precision) returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from dispatchers where seen_at > now()-interval '2 minutes' and km(lat,lng,p_lat,p_lng) <= range_km) $$;
revoke execute on function on_shift(), network_on(double precision,double precision) from public, anon, authenticated;
grant execute on function on_shift(), network_on(double precision,double precision) to authenticated;

-- Two injured people: each patient gets their own ambulance and hospital answer, linked to the same crash.
-- The crew at the scene or the control room adds one. It also separates two crashes that were joined by mistake.
alter table incidents add column linked_to uuid references incidents(id), add column added_by uuid references auth.users(id);
create function add_patient(i uuid) returns uuid language plpgsql security definer set search_path=public as $$ declare q incidents; n uuid; begin
  select * into q from incidents where id=i for update;
  if q.id is null or not coalesce(is_dispatcher() and q.status in ('open','assigned','on_scene') or q.unit_id=my_unit() and q.status='on_scene', false) then raise exception 'not allowed'; end if;
  if (select count(*) from incidents where linked_to=coalesce(q.linked_to,q.id)) >= 9 then raise exception 'call the control room'; end if;
  insert into incidents(reporter,source,lat,lng,accuracy_m,status,opened_at,linked_to,added_by)
    values (q.reporter,q.source,q.lat,q.lng,q.accuracy_m,'open',now(),coalesce(q.linked_to,q.id),auth.uid()) returning id into n;
  perform offer_nearest(n); return n;
end $$;
revoke execute on function add_patient(uuid) from public, anon, authenticated;
grant execute on function add_patient(uuid) to authenticated;
