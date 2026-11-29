-- HawaHisaab: initial schema (plan v10)
-- Run in the Supabase SQL editor (or `supabase db push`).
-- Every table carries owner_id = auth.uid() so one RLS policy pattern covers all.

-- ───────────────────────── enums ─────────────────────────
create type age_group      as enum ('0_4', '5_12', '13_17', '18_59', '60_plus');
create type commute_mode   as enum ('none', 'walk', 'cycle', 'auto', 'two_wheeler', 'bus', 'car_open', 'car_ac', 'metro');
create type activity_kind  as enum ('none', 'walk', 'play', 'sports', 'yoga_outdoor');
create type window_habit   as enum ('mostly_closed', 'open_morning', 'open_often');
create type cooking_fuel   as enum ('lpg_png', 'induction', 'biomass', 'kerosene');
create type ui_lang        as enum ('en', 'hi');

-- ───────────────────────── households ─────────────────────────
create table public.households (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name          text not null default 'My family' check (char_length(name) between 1 and 60),
  lat           numeric(5,2) check (lat between 6 and 38),      -- India bounds, rounded to 0.01°
  lon           numeric(5,2) check (lon between 68 and 98),
  place_label   text check (char_length(place_label) <= 120),
  station_id    text,
  cooking_fuel  cooking_fuel not null default 'lpg_png',
  indoor_sources text[] not null default '{}'
                check (indoor_sources <@ array['incense','mosquito_coil','smoking']::text[]),
  lang          ui_lang not null default 'en',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
-- One household per sign-in; also makes create_household idempotent.
create unique index households_owner_unique on public.households (owner_id);

-- ───────────────────────── members ─────────────────────────
create table public.members (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id) on delete cascade,
  owner_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nickname         text not null check (char_length(nickname) between 1 and 30),
  avatar           text check (char_length(avatar) <= 8),          -- emoji
  age_group        age_group not null,
  conditions       text[] not null default '{}'
                   check (conditions <@ array['asthma_copd','heart','pregnancy']::text[]),
  commute_mode     commute_mode not null default 'none',
  commute_start    time,
  commute_minutes  smallint check (commute_minutes between 0 and 240),
  commute_km       numeric(5,1) check (commute_km between 0 and 200),
  activity         activity_kind not null default 'none',
  activity_start   time,
  activity_minutes smallint check (activity_minutes between 0 and 300),
  daytime_indoors  text not null default 'home' check (daytime_indoors in ('home','office','school')),
  sort             smallint not null default 0,
  created_at       timestamptz not null default now()
);
create index on public.members (household_id);
create index on public.members (owner_id);

-- ───────────────────────── rooms ─────────────────────────
create table public.rooms (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 30),
  kind           text not null default 'bedroom' check (kind in ('bedroom','living','kitchen','study','other')),
  area_m2        numeric(5,1) not null check (area_m2 between 3 and 200),
  height_m       numeric(3,1) not null default 3.0 check (height_m between 2 and 6),
  purifier_cadr  smallint check (purifier_cadr between 0 and 1500),  -- m³/h; null = no purifier
  window_habit   window_habit not null default 'mostly_closed',
  sort           smallint not null default 0,
  created_at     timestamptz not null default now()
);
create index on public.rooms (household_id);
create index on public.rooms (owner_id);

-- ───────────────────────── plans (Gemini plans only; rules plans are never stored) ─────────────────────────
create table public.plans (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  owner_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  for_date      date not null,
  lang          ui_lang not null,
  input_hash    text not null,
  generated_by  text not null check (generated_by in ('gemini','rules')),
  model         text,
  plan          jsonb not null,
  created_at    timestamptz not null default now(),
  unique (household_id, for_date, input_hash)
);
create index on public.plans (owner_id, created_at desc);

-- ───────────────────────── updated_at trigger ─────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create trigger households_touch before update on public.households
for each row execute function public.touch_updated_at();

