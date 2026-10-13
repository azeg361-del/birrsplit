-- BirrSplit schema: profiles, expenses, expense_items, expense_splits
-- Run once in the Supabase SQL editor (or `supabase db push`).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at   timestamptz not null default now()
);

create table public.expenses (
  id            uuid primary key default gen_random_uuid(),
  payer_id      uuid not null references public.profiles (id) on delete restrict,
  title         text not null check (char_length(btrim(title)) between 1 and 100),
  total         numeric(12, 2) not null check (total > 0),
  spent_on      date not null default current_date,
  is_settlement boolean not null default false,
  created_at    timestamptz not null default now()
);

create table public.expense_items (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  price      numeric(12, 2) not null check (price > 0),
  position   int not null default 0
);

create table public.expense_splits (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete restrict,
  share      numeric(12, 2) not null check (share >= 0),
  primary key (expense_id, profile_id)
);

create index expenses_spent_on_idx on public.expenses (spent_on desc, created_at desc);
create index expense_items_expense_idx on public.expense_items (expense_id);
create index expense_splits_profile_idx on public.expense_splits (profile_id);

-- ---------------------------------------------------------------------------
-- Household membership: max 6 accounts, profile auto-created on signup
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  -- Serialize signups so two people can't both become member #6.
  lock table public.profiles in share row exclusive mode;

  if (select count(*) from public.profiles) >= 6 then
    raise exception 'HOUSEHOLD_FULL: this household already has 6 members';
  end if;

  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_name is null then
    v_name := split_part(new.email, '@', 1);
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(v_name, 40));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- True when the caller is a signed-in household member (has a profile).
-- SECURITY DEFINER so it can read profiles without recursing into its RLS.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- Everyone in the household reads everything. Writes to expenses go through
-- create_expense() so totals and splits are always consistent.
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_items  enable row level security;
alter table public.expense_splits enable row level security;

create policy "members read profiles" on public.profiles
  for select to authenticated using (public.is_member());

create policy "members rename themselves" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "members read expenses" on public.expenses
  for select to authenticated using (public.is_member());

create policy "payer deletes own expense" on public.expenses
  for delete to authenticated using (payer_id = auth.uid());

create policy "members read items" on public.expense_items
  for select to authenticated using (public.is_member());

create policy "members read splits" on public.expense_splits
  for select to authenticated using (public.is_member());

revoke all on public.profiles, public.expenses, public.expense_items, public.expense_splits from anon;
revoke insert, update, delete on public.expenses, public.expense_items, public.expense_splits from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant select on public.profiles, public.expenses, public.expense_items, public.expense_splits to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant delete on public.expenses to authenticated;

-- ---------------------------------------------------------------------------
-- create_expense: insert an expense, its items and equal splits atomically.
--   p_items      jsonb array of {"name": text, "price": number}
--   p_member_ids profiles sharing the cost (divided equally; leftover cents go
--                to the first members in id order so shares sum to the total)
-- The caller is always the payer.
-- ---------------------------------------------------------------------------

create or replace function public.create_expense(
  p_title         text,
  p_spent_on      date,
  p_items         jsonb,
  p_member_ids    uuid[],
  p_is_settlement boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payer       uuid := auth.uid();
  v_members     uuid[];
  v_n           int;
  v_total_cents bigint;
  v_base        bigint;
  v_rem         bigint;
  v_id          uuid;
begin
  if v_payer is null or not public.is_member() then
    raise exception 'Only household members can add expenses';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'Give the expense a title';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) it
    where jsonb_typeof(it -> 'price') <> 'number'
       or (it ->> 'price')::numeric <= 0
       or (it ->> 'price')::numeric <> round((it ->> 'price')::numeric, 2)
       or btrim(coalesce(it ->> 'name', '')) = ''
  ) then
    raise exception 'Every item needs a name and a positive price (max 2 decimals)';
  end if;

  select array_agg(distinct m order by m) into v_members from unnest(p_member_ids) m where m is not null;
  v_n := coalesce(array_length(v_members, 1), 0);
  if v_n = 0 then
    raise exception 'Pick at least one person to share the cost';
  end if;

  if (select count(*) from public.profiles where id = any (v_members)) <> v_n then
    raise exception 'Unknown household member in split';
  end if;

  select sum(round((it ->> 'price')::numeric * 100))::bigint
    into v_total_cents
    from jsonb_array_elements(p_items) it;

  v_base := v_total_cents / v_n;
  v_rem  := v_total_cents % v_n;

  insert into public.expenses (payer_id, title, total, spent_on, is_settlement)
  values (v_payer, left(btrim(p_title), 100), v_total_cents / 100.0,
          coalesce(p_spent_on, current_date), coalesce(p_is_settlement, false))
  returning id into v_id;

  insert into public.expense_items (expense_id, name, price, position)
  select v_id, left(btrim(it ->> 'name'), 80), (it ->> 'price')::numeric, (ord - 1)::int
  from jsonb_array_elements(p_items) with ordinality as t(it, ord);

  insert into public.expense_splits (expense_id, profile_id, share)
  select v_id, m, (v_base + case when ord <= v_rem then 1 else 0 end) / 100.0
  from unnest(v_members) with ordinality as t(m, ord);

  return v_id;
end;
$$;

revoke all on function public.create_expense(text, date, jsonb, uuid[], boolean) from public, anon;
grant execute on function public.create_expense(text, date, jsonb, uuid[], boolean) to authenticated;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Live updates: roommates' screens refresh when expenses or profiles change.
alter publication supabase_realtime add table public.expenses, public.profiles;

-- Give any accounts that already existed before this migration a profile (first 6 only).
insert into public.profiles (id, display_name)
select u.id, left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1)), 40)
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
order by u.created_at
limit 6;
