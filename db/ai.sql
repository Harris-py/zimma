-- What the computer heard in a voice note. A suggestion for staff, never a fact: only a person can turn it into one.
create table hearings (media_id uuid primary key references media on delete cascade,
  state text not null default 'waiting' check(state in ('waiting','done','unclear','failed')),
  body text check(length(body)<=4000), signs jsonb not null default '[]', tries int not null default 1, at timestamptz not null default now());
revoke all on hearings from public,anon,authenticated;
