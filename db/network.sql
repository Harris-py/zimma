-- The shared network: one accident, one live record, seen by the control room, ambulances and nearby hospitals.
-- Load after schema.sql, incidents.sql and family.sql. Tested with network.test.mjs.
alter table requests alter column from_facility drop not null;        -- a crew at the roadside can ask too
alter table requests add column from_unit uuid references units(id), add constraint one_sender check (num_nonnulls(from_facility,from_unit)=1);

-- Every hospital within range, and every on-duty unit, sees the same hotspots.
-- Hospitals and units not assigned get a rounded location (about 1 km); the assigned unit and control room get the exact one.
create function network_feed(range_km numeric default 15) returns table(incident_id uuid, status incident_status, lat numeric, lng numeric, km_away numeric,
  reported_at timestamptz, reports int, unit text, needs text[], hospital text, confirmed_by text, family_caller text, needs_human boolean)
language sql stable security definer set search_path=public as $$
  with me as (
    select f.lat::float8 lat, f.lng::float8 lng, null::uuid unit from facilities f where f.id=my_facility()
    union all select u.lat,u.lng,u.id from units u where u.user_id=auth.uid() and u.on_duty
    union all select null,null,null from dispatchers d where d.user_id=auth.uid())
  select distinct on (q.id) q.id,q.status, round(q.lat::numeric, case when me.lat is null or q.unit_id=me.unit then 5 else 2 end), round(q.lng::numeric, case when me.lat is null or q.unit_id=me.unit then 5 else 2 end),
    round(km(q.lat,q.lng,me.lat,me.lng)), q.opened_at,q.reports,u.service||' '||u.label,r.needs,h.name,r.confirmed_by,
    case when me.lat is null then (select c.name from family_links l join contacts c on c.id=l.contact_id where l.incident_id=q.id and l.state in ('calling','reached')) end, q.needs_human
  from me cross join incidents q left join units u on u.id=q.unit_id left join requests r on r.id=q.request_id left join facilities h on h.id=r.going_to
  where q.status in ('open','assigned','on_scene') and (me.lat is null or km(q.lat,q.lng,me.lat,me.lng) <= range_km)
  order by q.id $$;

-- The crew has seen the patient: one request goes to several hospitals, joined to the same accident.
create function crew_request(i uuid, p_needs text[], p_urgency int, p_age text, p_note text, p_treatment text, p_targets uuid[], p_blood text default null)
returns uuid language plpgsql security definer set search_path=public as $$ declare r uuid; q incidents; begin
  select * into q from incidents where id=i for update;
  if q.unit_id is distinct from my_unit() or q.status<>'on_scene' then raise exception 'only the crew at the scene'; end if;
  if q.request_id is not null then raise exception 'already asked'; end if;
  if coalesce(cardinality(p_targets),0) not between 1 and 5 then raise exception 'choose 1 to 5 hospitals'; end if;
  insert into requests(from_unit,needs,urgency,age_band,blood_group,clinical_note,reason,treatment_given)
    values (q.unit_id,p_needs,p_urgency,p_age,p_blood,p_note,'from accident scene',p_treatment) returning id into r;
  insert into targets(request_id,facility_id) select r,t from unnest(p_targets) t;
  insert into events(request_id,actor,kind) values (r,auth.uid(),'sent by crew');
  update incidents set request_id=r where id=i; return r;
end $$;

-- Leave for the hospital that said yes, or for a safety-net hospital if nobody has. Never wait for the app.
create function crew_leave(i uuid, dest uuid default null) returns void language plpgsql security definer set search_path=public as $$ declare q requests; begin
  select r.* into q from requests r join incidents n on n.request_id=r.id where n.id=i and n.unit_id=my_unit() and n.status='on_scene' for update of r;
  if q.id is null then raise exception 'not allowed'; end if;
  if q.status='accepted' then update requests set status='departed',departed_at=now() where id=q.id;
  elsif q.status in ('open','escalated') and exists(select 1 from facilities where id=dest and safety_net) then
    insert into targets(request_id,facility_id,reply) values (q.id,dest,'warned') on conflict (request_id,facility_id) do update set reply='warned';
    update requests set status='departed',going_to=dest,departed_at=now() where id=q.id;
  else raise exception 'choose a safety-net hospital'; end if;
  insert into events(request_id,actor,kind) values (q.id,auth.uid(),'left scene');
end $$;

create function crew_see(i uuid) returns table(hospital text, reply reply, reason text) language sql stable security definer set search_path=public as $$
  select f.name,t.reply,t.decline_reason from incidents n join targets t on t.request_id=n.request_id join facilities f on f.id=t.facility_id where n.id=i and n.unit_id=my_unit() $$;

-- When the hospital confirms arrival, the accident closes for everyone.
create function close_on_arrival() returns trigger language plpgsql security definer set search_path=public as $$ begin
  if new.status='arrived' and old.status<>'arrived' then update incidents set status='closed',closed_at=now() where request_id=new.id; end if; return new; end $$;
create trigger arrived_closes after update on requests for each row execute function close_on_arrival();

revoke execute on function network_feed(numeric), crew_request(uuid,text[],int,text,text,text,uuid[],text), crew_leave(uuid,uuid), crew_see(uuid), close_on_arrival() from public, anon, authenticated;
grant execute on function network_feed(numeric), crew_request(uuid,text[],int,text,text,text,uuid[],text), crew_leave(uuid,uuid), crew_see(uuid) to authenticated;
