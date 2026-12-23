-- Stage 1: reach the injured person. Load after schema.sql. Tested with incidents.test.mjs.
create type incident_status as enum ('checking','open','assigned','on_scene','closed','false_alarm');
create type incident_source as enum ('phone_sensor','victim_button','bystander');
create type offer_state as enum ('offered','accepted','declined','missed','withdrawn');

create table units (id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id),
  service text not null, label text not null, lat double precision not null, lng double precision not null,
  on_duty boolean not null default false, seen_at timestamptz not null default now());
create table incidents (id uuid primary key default gen_random_uuid(), reporter uuid not null default auth.uid(),
  source incident_source not null, lat double precision not null, lng double precision not null, accuracy_m int,
  status incident_status not null default 'checking', reports int not null default 1,
  silent boolean not null default false,                 -- violence: no sound or on-screen alarm on the victim's phone
  unit_id uuid references units(id), created_at timestamptz not null default now(), opened_at timestamptz,
  accepted_at timestamptz, on_scene_at timestamptz, closed_at timestamptz, needs_human boolean not null default false,
  request_id uuid references requests(id));              -- link to stage 2, the hospital handover
create index on incidents(status, opened_at);
create table offers (incident_id uuid references incidents(id) on delete cascade, unit_id uuid references units(id), km numeric not null,
  state offer_state not null default 'offered', reason text, offered_at timestamptz not null default now(), answered_at timestamptz,
  primary key (incident_id, unit_id));
create table dispatchers (user_id uuid primary key references auth.users(id));

create function km(a double precision,b double precision,c double precision,d double precision) returns numeric language sql immutable as $$
  select round((12742*asin(least(1,sqrt(power(sin(radians(c-a)/2),2)+cos(radians(a))*cos(radians(c))*power(sin(radians(d-b)/2),2)))))::numeric,2) $$;
create function is_dispatcher() returns boolean language sql stable security definer set search_path=public as
  $$ select exists(select 1 from dispatchers where user_id=auth.uid()) $$;
create function my_unit() returns uuid language sql stable security definer set search_path=public as $$ select id from units where user_id=auth.uid() $$;

-- Offer to the nearest three free units with a fresh location. None left: a human dispatcher must act.
create function offer_nearest(i uuid) returns int language plpgsql security definer set search_path=public as $$
declare n int; begin
  insert into offers(incident_id,unit_id,km) select i,u.id,km(q.lat,q.lng,u.lat,u.lng) from incidents q cross join units u
    where q.id=i and u.on_duty and u.seen_at > now()-interval '2 minutes'
      and not exists(select 1 from offers o where o.incident_id=i and o.unit_id=u.id)
      and not exists(select 1 from incidents b where b.unit_id=u.id and b.status in ('assigned','on_scene'))
    order by 3 limit 3;
  get diagnostics n = row_count;
  if n=0 then update incidents set needs_human=true where id=i; end if;
  return n;
end $$;

-- A sensor report waits for "I'm OK". A button or bystander report opens at once.
-- A second report within 150 m and 10 minutes joins the first instead of sending two ambulances.
create function report(src incident_source, p_lat double precision, p_lng double precision, p_acc int default null, p_silent boolean default false)
returns uuid language plpgsql security definer set search_path=public as $$
declare i uuid; s incident_status; begin
  if auth.uid() is null then raise exception 'sign in'; end if;
  perform pg_advisory_xact_lock(1122);
  select id,status into i,s from incidents where status in ('checking','open','assigned') and created_at > now()-interval '10 minutes'
    and km(lat,lng,p_lat,p_lng) <= 0.15 and reporter<>auth.uid() order by created_at limit 1;
  if i is not null then update incidents set reports=reports+1 where id=i;
    if s='checking' then update incidents set status='open',opened_at=now() where id=i; perform offer_nearest(i); end if; return i; end if;
  insert into incidents(source,lat,lng,accuracy_m,silent,status,opened_at) values (src,p_lat,p_lng,p_acc,p_silent,
    case when src='phone_sensor' then 'checking' else 'open' end::incident_status, case when src<>'phone_sensor' then now() end) returning id into i;
  if src<>'phone_sensor' then perform offer_nearest(i); end if; return i;
end $$;
create function im_ok(i uuid) returns void language plpgsql security definer set search_path=public as $$ begin
  update incidents set status='false_alarm',closed_at=now() where id=i and reporter=auth.uid() and status='checking' and reports=1;
  if not found then raise exception 'too late, call the control room'; end if; end $$;

