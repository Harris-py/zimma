-- Load after guard.sql. Only the server owner may read the private tables.
create table accounts (
  id uuid primary key references auth.users on delete cascade, account text unique,
  device_hash text unique, role text not null check(role in ('control','person','ambulance','hospital')),
  label text not null, human_seen timestamptz, sim boolean not null default false
);
create table sessions (digest text primary key, owner_id uuid references accounts on delete cascade,
  expires timestamptz not null default now()+interval '7 days');
create table profiles (owner_id uuid primary key references accounts on delete cascade, data jsonb not null);
alter table units add column sim boolean not null default false;
alter table facilities add column duty_doctor text not null default '';
alter table incidents
  add column code text unique not null default upper(substr(gen_random_uuid()::text,1,8)),
  add column kind text not null default 'hurt', add column channel text not null default 'app',
  add column note text, add column people int not null default 1, add column sensor jsonb,
  add column location_at timestamptz not null default now(), add column unknown_location boolean default false not null,
  add column check_until timestamptz, add column safe_at timestamptz, add column safe_by text,
  add column demo boolean not null default false, add column sim boolean not null default false,
  add column sim_seconds int not null default 0, add column widened_at timestamptz;
create index on incidents(check_until) where status='checking';
create unique index unit_on_one_call on incidents(unit_id) where status in ('assigned','on_scene');
create table submission_keys (owner_id uuid references accounts, client_id text, incident_id uuid references incidents on delete cascade,
  primary key(owner_id,client_id));
create table partner_ids (partner text, external_id text, incident_id uuid references incidents on delete cascade,
  primary key(partner,external_id));
create table volunteers (incident_id uuid references incidents on delete cascade, who uuid references accounts,
  primary key(incident_id,who));
create table media (
  id uuid primary key default gen_random_uuid(), incident_id uuid not null references incidents on delete cascade,
  owner_id uuid not null references accounts, kind text not null, mime text not null, content bytea not null
  check(octet_length(content) between 1 and 8388608), seconds real, at timestamptz not null default now()
);
create index on media(incident_id);
create table timeline (incident_id uuid references incidents on delete cascade, at timestamptz not null default now(),
  who text not null, body text not null, private boolean not null default false);
create index on timeline(incident_id);
create table sms_log (
  id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), direction text not null,
  number text not null, body text not null, status text not null, incident_id uuid references incidents on delete cascade,
  webhook_id text unique, claimed_at timestamptz
);
create index on sms_log(number,at desc);
create table beds (
  facility_id uuid references facilities, bed text check(bed in ('er','icu','ventilator','ot')),
  total int not null check(total>=0), occupied int not null check(occupied>=0), held int not null default 0 check(held>=0),
  reserve int not null check(reserve between 0 and total), updated_at timestamptz not null default now(),
  usable int generated always as (total-occupied-held) stored,
  check(occupied+held<=total), primary key(facility_id,bed)
);
create table bed_holds (request_id uuid primary key references requests, facility_id uuid not null,
  bed text not null, foreign key(facility_id,bed) references beds);
create table blood_stock (facility_id uuid references facilities, blood_group text, bags int not null check(bags>=0),
  updated_at timestamptz not null default now(), primary key(facility_id,blood_group));
create table simulation (singleton boolean primary key default true check(singleton), running boolean default false,
  per_minute int default 4, speed int default 10, auto boolean default true, credit int default 0);
insert into simulation default values;

create function bed_kind(needs text[]) returns text immutable language sql as $$
  select case when 'icu'=any(needs) then 'icu' when 'ventilator'=any(needs) then 'ventilator'
    when 'ot'=any(needs) then 'ot' else 'er' end
$$;

-- answer() locks the request. The conditional UPDATE also locks the matching
-- inventory row, so concurrent acceptances for different patients cannot overbook.
create function reconcile_hold() returns trigger language plpgsql security definer set search_path=public as $$
declare k text; h bed_holds; begin
  if new.status='accepted' and old.status<>'accepted' then
    k:=bed_kind(new.needs);
    update beds set held=held+1,updated_at=now() where facility_id=new.going_to and bed=k and usable>0;
    if not found then raise exception 'No bed is available for this request.'; end if;
    insert into bed_holds values(new.id,new.going_to,k);
  elsif new.status in ('arrived','cancelled') or old.going_to is distinct from new.going_to then
    delete from bed_holds where request_id=new.id returning * into h;
    if found then
      update beds set held=held-1, occupied=occupied+case when new.status='arrived' and h.facility_id=new.going_to then 1 else 0 end,
        updated_at=now() where facility_id=h.facility_id and bed=h.bed;
    end if;
  end if;
  return new;
end $$;
create trigger maintain_hold after update on requests for each row execute function reconcile_hold();

create function incident_changed() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status in ('closed','false_alarm') then
    update requests set status='cancelled' where id=new.request_id and status not in ('arrived','cancelled');
    update offers set state='withdrawn' where incident_id=new.id and state='offered';
  end if;
  insert into timeline(incident_id,who,body) values(new.id,'Zimma',case new.status
    when 'checking' then 'Checking for a response.' when 'open' then 'Help requested.'
    when 'assigned' then 'Ambulance assigned.' when 'on_scene' then 'Crew arrived.'
    when 'closed' then 'Emergency closed.' else 'False alarm.' end);
  return new;
