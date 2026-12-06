-- Hoursworn leaderboard: paste all of this into the Supabase SQL editor and press Run.
-- Safe to run again: it only creates what's missing and replaces the functions.
--
-- What's stored: a display name and level per player, how many seconds they studied each day,
-- and which groups they belong to.
-- Who can see what:
--   * your own rows, always;
--   * people who share a group with you (their name, level and daily hours);
--   * the global board: a top-100 list of players who left "show me on the global board" switched on,
--     plus everyone's weekly rank as a percentage (no names).
-- Groups are changed only through the functions below, never by writing to the tables directly.

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  level int not null default 1 check (level between 1 and 1000),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists global_visible boolean not null default true;
-- the outfit the hero wears (shown on the podium) and when the current study session started (null when not studying)
alter table public.profiles add column if not exists outfit text not null default 'wanderer' check (outfit ~ '^[a-z0-9]{1,20}$');
alter table public.profiles add column if not exists studying_since timestamptz;

create table if not exists public.study_days (
  user_id uuid not null references public.profiles on delete cascade,
  day date not null,
  seconds int not null check (seconds between 0 and 43200),   -- at most 12 hours a day, same cap as the game
  primary key (user_id, day)
);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  code text not null unique,
  owner uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user on public.group_members (user_id);

alter table public.profiles enable row level security;
alter table public.study_days enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

-- Helpers for the policies. They run with the owner's rights so a policy on group_members
-- can look at group_members without going round in circles.
create or replace function public.is_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = gid and user_id = auth.uid());
$$;
create or replace function public.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members a join group_members b on a.group_id = b.group_id
                 where a.user_id = auth.uid() and b.user_id = other);
$$;

drop policy if exists "members read profiles" on public.profiles;
drop policy if exists "read own or groupmate profiles" on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "read own or groupmate profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_group(id));
create policy "own profile insert" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "members read days" on public.study_days;
drop policy if exists "read own or groupmate days" on public.study_days;
drop policy if exists "own days insert" on public.study_days;
drop policy if exists "own days update" on public.study_days;
create policy "read own or groupmate days" on public.study_days for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_group(user_id));
create policy "own days insert" on public.study_days for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own days update" on public.study_days for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "members read groups" on public.groups;
create policy "members read groups" on public.groups for select to authenticated using (public.is_member(id));
drop policy if exists "members read membership" on public.group_members;
create policy "members read membership" on public.group_members for select to authenticated using (public.is_member(group_id));

-- The game sends its daily totals for the last 30 days. A day's total only ever goes up, so a second device
-- with less time logged can't wipe out the first one's.
drop function if exists public.report_days(jsonb, int, text);
create or replace function public.report_days(days jsonb, lvl int, display_name text, look text default 'wanderer', studying boolean default false)
returns void language plpgsql security invoker set search_path = public as $$
declare o text := case when look ~ '^[a-z0-9]{1,20}$' then look else 'wanderer' end;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into profiles (id, name, level, outfit, studying_since)
    values (auth.uid(), left(trim(display_name), 24), greatest(1, lvl), o, case when studying then now() end)
    on conflict (id) do update set name = excluded.name, level = excluded.level, outfit = excluded.outfit, updated_at = now(),
      studying_since = case when studying then coalesce(profiles.studying_since, now()) end;
  insert into study_days (user_id, day, seconds)
    select auth.uid(), d.key::date, least(43200, greatest(0, round(d.value::numeric)::int))
    from jsonb_each_text(days) d
    where d.key ~ '^\d{4}-\d{2}-\d{2}$' and d.key::date between current_date - 30 and current_date + 1
    on conflict (user_id, day) do update set seconds = greatest(study_days.seconds, excluded.seconds);
end $$;

-- ---------- groups ----------

