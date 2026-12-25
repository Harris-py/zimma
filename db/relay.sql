-- The server's own key for alerts carried by a stranger's phone. The phone that carries one cannot read it.
create table relay_key (one boolean primary key default true check(one), secret text not null);
revoke all on relay_key from public,anon,authenticated;