create function respond(i uuid, yes boolean, why text default null) returns text language plpgsql security definer set search_path=public as $$
declare u uuid := my_unit(); s incident_status; o offer_state; begin
  perform 1 from units where id=u for update;            -- one unit cannot take two incidents at once
  select status into s from incidents where id=i for update;
  select state into o from offers where incident_id=i and unit_id=u;
  if o is null then raise exception 'not offered'; end if;
  if s<>'open' or o not in ('offered','missed') then return 'closed'; end if;
  if yes then
    if exists(select 1 from incidents where unit_id=u and status in ('assigned','on_scene')) then return 'busy'; end if;
    update offers set state='accepted',answered_at=now() where incident_id=i and unit_id=u;
    update offers set state='withdrawn' where incident_id=i and state='offered';
    update incidents set status='assigned',unit_id=u,accepted_at=now(),needs_human=false where id=i; return 'accepted';
  end if;
  if coalesce(trim(why),'')='' then raise exception 'a reason is required'; end if;
  update offers set state='declined',reason=why,answered_at=now() where incident_id=i and unit_id=u;
  if not exists(select 1 from offers where incident_id=i and state='offered') then perform offer_nearest(i); end if; return 'declined';
end $$;

-- Server job, every few seconds: silence from the victim means "send help"; silence from units means "ask the next ones".
create function tick(ok_wait interval default '30 seconds', unit_wait interval default '30 seconds') returns void
language plpgsql security definer set search_path=public as $$ declare r record; begin
  for r in update incidents set status='open',opened_at=now() where status='checking' and created_at < now()-ok_wait returning id loop perform offer_nearest(r.id); end loop;
  for r in update offers o set state='missed' from incidents q where q.id=o.incident_id and q.status='open' and o.state='offered' and o.offered_at < now()-unit_wait returning o.incident_id id loop
    if not exists(select 1 from offers where incident_id=r.id and state='offered') then perform offer_nearest(r.id); end if; end loop;
end $$;

create function scene(i uuid, step text) returns void language plpgsql security definer set search_path=public as $$ begin
  if step='on_scene' then update incidents set status='on_scene',on_scene_at=now() where id=i and unit_id=my_unit() and status='assigned';
  elsif step='closed' then update incidents set status='closed',closed_at=now() where id=i and unit_id=my_unit() and status='on_scene';
  elsif step='nobody_there' then update incidents set status='false_alarm',closed_at=now() where id=i and unit_id=my_unit() and status='on_scene';
  end if; if not found then raise exception 'step not allowed'; end if; end $$;
-- What the injured person or caller sees.
create function help_status(i uuid) returns table(status incident_status, service text, label text, km_away numeric) language sql stable security definer set search_path=public as $$
  select q.status,u.service,u.label,km(q.lat,q.lng,u.lat,u.lng) from incidents q left join units u on u.id=q.unit_id where q.id=i and q.reporter=auth.uid() $$;
-- For human review, never an automatic fine.
create function review_list() returns table(incident_id uuid, unit_id uuid, state offer_state, km numeric, reason text) language sql stable security definer set search_path=public as $$
  select incident_id,unit_id,state,km,reason from offers where state in ('missed','declined') and is_dispatcher() $$;

alter table units enable row level security; alter table incidents enable row level security; alter table offers enable row level security; alter table dispatchers enable row level security;
create policy u_see on units for select to authenticated using (user_id=auth.uid() or is_dispatcher());
create policy i_see on incidents for select to authenticated using (is_dispatcher() or reporter=auth.uid() or unit_id=my_unit()
  or (status='open' and exists(select 1 from offers o where o.incident_id=id and o.unit_id=my_unit() and o.state in ('offered','missed'))));
create policy o_see on offers for select to authenticated using (unit_id=my_unit() or is_dispatcher());
revoke all on units,incidents,offers,dispatchers from anon,authenticated;
revoke execute on function km(double precision,double precision,double precision,double precision), is_dispatcher(), my_unit(), offer_nearest(uuid),
  report(incident_source,double precision,double precision,int,boolean), im_ok(uuid), respond(uuid,boolean,text), tick(interval,interval), scene(uuid,text), help_status(uuid), review_list() from public,anon,authenticated;
grant select on units,incidents,offers to authenticated;
grant update (lat,lng,on_duty,seen_at) on units to authenticated;
create policy u_move on units for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
grant execute on function is_dispatcher(), my_unit(), report(incident_source,double precision,double precision,int,boolean), im_ok(uuid),
  respond(uuid,boolean,text), scene(uuid,text), help_status(uuid), review_list() to authenticated;
