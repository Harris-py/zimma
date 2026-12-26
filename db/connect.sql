-- Two-way connectors, referral additions and private links. Load after live.sql. Tested with connect.test.mjs.
-- A partner sees only what feed_data() and unit_data() return. Nothing else is ever put in the feed.
create table connections (
  id uuid primary key default gen_random_uuid(), name text not null, key_hash text unique not null, key_hint text not null,
  secret text not null,                                   -- signs our webhooks, so it cannot be hashed. Shown once.
  is_on boolean not null default true, scopes text[] not null, webhook_url text, pull_url text,
  pull_cursor bigint not null default 0, polled_at timestamptz, last_seen timestamptz,
  in_count int not null default 0, out_count int not null default 0, created_at timestamptz not null default now());
-- Separate from connections: writers lock these rows in id order, so two partners acting at once cannot deadlock.
create table feed_heads (connection_id uuid primary key references connections on delete cascade, seq bigint not null default 0);
create table changes (                                    -- the feed and the webhook outbox are the same rows
  connection_id uuid references connections on delete cascade, seq bigint, id uuid unique not null default gen_random_uuid(),
  type text not null, at timestamptz not null default now(), data jsonb not null,
  origin uuid, unit_id uuid, state text not null default 'waiting' check(state in ('waiting','ok','failed')),
  tries int not null default 0, next_at timestamptz not null default now(), error text, primary key(connection_id,seq));
create index on changes(connection_id,seq) where state<>'ok';
create index on changes(connection_id,unit_id) where unit_id is not null;
create table inbox (id uuid primary key default gen_random_uuid(), connection_id uuid not null references connections on delete cascade,
  at timestamptz not null default clock_timestamp(), type text not null, summary text not null, status text not null, error text);
create index on inbox(connection_id,at desc);
create table imports (id uuid primary key default gen_random_uuid(), connection_id uuid not null references connections on delete cascade,
  what text not null, at timestamptz not null default now(), undone_at timestamptz);
create table share_links (digest text primary key, expires timestamptz not null);
create table watch_links (digest text primary key, incident_id uuid not null references incidents on delete cascade);
-- A photo sent again on a bad line is the same photo.
alter table media add column client_id text, add unique(incident_id,owner_id,client_id);
create table roster (facility_id uuid not null references facilities on delete cascade, team text not null, name text not null, on_duty boolean not null);
create index on roster(facility_id);

alter table units add column kind text not null default 'ambulance' check(kind in ('ambulance','motorbike','transport')),
  add column connection_id uuid references connections, add column external_id text, add column partner_busy boolean not null default false,
  add column partner_at timestamptz, add column import_id uuid references imports,
  add column feed_lat double precision, add column feed_lng double precision, add column feed_at timestamptz,
  add unique(connection_id,external_id);
update units set feed_lat=lat,feed_lng=lng;
alter table offers add column partner_at timestamptz;
alter table incidents add column connection_id uuid references connections, add column partner_at timestamptz,
  add column import_id uuid references imports;
alter table facilities add column connection_id uuid references connections, add column partner_status text check(partner_status in ('can_be_asked','call_first')),
  add column partner_status_at timestamptz, add column last_public text;
alter table requests add column gate text check(gate in ('stable','no_treatment_here')), add column condition text, add column tests text,
  add column family_agrees boolean, add column escort text check(escort in ('none','nurse','doctor')),
  add column prep text[] not null default '{}', add column outcome text;

-- The one public answer about a hospital. A tied partner's word counts for 24 hours, then our own figures do.
create function partner_speaks(f facilities) returns boolean language sql stable as $$
  select f.connection_id is not null and f.partner_status is not null and f.partner_status_at>now()-interval '24 hours' $$;
create function public_status(f facilities) returns text language sql stable as $$
  select case when partner_speaks(f) then f.partner_status
    when exists(select 1 from beds b where b.facility_id=f.id and b.bed='er' and b.usable>b.reserve and b.updated_at>now()-interval '24 hours')
    then 'can_be_asked' else 'call_first' end $$;