-- ───────────────────────── RLS: owner-only on every table ─────────────────────────
do $$
declare t text;
begin
  foreach t in array array['households','members','rooms','plans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format($p$create policy "%1$s_select_own" on public.%1$I for select to authenticated using (owner_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "%1$s_insert_own" on public.%1$I for insert to authenticated with check (owner_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "%1$s_update_own" on public.%1$I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))$p$, t);
    execute format($p$create policy "%1$s_delete_own" on public.%1$I for delete to authenticated using (owner_id = (select auth.uid()))$p$, t);
  end loop;
end $$;

-- Children must belong to a household the caller owns, on insert AND update
-- (stops attaching rows to, or moving rows into, another household).
do $$
declare t text;
begin
  foreach t in array array['members','rooms','plans'] loop
    execute format($p$create policy "%1$s_parent_owned_insert" on public.%1$I as restrictive for insert to authenticated
      with check (exists (select 1 from public.households h where h.id = household_id and h.owner_id = (select auth.uid())))$p$, t);
    execute format($p$create policy "%1$s_parent_owned_update" on public.%1$I as restrictive for update to authenticated
      using (true)
      with check (exists (select 1 from public.households h where h.id = household_id and h.owner_id = (select auth.uid())))$p$, t);
  end loop;
end $$;

-- ───────────────────────── create_household: one transaction, idempotent ─────────────────────────
-- security invoker: runs as the caller, so every RLS policy and CHECK constraint above applies.
-- payload: { name?, lat, lon, placeLabel?, lang?, cookingFuel?, indoorSources?, members: [...], rooms: [...] }
-- (member and room keys as in lib/types.ts MemberDraft / RoomDraft). Returns the household id.
create or replace function public.create_household(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  hid uuid;
  m jsonb;
  r jsonb;
  i int := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  select id into hid from public.households where owner_id = (select auth.uid());
  if hid is not null then
    return hid;                     -- already created: a retry or double click returns the same household
  end if;

  if jsonb_array_length(coalesce(payload->'members', '[]'::jsonb)) not between 1 and 8 then
    raise exception 'members must have 1 to 8 entries' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(payload->'rooms', '[]'::jsonb)) > 10 then
    raise exception 'rooms must have at most 10 entries' using errcode = '22023';
  end if;

  insert into public.households (name, lat, lon, place_label, lang, cooking_fuel, indoor_sources)
  values (
    coalesce(payload->>'name', 'My family'),
    round((payload->>'lat')::numeric, 2),
    round((payload->>'lon')::numeric, 2),
    payload->>'placeLabel',
    coalesce(payload->>'lang', 'en')::public.ui_lang,
    coalesce(payload->>'cookingFuel', 'lpg_png')::public.cooking_fuel,
    coalesce(array(select jsonb_array_elements_text(payload->'indoorSources')), '{}')
  )
  on conflict (owner_id) do nothing
  returning id into hid;

  if hid is null then               -- lost a race with a parallel call: return the winner's row
    select id into hid from public.households where owner_id = (select auth.uid());
    return hid;
  end if;

  for m in select * from jsonb_array_elements(payload->'members') loop
    insert into public.members (household_id, nickname, avatar, age_group, conditions, commute_mode,
      commute_start, commute_minutes, commute_km, activity, activity_start, activity_minutes, daytime_indoors, sort)
    values (
      hid,
      m->>'nickname',
      m->>'avatar',
      (m->>'ageGroup')::public.age_group,
      coalesce(array(select jsonb_array_elements_text(m->'conditions')), '{}'),
      coalesce(m->>'commuteMode', 'none')::public.commute_mode,
      (m->>'commuteStart')::time,
      (m->>'commuteMinutes')::smallint,
      (m->>'commuteKm')::numeric,
      coalesce(m->>'activity', 'none')::public.activity_kind,
      (m->>'activityStart')::time,
      (m->>'activityMinutes')::smallint,
      coalesce(m->>'daytimeIndoors', 'home'),
      i
    );
    i := i + 1;
  end loop;

  i := 0;
  for r in select * from jsonb_array_elements(coalesce(payload->'rooms', '[]'::jsonb)) loop
    insert into public.rooms (household_id, name, kind, area_m2, height_m, purifier_cadr, window_habit, sort)
    values (
      hid,
      r->>'name',
      coalesce(r->>'kind', 'bedroom'),
      (r->>'areaM2')::numeric,
      coalesce((r->>'heightM')::numeric, 3.0),
      (r->>'purifierCadr')::smallint,
      coalesce(r->>'windowHabit', 'mostly_closed')::public.window_habit,
      i
    );
    i := i + 1;
  end loop;

  return hid;
end $$;

revoke all on function public.create_household(jsonb) from public, anon;
grant execute on function public.create_household(jsonb) to authenticated;

-- Note: anonymous users get the `authenticated` role with is_anonymous = true in their JWT,
-- so these policies cover them. No table is readable by `anon`.