end $$;
create trigger new_incident after insert on incidents for each row execute function incident_changed();
create trigger change_incident after update of status on incidents for each row
  when (new.status<>old.status) execute function incident_changed();

-- Metric stored on an offer is an estimated road distance.
create function road_distance() returns trigger language plpgsql as $$
begin new.km:=round(new.km*1.35,2); return new; end $$;
create trigger estimate before insert on offers for each row execute function road_distance();

-- Extend guard.report's join predicate. A simulated patient must never take
-- over a real report. Unlocated SMS senders do not all live at the city centre.
create or replace function report(src incident_source, p_lat double precision, p_lng double precision, p_acc int default null, p_silent boolean default false)
returns uuid language plpgsql security definer set search_path=public as $$
declare q incidents; i uuid; bad boolean;
  simulated boolean := coalesce((select sim from accounts where id=auth.uid()),false);
  unknown_point boolean := coalesce(current_setting('app.unknown',true),'')='yes';
begin
  if auth.uid() is null then raise exception 'sign in'; end if;
  perform pg_advisory_xact_lock(1122);
  select * into q from incidents where status in ('checking','open','assigned') and created_at > now()-interval '10 minutes'
    and sim=simulated and not unknown_point and not unknown_location
    and km(lat,lng,p_lat,p_lng) <= 0.15 order by (reporter=auth.uid()) desc, created_at limit 1 for update;
  if q.id is not null then
    insert into incident_reports(incident_id,reporter) values(q.id,auth.uid()) on conflict do nothing;
    if found then update incidents set reports=reports+1 where id=q.id; end if;
    if q.status='checking' and src<>'phone_sensor' then
      update incidents set status='open',opened_at=now(),check_until=null where id=q.id;
      perform offer_nearest(q.id);
    end if;
    return q.id;
  end if;
  bad := (select count(*) from incidents where reporter=auth.uid() and status='false_alarm' and on_scene_at is not null and created_at > now()-interval '90 days') >= 2
      or (select count(*) from incidents where reporter=auth.uid() and opened_at > now()-interval '1 hour') >= 3;
  insert into incidents(source,lat,lng,accuracy_m,silent,suspect,status,opened_at,sim,unknown_location,needs_human)
    values (src,p_lat,p_lng,p_acc,p_silent,bad,case when src='phone_sensor' then 'checking' else 'open' end::incident_status,
      case when src<>'phone_sensor' then now() end,simulated,unknown_point,unknown_point) returning id into i;
  insert into incident_reports(incident_id,reporter) values(i,auth.uid());
  if src<>'phone_sensor' and not unknown_point then perform offer_nearest(i); end if;
  return i;
end $$;

create function open_check(i uuid) returns boolean language plpgsql as $$
begin
  update incidents set status='open',opened_at=now(),check_until=null where id=i and status='checking';
  if not found then return false; end if;
  perform offer_nearest(i);
  return true;
end $$;

-- Batched maintenance. The caller sends contact messages for opened ids.
create function maintain_live() returns jsonb language plpgsql as $$
declare r record; changed boolean:=false; opened uuid[]:='{}'; begin
  update units set on_duty=false where on_duty and seen_at<=now()-interval '2 minutes';
  changed:=found;
  for r in select id from incidents where status='checking' and check_until<=now() for update loop
    if open_check(r.id) then opened:=array_append(opened,r.id); changed:=true; end if;
  end loop;
  for r in select id from incidents where status='open' and not unknown_location
    and (coalesce(widened_at,opened_at)<=now()-interval '20 seconds'
         or (widened_at is null and not exists(select 1 from offers where incident_id=incidents.id)
             and exists(select 1 from units where on_duty))) for update loop
    update offers set state='missed' where incident_id=r.id and state='offered' and offered_at<=now()-interval '20 seconds';
    update incidents set widened_at=now() where id=r.id;
    perform offer_nearest(r.id);
    changed:=true;
  end loop;
  update incidents set needs_human=true where not needs_human and
    ((status='open' and opened_at<=now()-interval '60 seconds') or
     (status in ('assigned','on_scene') and unit_id in (select id from units where not on_duty)));
  changed:=changed or found;
  if escalate_stale()>0 then changed:=true; end if;
  update incidents set needs_human=true where not needs_human and status='on_scene'
    and request_id in (select id from requests where status='escalated');
  changed:=changed or found;
  delete from sessions where expires<=now();
  return jsonb_build_object('changed',changed,'opened',opened);
end $$;

-- The legacy family cancellation must no longer close a live case.
create or replace function im_safe(i uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  update incidents set safe_at=now(),safe_by='person',needs_human=true where id=i and status in ('open','assigned','on_scene')
    and exists(select 1 from incident_reports where incident_id=i and reporter=auth.uid());
  if not found then raise exception 'not allowed'; end if;
end $$;
revoke all on accounts,sessions,profiles,submission_keys,partner_ids,volunteers,media,timeline,sms_log,beds,bed_holds,blood_stock,simulation from public,anon,authenticated;
revoke execute on function maintain_live(),open_check(uuid),reconcile_hold(),incident_changed(),road_distance(),bed_kind(text[]) from public,anon,authenticated;
alter table incident_reports add column notified boolean not null default false;