update facilities f set last_public=public_status(f);

-- As in incidents.sql, and: transport units, units busy with their partner's own work, and units of a
-- connection that is off are never asked.
create or replace function offer_nearest(i uuid) returns int language plpgsql security definer set search_path=public as $$
declare n int; begin
  insert into offers(incident_id,unit_id,km) select i,u.id,km(q.lat,q.lng,u.lat,u.lng) from incidents q cross join units u
    left join connections c on c.id=u.connection_id
    where q.id=i and u.on_duty and u.seen_at > now()-interval '2 minutes' and u.kind<>'transport' and not u.partner_busy
      and coalesce(c.is_on,true)
      -- While the simulation answers for itself, a crew at its own screen is asked only for real people.
      and not (q.sim and exists(select 1 from simulation where auto)
        and exists(select 1 from accounts a where a.id=u.user_id and a.human_seen>now()-interval '60 seconds'))
      and not exists(select 1 from offers o where o.incident_id=i and o.unit_id=u.id)
      and not exists(select 1 from incidents b where b.unit_id=u.id and b.status in ('assigned','on_scene'))
    order by 3 limit 3;
  get diagnostics n = row_count;
  if n=0 then update incidents set needs_human=true where id=i; end if;
  return n;
end $$;

create function feed_round(v double precision, exact boolean) returns double precision immutable language sql as $$
  select case when exact then v else round(v::numeric,2)::float8 end $$;
create function unit_data(c uuid, u units, exact boolean) returns jsonb stable language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('external_id',case when u.connection_id=c then u.external_id end,
    'label',u.label,'service',u.service,'lat',feed_round(u.lat,exact),'lng',feed_round(u.lng,exact))) $$;
-- What partner c may know about an emergency. Exact place: only its creator, or the partner whose unit accepted.
create function feed_data(c uuid, i uuid) returns jsonb stable language plpgsql as $$
declare q incidents; u units; exact boolean; mine boolean; d jsonb; begin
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
  if mine and q.linked_to is null and q.kind<>'other_person' then
    d:=d||coalesce((select jsonb_build_object('patient',jsonb_build_object('blood',data->'blood','allergies',data->'allergies'))
      from profiles where owner_id=q.reporter and data->>'share'='true'),'{}');
  end if;
  return d;
end $$;

create function change_scope(t text) returns text immutable language sql as $$
  select case t when 'unit.moved' then 'units' when 'hospital.status' then 'hospitals' when 'test' then null else 'emergencies' end $$;
-- One row per interested partner, even while it is off. The partner that caused the change is skipped: no loops.
create function emit(t text, cause uuid, i uuid, u units default null, plain jsonb default null, only_to uuid default null) returns void language plpgsql as $$
declare h record; n bigint; d jsonb; begin
  for h in select f.connection_id c from feed_heads f join connections k on k.id=f.connection_id
    where (change_scope(t) is null or change_scope(t)=any(k.scopes)) and k.id is distinct from cause and (only_to is null or k.id=only_to) order by f.connection_id for update of f loop
    d:=case when plain is not null then plain when i is not null then feed_data(h.c,i)
      else jsonb_build_object('unit',unit_data(h.c,u,false)) end;
    if d is null then continue; end if;
    if u.id is not null then   -- latest position only. A row already being sent keeps its place.
      delete from changes where connection_id=h.c and unit_id=u.id and type='unit.moved' and (state='ok' or tries=0);
    end if;
    update feed_heads set seq=seq+1 where connection_id=h.c returning seq into n;
    insert into changes(connection_id,seq,type,data,origin,unit_id) values(h.c,n,t,d,cause,u.id);
  end loop;
end $$;
create function cause() returns uuid stable language sql as $$ select nullif(current_setting('app.origin',true),'')::uuid $$;

