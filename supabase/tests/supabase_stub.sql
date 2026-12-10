-- Minimal stand-in for the pieces of Supabase that schema.sql relies on, so the
-- schema and its security rules can be tested on a plain local Postgres.
-- NEVER run this on the real Supabase project.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create publication supabase_realtime;

-- Newer Supabase projects do NOT auto-grant table access to the API roles, so the
-- schema must grant exactly what it needs. Mirror that: schema usage only.
grant usage on schema public to anon, authenticated;
-- Postgres itself lets PUBLIC execute new functions; the schema revokes where needed.
