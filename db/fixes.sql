-- Small corrections that are safe to run at every start, on new and older databases.

-- Without a known place the pin is only the city centre. No crew may be sent there: control must find the place first.
-- When control sets the place, maintain_live() asks the nearest crews.
create or replace function open_check(i uuid) returns boolean language plpgsql as $$
declare unknown boolean;
begin
  update incidents set status='open',opened_at=now(),check_until=null,needs_human=needs_human or unknown_location
    where id=i and status='checking' returning unknown_location into unknown;
  if not found then return false; end if;
  if not unknown then perform offer_nearest(i); end if;
  return true;
end $$;