-- These run at commit, when the record is complete. Trouble here must never stop an emergency.
create function feed_incident() returns trigger language plpgsql as $$
declare t text; holder uuid; begin
  if not exists(select 1 from connections) then return null; end if;
  if tg_op='INSERT' then
    if new.status='open' then t:='emergency.opened'; end if;
  elsif new.status<>old.status then
    t:=case when new.status='open' then 'emergency.opened' when new.status='assigned' then 'unit.accepted'
      when new.status='on_scene' then 'unit.arrived' when old.status<>'checking' then 'emergency.closed' end;
  elsif new.status in ('open','assigned','on_scene') and new.created_at<>now()
    and (new.lat,new.lng,new.people,new.kind) is distinct from (old.lat,old.lng,old.people,old.kind) then t:='emergency.updated';
  end if;
  if t is not null then
    begin
      perform emit(t,cause(),new.id);
      -- The partner whose unit now holds it gets the exact place, blood group and allergies.
      if t='unit.accepted' then
        select connection_id into holder from units where id=new.unit_id;
        if holder is not null then perform emit('emergency.updated',null,new.id,only_to=>holder); end if;
      end if;
    exception when others then raise warning 'feed: %',sqlstate; end;
  end if;
  return null;
end $$;
create constraint trigger feed_incident after insert or update on incidents deferrable initially deferred
  for each row execute function feed_incident();
create function feed_request() returns trigger language plpgsql as $$
declare i uuid; begin
  -- A hospital that takes back its yes is news too, or the others would still show it.
  if new.status=old.status or not exists(select 1 from connections) or new.status not in ('accepted','departed')
    and not (old.status='accepted' and new.status in ('open','escalated')) then return null; end if;
  select id into i from incidents where request_id=new.id;
  if i is not null then
    begin perform emit(case when new.status='accepted' then 'hospital.accepted' else 'emergency.updated' end,cause(),i);
    exception when others then raise warning 'feed: %',sqlstate; end;
  end if;
  return null;
end $$;
create constraint trigger feed_request after update on requests deferrable initially deferred
  for each row execute function feed_request();

-- Every second: unit positions (at most every 3 s each) and hospitals whose public answer changed.
create function feed_tick() returns void language plpgsql as $$
declare u units; f facilities; i uuid; begin
  for u in update units set feed_lat=lat,feed_lng=lng,feed_at=now() where on_duty
    and (feed_lat,feed_lng) is distinct from (lat,lng) and (feed_at is null or feed_at<=now()-interval '3 seconds') returning * loop
    i:=(select id from incidents where unit_id=u.id and status in ('assigned','on_scene'));
    perform emit('unit.moved',u.connection_id,i,u);
  end loop;
  for f in update facilities x set last_public=public_status(x) where last_public is distinct from public_status(x) returning * loop
    perform emit('hospital.status',case when partner_speaks(f) then f.connection_id end,null,null,
      jsonb_build_object('hospital',jsonb_build_object('id',f.id,'name',f.name),'status',f.last_public));
  end loop;
end $$;
create function feed_prune() returns void language sql as $$
  delete from changes where at<now()-interval '7 days' or (state='ok' and at<now()-interval '1 day');
  delete from inbox where id in (select id from (select id,row_number() over(partition by connection_id order by at desc) n from inbox) x where n>300);
  delete from share_links where expires<now();
$$;

-- A relative can also say "safe". Like the person's own, it is only a flag.
create function family_safe(i uuid) returns boolean language plpgsql as $$ begin
  update incidents set safe_at=coalesce(safe_at,now()),safe_by=coalesce(safe_by,'family'),needs_human=true
    where id=i and status in ('open','assigned','on_scene');
  return found; end $$;

revoke all on connections,feed_heads,changes,inbox,imports,share_links,watch_links,roster from public,anon,authenticated;
revoke execute on function partner_speaks(facilities),public_status(facilities),feed_round(double precision,boolean),unit_data(uuid,units,boolean),
  feed_data(uuid,uuid),change_scope(text),emit(text,uuid,uuid,units,jsonb,uuid),cause(),feed_incident(),feed_request(),feed_tick(),feed_prune(),
  family_safe(uuid) from public,anon,authenticated;