-- A readable invite code: up to 8 letters from the group name, a dash, and 4 random characters
-- (no 0/O or 1/I/L, so it's easy to read aloud). For example LIBRARY-7KQ2.
create or replace function public.make_group_code(group_name text)
returns text language plpgsql volatile set search_path = public as $$
declare
  prefix text := '';
  word text;
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  candidate text;
begin
  -- whole words while they fit in 8 letters: "Library crew" -> LIBRARY, "CS 3313 study group" -> CS3313
  foreach word in array regexp_split_to_array(upper(regexp_replace(coalesce(group_name, ''), '[^A-Za-z0-9 ]', '', 'g')), '\s+') loop
    exit when length(prefix || word) > 8;
    prefix := prefix || word;
  end loop;
  if prefix = '' then prefix := left(upper(regexp_replace(coalesce(group_name, ''), '[^A-Za-z0-9]', '', 'g')), 8); end if;
  if prefix = '' then prefix := 'GROUP'; end if;
  loop
    candidate := prefix || '-' || (select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
                                   from generate_series(1, 4));
    exit when not exists (select 1 from groups where code = candidate);
  end loop;
  return candidate;
end $$;

create or replace function public.normalize_code(c text)
returns text language sql immutable as $$ select upper(regexp_replace(coalesce(c, ''), '\s', '', 'g')) $$;

-- The caller's groups.
create or replace function public.my_groups()
returns table (id uuid, name text, code text, is_owner boolean, member_count int)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.code, g.owner = auth.uid(),
         (select count(*) from group_members m2 where m2.group_id = g.id)::int
  from groups g join group_members m on m.group_id = g.id and m.user_id = auth.uid()
  order by m.joined_at;
$$;

-- What a code leads to, so the player can check before joining.
create or replace function public.preview_group(invite_code text)
returns table (name text, member_count int, owner_name text, already_member boolean)
language sql stable security definer set search_path = public as $$
  select g.name, (select count(*) from group_members m where m.group_id = g.id)::int, p.name, public.is_member(g.id)
  from groups g join profiles p on p.id = g.owner
  where g.code = public.normalize_code(invite_code) and auth.uid() is not null;
$$;

create or replace function public.create_group(group_name text)
returns table (id uuid, name text, code text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare g groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where profiles.id = auth.uid()) then raise exception 'Your profile isn''t set up yet. Try again in a moment.'; end if;
  if char_length(trim(coalesce(group_name, ''))) = 0 then raise exception 'Give the group a name.'; end if;
  if (select count(*) from groups where owner = auth.uid()) >= 10 then raise exception 'You can run up to 10 groups.'; end if;
  insert into groups (name, code, owner) values (left(trim(group_name), 40), make_group_code(group_name), auth.uid()) returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  return query select g.id, g.name, g.code;
end $$;

create or replace function public.join_group(invite_code text)
returns table (id uuid, name text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare g groups;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles where profiles.id = auth.uid()) then raise exception 'Your profile isn''t set up yet. Try again in a moment.'; end if;
  select * into g from groups where code = normalize_code(invite_code);
  if not found then raise exception 'No group has that code. Check it with whoever invited you.'; end if;
  if not exists (select 1 from group_members where group_id = g.id and user_id = auth.uid()) then
    if (select count(*) from group_members where group_id = g.id) >= 50 then raise exception 'That group is full (50 members).'; end if;
    if (select count(*) from group_members where user_id = auth.uid()) >= 20 then raise exception 'You can be in up to 20 groups.'; end if;
    insert into group_members (group_id, user_id) values (g.id, auth.uid());
  end if;
  return query select g.id, g.name;
end $$;

create or replace function public.leave_group(gid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from groups where id = gid and owner = auth.uid()) then
    raise exception 'You run this group. Delete it instead, or it would be left without an owner.';
  end if;
  delete from group_members where group_id = gid and user_id = auth.uid();
end $$;

create or replace function public.delete_group(gid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from groups where id = gid and owner = auth.uid();
  if not found then raise exception 'Only the group''s owner can delete it.'; end if;
end $$;

create or replace function public.remove_member(gid uuid, member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from groups where id = gid and owner = auth.uid()) then raise exception 'Only the group''s owner can remove people.'; end if;
  if member = auth.uid() then raise exception 'You can''t remove yourself. Delete the group instead.'; end if;
  delete from group_members where group_id = gid and user_id = member;
end $$;

create or replace function public.new_group_code(gid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  update groups set code = make_group_code(name) where id = gid and owner = auth.uid() returning code into c;
  if c is null then raise exception 'Only the group''s owner can change the code.'; end if;
  return c;
end $$;

-- ---------- boards ----------

drop function if exists public.leaderboard(date);

-- Hours for the week starting week_start (the player's local Monday), for `today` (their local date) and all time.
-- With a group: everyone in it (you must be a member). Without: the global board, the top 100
-- players who are shown there, sorted by `by` ('week', 'all' or 'level'), plus you.
-- studying_since is only returned while the player's game has checked in during the last 5 minutes,
-- so a closed laptop doesn't show as "studying now" forever.
drop function if exists public.leaderboard(date, uuid, text);
create or replace function public.leaderboard(week_start date, gid uuid default null, by text default 'week', today date default null)
returns table (user_id uuid, name text, level int, week_seconds bigint, total_seconds bigint, today_seconds bigint,
               outfit text, studying_since timestamptz, last_seen timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if gid is not null and not public.is_member(gid) then raise exception 'You''re not in that group.'; end if;
  return query
    with totals as (
      select p.id, p.name, p.level, p.global_visible, p.outfit, p.updated_at,
             case when p.updated_at > now() - interval '5 minutes' then p.studying_since end as studying,
             coalesce(sum(d.seconds) filter (where d.day >= week_start and d.day < week_start + 7), 0)::bigint as week_s,
             coalesce(sum(d.seconds), 0)::bigint as total_s,
             coalesce(sum(d.seconds) filter (where d.day = today), 0)::bigint as today_s
      from profiles p left join study_days d on d.user_id = p.id
      where (gid is not null and p.id in (select m.user_id from group_members m where m.group_id = gid))
         or (gid is null and (p.global_visible or p.id = auth.uid()))
      group by p.id
    ), ranked as (
      select t.*, row_number() over (order by case by when 'all' then t.total_s when 'level' then t.level::bigint else t.week_s end desc,
                                              t.total_s desc) as rn
      from totals t
    )
    select r.id, r.name, r.level, r.week_s, r.total_s, r.today_s, r.outfit, r.studying, r.updated_at from ranked r
    where gid is not null or r.rn <= 100 or r.id = auth.uid()
    order by r.rn;
end $$;

-- Where the caller stands among everyone who studied this week, hidden players included. No names.
create or replace function public.global_standing(week_start date)
returns table (players int, my_rank int, my_seconds bigint, median_seconds bigint)
language sql stable security definer set search_path = public as $$
  with week as (
    select d.user_id, sum(d.seconds)::bigint as s from study_days d
    where d.day >= week_start and d.day < week_start + 7 group by d.user_id having sum(d.seconds) > 0
  ), mine as (select coalesce((select s from week where user_id = auth.uid()), 0) as s)
  select (select count(*) from week)::int,
         case when (select s from mine) > 0 then (select count(*) from week where s > (select s from mine))::int + 1 end,
         (select s from mine),
         (select percentile_disc(0.5) within group (order by s) from week)
  where auth.uid() is not null;
$$;

-- Who may run what.
do $$
declare f text;
begin
  foreach f in array array[
    'public.report_days(jsonb, int, text, text, boolean)', 'public.leaderboard(date, uuid, text, date)', 'public.global_standing(date)',
    'public.my_groups()', 'public.preview_group(text)', 'public.create_group(text)', 'public.join_group(text)',
    'public.leave_group(uuid)', 'public.delete_group(uuid)', 'public.remove_member(uuid, uuid)', 'public.new_group_code(uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.make_group_code(text)', 'public.is_member(uuid)', 'public.shares_group(uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
  execute 'grant execute on function public.is_member(uuid) to authenticated';
  execute 'grant execute on function public.shares_group(uuid) to authenticated';
end $$;
