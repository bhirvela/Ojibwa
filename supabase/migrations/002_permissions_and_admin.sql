-- 002 — permissions fix + admin functions
--
-- For a project set up from the first version of schema.sql. Newer Supabase
-- projects don't automatically let the website read tables, so this grants
-- exactly what the app needs, and adds the staff and copy-session functions
-- used by the Admin screens. Safe to run more than once.
--
-- Run in Supabase: SQL Editor -> New query -> paste all of this -> Run.

-- session settings added after the first version (no-op if already there)
alter table public.sessions add column if not exists time_zone text not null default 'America/Chicago';
alter table public.sessions add column if not exists show_team_analysis boolean not null default true;

-- ---------------------------------------------------------------- admin API
-- Add (or re-activate / update) a staff member by the email of a login that an
-- admin already created in Supabase (Authentication -> Users -> Add user).
create or replace function public.add_staff(p_email text, p_name text,
                                            p_role public.staff_role default 'scorer')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Only admins can add staff' using errcode = '42501';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Enter a display name';
  end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'No login exists for % yet. Create it first in Supabase: Authentication > Users > Add user.', trim(p_email);
  end if;
  insert into public.staff (user_id, display_name, role, active)
  values (v_user, trim(p_name), p_role, true)
  on conflict (user_id) do update
    set display_name = excluded.display_name, role = excluded.role, active = true;
  return v_user;
end $$;

-- Staff list with login emails, for the admin screen only.
create or replace function public.list_staff()
returns table (user_id uuid, display_name text, role public.staff_role, active boolean, email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can see staff emails' using errcode = '42501';
  end if;
  return query
    select s.user_id, s.display_name, s.role, s.active, u.email::text
      from public.staff s join auth.users u on u.id = s.user_id
     order by s.active desc, s.role, s.display_name;
end $$;

-- Keep at least one active admin so nobody locks the camp out of its own board.
create or replace function public.keep_an_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff where role = 'admin' and active) then
    raise exception 'There must always be at least one active admin';
  end if;
  return null;
end $$;
drop trigger if exists staff_keep_admin on public.staff;
create constraint trigger staff_keep_admin after update or delete on public.staff
  deferrable initially deferred for each row execute function public.keep_an_admin();

-- Start a new session from an old one: copies teams, events and point rules
-- (not results). Runs as the caller, so only admins succeed (RLS).
create or replace function public.copy_session(p_source uuid, p_name text,
                                               p_start date default null, p_end date default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_new uuid;
begin
  if not public.is_admin() then
    raise exception 'Only admins can create sessions' using errcode = '42501';
  end if;
  insert into public.sessions (name, start_date, end_date, time_zone, show_team_analysis)
  select p_name, p_start, p_end, time_zone, show_team_analysis from public.sessions where id = p_source
  returning id into v_new;
  if v_new is null then raise exception 'Session to copy not found'; end if;

  insert into public.teams (session_id, name, short_name, primary_color, secondary_color, sort_order)
  select v_new, name, short_name, primary_color, secondary_color, sort_order
    from public.teams where session_id = p_source;

  insert into public.event_types (session_id, name, is_special, sort_order)
  select v_new, name, is_special, sort_order from public.event_types where session_id = p_source;

  -- event names are unique per session, so match old rules to new events by name
  insert into public.point_rules (session_id, level, event_type_id, points)
  select v_new, r.level, ne.id, r.points
    from public.point_rules r
    left join public.event_types oe on oe.id = r.event_type_id
    left join public.event_types ne on ne.session_id = v_new and ne.name = oe.name
   where r.session_id = p_source;
  return v_new;
end $$;

-- ---------------------------------------------------------------- privileges
-- Grants say which tables the website may touch at all; the RLS policies above
-- then decide which ROWS each person may see or change. Newer Supabase projects
-- don't grant anything automatically, so everything needed is listed here.
grant usage on schema public to anon, authenticated;

-- Parents (anon): read-only, public sessions only (enforced by RLS)
revoke all on all tables in schema public from anon;
grant select on public.sessions, public.teams, public.event_types, public.point_rules,
                public.rounds, public.results, public.awards, public.standings to anon;

-- Signed-in staff: read everything RLS allows; write setup tables (RLS: admins only).
-- Results and awards are never written directly — only via save_result/delete_result.
revoke all on all tables in schema public from authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update, delete on public.sessions, public.teams, public.event_types,
                                public.point_rules, public.rounds, public.staff to authenticated;

-- Functions: helpers used inside policies must be callable by both roles.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_staff(), public.is_admin(),
                          public.session_visible(uuid), public.session_live(uuid),
                          public.default_points(uuid, public.level, uuid) to anon, authenticated;
grant execute on function public.save_result(uuid, int, date, public.level, uuid, public.result_kind,
                                             jsonb, uuid, uuid, boolean, text, uuid),
                          public.delete_result(uuid),
                          public.add_staff(text, text, public.staff_role),
                          public.list_staff(),
                          public.copy_session(uuid, text, date, date) to authenticated;
