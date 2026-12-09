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
-- looks others see on your profile card: the dye on your hero and your profile wallpaper (bought in the shop)
alter table public.profiles add column if not exists dye text not null default 'none' check (dye ~ '^[a-z0-9]{1,20}$');
alter table public.profiles add column if not exists wall text not null default 'town' check (wall ~ '^[a-z0-9]{1,20}$');
-- the companion pet that stands beside the hero ('' for none)
alter table public.profiles add column if not exists pet text not null default '' check (pet ~ '^[a-z0-9]{0,20}$');
-- badges the hero has earned (ids from mockup/badges.js), shown on the profile card
alter table public.profiles add column if not exists badges text[] not null default '{}' check (cardinality(badges) <= 40);
-- When the player last pressed Start over (their browser's clock, ms). Hours from a hero created before
-- then are ignored, so an old device or a stale page can't put the old hours back.
alter table public.profiles add column if not exists reset_at bigint not null default 0;
-- Arena (break play, mockup/arena.js): the best wave reached in the week starting arena_week (a Monday).
alter table public.profiles add column if not exists arena_week date;
alter table public.profiles add column if not exists arena_wave int not null default 0 check (arena_wave between 0 and 10000);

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
drop function if exists public.report_days(jsonb, int, text, text, boolean);
drop function if exists public.report_days(jsonb, int, text, text, boolean, bigint);
drop function if exists public.report_days(jsonb, int, text, text, boolean, bigint, text, text);
drop function if exists public.report_days(jsonb, int, text, text, boolean, bigint, text, text, text[]);   -- gained companion
create or replace function public.report_days(days jsonb, lvl int, display_name text, look text default 'wanderer', studying boolean default false, born bigint default 0,
                                              tint text default 'none', backdrop text default 'town', honors text[] default null, companion text default null)
returns void language plpgsql security invoker set search_path = public as $$
declare o text := case when look ~ '^[a-z0-9]{1,20}$' then look else 'wanderer' end;
        dy text := case when tint ~ '^[a-z0-9]{1,20}$' then tint else 'none' end;
        wl text := case when backdrop ~ '^[a-z0-9]{1,20}$' then backdrop else 'town' end;
        bd text[] := case when honors is null then null   -- null: an older page that doesn't send badges; keep what's stored
                     else (select coalesce(array_agg(distinct x order by x), '{}') from unnest(honors[1:40]) x where x ~ '^[a-z0-9]{1,20}$') end;
        pt text := case when companion is null then null   -- null: an older page that doesn't send a pet; keep what's stored
                        when companion ~ '^[a-z0-9]{0,20}$' then companion else '' end;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if coalesce(born, 0) < coalesce((select reset_at from profiles where id = auth.uid()), 0) then return; end if;   -- a hero from before Start over
  insert into profiles (id, name, level, outfit, dye, wall, badges, pet, studying_since)
    values (auth.uid(), left(trim(display_name), 24), greatest(1, lvl), o, dy, wl, coalesce(bd, '{}'), coalesce(pt, ''), case when studying then now() end)
    on conflict (id) do update set name = excluded.name, level = excluded.level, outfit = excluded.outfit, dye = excluded.dye, wall = excluded.wall,
      badges = coalesce(bd, profiles.badges), pet = coalesce(pt, profiles.pet),
      updated_at = now(), studying_since = case when studying then coalesce(profiles.studying_since, now()) end;
  insert into study_days (user_id, day, seconds)
    select auth.uid(), d.key::date, least(43200, greatest(0, round(d.value::numeric)::int))
    from jsonb_each_text(days) d
    where d.key ~ '^\d{4}-\d{2}-\d{2}$' and d.key::date between current_date - 30 and current_date + 1
    on conflict (user_id, day) do update set seconds = greatest(study_days.seconds, excluded.seconds);
end $$;

-- Another player's profile card: looks, level and hours. Only for yourself, someone who shares a group with you,
-- or someone listed on the global board. Groups in common are named.
drop function if exists public.profile_card(uuid, date, date);   -- its columns changed
create or replace function public.profile_card(uid uuid, week_start date, today date)
returns table (id uuid, name text, level int, outfit text, dye text, wall text, badges text[], studying_since timestamptz,
               week_seconds bigint, total_seconds bigint, today_seconds bigint, streak int, first_day date, groups text[], pet text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from profiles p where p.id = uid and (p.id = auth.uid() or p.global_visible or public.shares_group(p.id))) then
    raise exception 'That profile is private.';
  end if;
  return query
    with d as (select s.day, s.seconds from study_days s where s.user_id = uid),
    run as (   -- days of at least a minute, counting back from today (or yesterday, if today has none yet)
      select x.day, x.day + (row_number() over (order by x.day desc))::int as grp
      from d x where x.seconds >= 60 and x.day <= today
    ),
    anchor as (select r.grp from run r order by r.day desc limit 1)
    select p.id, p.name, p.level, p.outfit, p.dye, p.wall, p.badges,
           case when p.updated_at > now() - interval '5 minutes' then p.studying_since end,
           coalesce((select sum(x.seconds) from d x where x.day >= week_start and x.day < week_start + 7), 0)::bigint,
           coalesce((select sum(x.seconds) from d x), 0)::bigint,
           coalesce((select sum(x.seconds) from d x where x.day = today), 0)::bigint,
           case when (select max(r.day) from run r) >= today - 1
                then (select count(*) from run r where r.grp = (select a.grp from anchor a))::int else 0 end,
           (select min(x.day) from d x where x.seconds > 0),
           coalesce((select array_agg(g.name order by g.name) from groups g
                     where exists (select 1 from group_members m where m.group_id = g.id and m.user_id = uid)
                       and exists (select 1 from group_members m where m.group_id = g.id and m.user_id = auth.uid())), '{}'),
           p.pet
    from profiles p where p.id = uid;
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
drop function if exists public.leaderboard(date, uuid, text, date);   -- the return type gained dye, then pet
create or replace function public.leaderboard(week_start date, gid uuid default null, by text default 'week', today date default null)
returns table (user_id uuid, name text, level int, week_seconds bigint, total_seconds bigint, today_seconds bigint,
               outfit text, studying_since timestamptz, last_seen timestamptz, dye text, pet text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if gid is not null and not public.is_member(gid) then raise exception 'You''re not in that group.'; end if;
  return query
    with totals as (
      select p.id, p.name, p.level, p.global_visible, p.outfit, p.dye, p.pet, p.updated_at,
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
    select r.id, r.name, r.level, r.week_s, r.total_s, r.today_s, r.outfit, r.studying, r.updated_at, r.dye, r.pet from ranked r
    where gid is not null or r.rn <= 100 or r.id = auth.uid()
    order by r.rn;
end $$;

-- Arena: record your best wave this week. Only ever goes up within a week; a new week starts over.
create or replace function public.report_arena(wk date, wave int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  if wave is null or wave < 1 or wave > 10000 then raise exception 'Bad wave.'; end if;
  if wk is null or extract(isodow from wk) <> 1 or wk > current_date + 1 or wk < current_date - 8 then raise exception 'Bad week.'; end if;
  update profiles set arena_wave = case when arena_week = wk then greatest(arena_wave, wave) else wave end, arena_week = wk
  where id = auth.uid();
end $$;

-- Arena: best waves this week, for one of your groups or (gid null) everyone on the global board.
create or replace function public.arena_board(wk date, gid uuid default null)
returns table (user_id uuid, name text, level int, outfit text, dye text, wave int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if gid is not null and not public.is_member(gid) then raise exception 'You''re not in that group.'; end if;
  return query
    select p.id, p.name, p.level, p.outfit, p.dye, p.arena_wave from profiles p
    where p.arena_week = wk and p.arena_wave > 0
      and ((gid is not null and p.id in (select m.user_id from group_members m where m.group_id = gid))
        or (gid is null and (p.global_visible or p.id = auth.uid())))
    order by p.arena_wave desc, p.level desc
    limit 100;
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

-- ---------- duels ----------
-- Two groupmates bet on who studies more on one day. Gold and items live in each player's browser, so the game
-- holds the stake there; the server only keeps the duel and works out who won from study_days.
-- A duel counts the seconds each player logs for `day` (their own local date) after it was accepted:
-- c_base and o_base are what each had already studied that day at that moment, so a head start doesn't count.
-- It ends at ends_at (the challenger's midnight) and is final an hour later, to give late syncs time to arrive.
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger uuid not null references public.profiles on delete cascade,
  opponent uuid not null references public.profiles on delete cascade,
  day date not null,
  ends_at timestamptz not null,
  gold int not null default 0 check (gold between 0 and 1000000),
  c_item text check (c_item ~ '^[a-z0-9]{1,24}$'),
  o_item text check (o_item ~ '^[a-z0-9]{1,24}$'),
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'cancelled')),
  c_base int not null default 0,
  o_base int not null default 0,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (challenger <> opponent)
);
create index if not exists duels_challenger on public.duels (challenger, ends_at desc);
create index if not exists duels_opponent on public.duels (opponent, ends_at desc);
alter table public.duels enable row level security;
drop policy if exists "players read their duels" on public.duels;
create policy "players read their duels" on public.duels for select to authenticated
  using (challenger = (select auth.uid()) or opponent = (select auth.uid()));
-- No insert/update policies: duels change only through the functions below.

-- People you can challenge: everyone who shares a group with you.
drop function if exists public.duel_rivals();   -- the return type gained dye
create or replace function public.duel_rivals()
returns table (id uuid, name text, level int, outfit text, group_name text, dye text)
language sql stable security definer set search_path = public as $$
  select distinct on (p.id) p.id, p.name, p.level, p.outfit, g.name, p.dye
  from group_members mine
  join group_members other on other.group_id = mine.group_id and other.user_id <> mine.user_id
  join profiles p on p.id = other.user_id
  join groups g on g.id = mine.group_id
  where mine.user_id = auth.uid()
  order by p.id, g.name;
$$;

create or replace function public.duel_create(opp uuid, duel_day date, ends timestamptz, wager int, item text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if opp = auth.uid() then raise exception 'You can''t duel yourself.'; end if;
  if not public.shares_group(opp) then raise exception 'You can only challenge people in your groups.'; end if;
  if duel_day < current_date - 1 or duel_day > current_date + 7 then raise exception 'Pick a day within the next week.'; end if;
  if ends <= now() or ends > now() + interval '9 days' then raise exception 'That day is already over.'; end if;
  if wager is null or wager < 0 or wager > 1000000 then raise exception 'That''s not a valid amount of gold.'; end if;
  if item is not null and item !~ '^[a-z0-9]{1,24}$' then raise exception 'That item can''t be wagered.'; end if;
  if exists (select 1 from duels where status in ('pending', 'active') and day = duel_day
             and ((challenger = auth.uid() and opponent = opp) or (challenger = opp and opponent = auth.uid()))) then
    raise exception 'You already have a duel with them that day.';
  end if;
  if (select count(*) from duels where challenger = auth.uid() and status = 'pending') >= 10 then
    raise exception 'You have 10 challenges waiting. Cancel one first.';
  end if;
  insert into duels (challenger, opponent, day, ends_at, gold, c_item) values (auth.uid(), opp, duel_day, ends, wager, item)
    returning duels.id into new_id;
  return new_id;
end $$;

-- The opponent accepts (matching the stake with an item of their own if the challenger put one up) or declines.
create or replace function public.duel_respond(did uuid, accept boolean, item text default null)
returns void language plpgsql security definer set search_path = public as $$
declare d duels;
begin
  select * into d from duels where id = did for update;
  if not found or d.opponent <> auth.uid() then raise exception 'That challenge isn''t for you.'; end if;
  if d.status <> 'pending' then raise exception 'That challenge was already answered or cancelled.'; end if;
  if d.ends_at <= now() then raise exception 'That challenge ran out.'; end if;
  if not accept then
    update duels set status = 'declined', responded_at = now() where id = did; return;
  end if;
  if d.c_item is not null and (item is null or item !~ '^[a-z0-9]{1,24}$') then raise exception 'Pick an item to match theirs.'; end if;
  update duels set status = 'active', responded_at = now(), o_item = case when d.c_item is null then null else item end,
    c_base = coalesce((select seconds from study_days where user_id = d.challenger and day = d.day), 0),
    o_base = coalesce((select seconds from study_days where user_id = d.opponent and day = d.day), 0)
  where id = did;
end $$;

create or replace function public.duel_cancel(did uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update duels set status = 'cancelled', responded_at = now() where id = did and challenger = auth.uid() and status = 'pending';
  if not found then raise exception 'Only a challenge you sent and nobody has answered can be cancelled.'; end if;
end $$;

drop function if exists public.duels_mine();
-- Your duels: open ones, plus the last 50 that ended. Scores are seconds studied since the duel was accepted.
-- state: pending, expired (nobody answered in time), declined, cancelled, active, or done (final; see winner).
create or replace function public.duels_mine()
returns table (id uuid, day date, ends_at timestamptz, state text, gold int, my_item text, rival_item text, i_challenged boolean,
               rival_id uuid, rival_name text, rival_level int, rival_outfit text, rival_studying timestamptz,
               my_seconds int, rival_seconds int, winner text, created_at timestamptz, my_base int, rival_dye text)
language sql stable security definer set search_path = public as $$
  with mine as (
    select d.*, d.challenger = auth.uid() as ic,
           case when d.challenger = auth.uid() then d.opponent else d.challenger end as rid
    from duels d where d.challenger = auth.uid() or d.opponent = auth.uid()
  ), scored as (
    select m.*,
      case when m.status = 'pending' and m.ends_at <= now() then 'expired'
           when m.status = 'active' and m.ends_at + interval '1 hour' <= now() then 'done'
           else m.status end as st,
      greatest(0, coalesce((select seconds from study_days s where s.user_id = m.challenger and s.day = m.day), 0) - m.c_base) as c_sec,
      greatest(0, coalesce((select seconds from study_days s where s.user_id = m.opponent and s.day = m.day), 0) - m.o_base) as o_sec
    from mine m
  ), ranked as (
    select s.*, row_number() over (partition by s.st in ('pending', 'active') order by s.ends_at desc) as rn from scored s
  )
  select r.id, r.day, r.ends_at, r.st, r.gold,
         case when r.ic then r.c_item else r.o_item end, case when r.ic then r.o_item else r.c_item end, r.ic,
         p.id, p.name, p.level, p.outfit, case when p.updated_at > now() - interval '5 minutes' then p.studying_since end,
         case when r.st in ('active', 'done') then (case when r.ic then r.c_sec else r.o_sec end) else 0 end,
         case when r.st in ('active', 'done') then (case when r.ic then r.o_sec else r.c_sec end) else 0 end,
         case when r.st <> 'done' then null
              when r.c_sec = r.o_sec then 'tie'
              when (r.c_sec > r.o_sec) = r.ic then 'me' else 'rival' end,
         r.created_at, case when r.ic then r.c_base else r.o_base end, p.dye
  from ranked r join profiles p on p.id = r.rid
  where auth.uid() is not null and (r.st in ('pending', 'active') or r.rn <= 50)
  order by r.st in ('pending', 'active') desc, r.ends_at desc;
$$;

-- Cloud save: each player's hero (gold, gear, level, stats...) as the game's own save object, so it follows
-- the account across devices. Only reachable through hero_get / hero_put, for your own row.
create table if not exists heroes (
  user_id uuid primary key references auth.users on delete cascade,
  save jsonb not null check (octet_length(save::text) < 262144),
  saved_at bigint not null,          -- the saving browser's clock, ms; the version number for hero_put
  updated_at timestamptz not null default now()
);
alter table heroes enable row level security;   -- no policies: the functions below are the only way in

create or replace function hero_get()
returns table (save jsonb, saved_at bigint)
language sql stable security definer set search_path = public as $$
  select h.save, h.saved_at from heroes h where h.user_id = auth.uid();
$$;

-- Saves only if the row is still the version this browser last saw (base), so an older device can't
-- overwrite a newer one. base null means "I've never seen a cloud save": works only while there is none.
-- Returns the saved_at now stored; if it isn't the one sent, the save was refused and the caller should reload.
create or replace function hero_put(data jsonb, at bigint, base bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare cur bigint;
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  select h.saved_at into cur from heroes h where h.user_id = auth.uid() for update;
  if not found then
    if base is not null then return null; end if;
    insert into heroes (user_id, save, saved_at) values (auth.uid(), data, at);
    return at;
  end if;
  if base is distinct from cur then return cur; end if;
  update heroes set save = data, saved_at = at, updated_at = now() where user_id = auth.uid();
  return at;
end $$;

-- Start over: clears this player's hours from every board, their cloud hero, and their level on the board.
-- Today's duels keep going, counting only time worked after the reset.
drop function if exists public.reset_progress();
create or replace function public.reset_progress(at bigint default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  delete from study_days where user_id = auth.uid();
  delete from heroes where user_id = auth.uid();
  update profiles set level = 1, outfit = 'wanderer', dye = 'none', wall = 'town', badges = '{}', pet = '', arena_week = null, arena_wave = 0, studying_since = null, updated_at = now(),
    reset_at = coalesce(at, (extract(epoch from now()) * 1000)::bigint) where id = auth.uid();
  update duels set c_base = 0 where challenger = auth.uid() and status in ('pending', 'active');
  update duels set o_base = 0 where opponent = auth.uid() and status in ('pending', 'active');
end $$;

-- Who may run what.
do $$
declare f text;
begin
  foreach f in array array[
    'public.report_days(jsonb, int, text, text, boolean, bigint, text, text, text[], text)', 'public.profile_card(uuid, date, date)', 'public.leaderboard(date, uuid, text, date)', 'public.global_standing(date)',
    'public.my_groups()', 'public.report_arena(date, int)', 'public.arena_board(date, uuid)', 'public.preview_group(text)', 'public.create_group(text)', 'public.join_group(text)',
    'public.leave_group(uuid)', 'public.delete_group(uuid)', 'public.remove_member(uuid, uuid)', 'public.new_group_code(uuid)',
    'public.duel_rivals()', 'public.duel_create(uuid, date, timestamptz, int, text)', 'public.duel_respond(uuid, boolean, text)',
    'public.duel_cancel(uuid)', 'public.duels_mine()', 'public.hero_get()', 'public.hero_put(jsonb, bigint, bigint)', 'public.reset_progress(bigint)']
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
