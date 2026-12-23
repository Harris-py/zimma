-- Family stage: one named relative takes on calling 1122. Load after schema.sql and incidents.sql. Tested with family.test.mjs.
create table contacts (id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60), phone text not null);
-- told: SMS made. calling: "I'll call 1122". reached: they REPORT speaking to 1122 (not proof an ambulance is coming).
create type call_state as enum ('told','calling','reached','cant','lapsed');
create table family_links (token uuid primary key default gen_random_uuid(), incident_id uuid not null references incidents(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade, state call_state not null default 'told', travelling boolean not null default false,
  confirmed_at timestamptz, reached_at timestamptz, created_at timestamptz not null default now(), unique (incident_id, contact_id));
create unique index one_caller on family_links(incident_id) where state in ('calling','reached');   -- never two callers in charge
alter table incidents add column family_reminders int not null default 0, add column family_asked_at timestamptz;

create function family_open(i uuid) returns boolean language sql stable security definer set search_path=public as
  $$ select exists(select 1 from incidents where id=i and status in ('open','assigned','on_scene')) $$;

-- Called by the rider's phone after the countdown; it then sends one SMS to each contact.
create function make_links(i uuid) returns table(name text, phone text, token uuid) language plpgsql security definer set search_path=public as $$ begin
  if not exists(select 1 from incidents q where q.id=i and q.reporter=auth.uid()) or not family_open(i) then raise exception 'not allowed'; end if;
  insert into family_links(incident_id,contact_id) select i,c.id from contacts c where c.owner=auth.uid() on conflict do nothing;
  update incidents set family_asked_at=coalesce(family_asked_at,now()) where id=i;
  return query select c.name,c.phone,l.token from family_links l join contacts c on c.id=l.contact_id where l.incident_id=i;
end $$;

-- What a relative sees. Opening it accepts nothing. Works only while the emergency is open, 6 hours at most.
create function family_status(t uuid) returns table(status incident_status, lat double precision, lng double precision, location_at timestamptz,
  my_state call_state, caller text, caller_state call_state, reached_at timestamptz, travelling text[]) language sql stable security definer set search_path=public as $$
  select q.status,q.lat,q.lng,q.created_at,l.state,k.name,k.state,k.reached_at,
    array(select c.name from family_links f join contacts c on c.id=f.contact_id where f.incident_id=q.id and f.travelling order by c.name)
  from family_links l join incidents q on q.id=l.incident_id
  left join lateral (select c.name,f.state,f.reached_at from family_links f join contacts c on c.id=f.contact_id where f.incident_id=q.id and f.state in ('calling','reached')) k on true
  where l.token=t and l.created_at > now()-interval '6 hours' and family_open(q.id) $$;

create function family_say(t uuid, what text) returns text language plpgsql security definer set search_path=public as $$
declare l family_links; begin
  select * into l from family_links where token=t and created_at > now()-interval '6 hours';
  if l.token is null then return 'expired'; end if;
  perform 1 from incidents where id=l.incident_id for update;                -- two taps at once: one wins
  if not family_open(l.incident_id) then return 'expired'; end if;
  select * into l from family_links where token=t;
  if what='calling' then
    if l.state='reached' then return 'reached'; end if;
    if exists(select 1 from family_links where incident_id=l.incident_id and token<>t and state in ('calling','reached')) then return 'taken'; end if;
    update family_links set state='calling',confirmed_at=now() where token=t;
  elsif what='reached' then
    if l.state not in ('calling','reached') then return 'not the caller'; end if;
    update family_links set state='reached',reached_at=coalesce(l.reached_at,now()) where token=t;
  elsif what='cant' then update family_links set state='cant',travelling=false,confirmed_at=null,reached_at=null where token=t;
  elsif what='travelling' then update family_links set travelling=true where token=t;       -- separate from calling
  else raise exception 'unknown answer'; end if;
  return what;
end $$;

-- Rider is fine after the SMS went out: everything closes and the phone sends an "I'm safe" SMS.
create function im_safe(i uuid) returns void language plpgsql security definer set search_path=public as $$ begin
  update incidents set status='false_alarm',closed_at=now() where id=i and reporter=auth.uid() and status in ('open','assigned') and reports=1;
  if not found then raise exception 'not allowed'; end if; end $$;

-- Server job. A caller who goes quiet for 60 s loses the role; with no caller, everyone is reminded, twice at most.
create function family_tick(call_wait interval default '60 seconds', ask_wait interval default '30 seconds') returns table(remind uuid) language plpgsql security definer set search_path=public as $$ begin
  update family_links set state='lapsed' where state='calling' and confirmed_at < now()-call_wait;
  return query update incidents q set family_reminders=family_reminders+1, family_asked_at=now()
    where q.status in ('open','assigned') and q.family_asked_at < now()-ask_wait and q.family_reminders<2
      and not exists(select 1 from family_links f where f.incident_id=q.id and f.state in ('calling','reached')) returning q.id;
end $$;

alter table contacts enable row level security; alter table family_links enable row level security;
create policy c_own on contacts for all to authenticated using (owner=auth.uid()) with check (owner=auth.uid());
revoke all on contacts, family_links from anon, authenticated;
revoke execute on function family_open(uuid), make_links(uuid), family_status(uuid), family_say(uuid,text), im_safe(uuid), family_tick(interval,interval) from public, anon, authenticated;
grant select, insert, update, delete on contacts to authenticated;
grant execute on function make_links(uuid), im_safe(uuid) to authenticated;
grant execute on function family_status(uuid), family_say(uuid,text) to anon, authenticated;
