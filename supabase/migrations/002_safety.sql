-- BirrSplit data safety: no hard deletes from the app, and a permanent activity log.
-- Run once in the Supabase SQL editor, after 001_birrsplit.sql.

-- ---------------------------------------------------------------------------
-- Soft delete: "deleting" an expense only hides it; it can be restored.
-- ---------------------------------------------------------------------------

alter table public.expenses
  add column deleted_at timestamptz,
  add column deleted_by uuid references public.profiles (id);

-- Nobody can permanently delete through the API any more.
drop policy if exists "payer deletes own expense" on public.expenses;
revoke delete on public.expenses from authenticated;

-- ---------------------------------------------------------------------------
-- Activity log: every create / delete / restore, with a full snapshot.
-- Append-only: members can read it, nobody can edit or remove rows via the API.
-- ---------------------------------------------------------------------------

create table public.activity_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid references public.profiles (id),
  action     text not null check (action in ('create', 'delete', 'restore')),
  expense_id uuid not null,
  snapshot   jsonb not null
);

create index activity_log_at_idx on public.activity_log (at desc);

alter table public.activity_log enable row level security;
create policy "members read activity" on public.activity_log
  for select to authenticated using (public.is_member());
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

-- Full JSON picture of one expense (row + items + splits).
create or replace function public.expense_snapshot(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(e)
    || jsonb_build_object(
         'items',  coalesce((select jsonb_agg(to_jsonb(i) order by i.position) from public.expense_items i where i.expense_id = e.id), '[]'::jsonb),
         'splits', coalesce((select jsonb_agg(to_jsonb(s)) from public.expense_splits s where s.expense_id = e.id), '[]'::jsonb))
  from public.expenses e
  where e.id = p_id;
$$;
revoke all on function public.expense_snapshot(uuid) from public, anon, authenticated;

create or replace function public.log_expense_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Runs after the whole create_expense() statement set, via a deferred constraint trigger,
  -- so the snapshot includes items and splits.
  insert into public.activity_log (actor_id, action, expense_id, snapshot)
  values (new.payer_id, 'create', new.id, public.expense_snapshot(new.id));
  return null;
end;
$$;

create constraint trigger expense_created_log
  after insert on public.expenses
  deferrable initially deferred
  for each row execute function public.log_expense_created();

-- ---------------------------------------------------------------------------
-- delete_expense / restore_expense: only the payer, only via these functions.
-- ---------------------------------------------------------------------------

create or replace function public.delete_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.expenses
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_id and payer_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'Only the person who paid can delete this';
  end if;
  insert into public.activity_log (actor_id, action, expense_id, snapshot)
  values (auth.uid(), 'delete', p_id, public.expense_snapshot(p_id));
end;
$$;

create or replace function public.restore_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.expenses
     set deleted_at = null, deleted_by = null
   where id = p_id and payer_id = auth.uid() and deleted_at is not null;
  if not found then
    raise exception 'Only the person who paid can restore this';
  end if;
  insert into public.activity_log (actor_id, action, expense_id, snapshot)
  values (auth.uid(), 'restore', p_id, public.expense_snapshot(p_id));
end;
$$;

revoke all on function public.delete_expense(uuid) from public, anon;
revoke all on function public.restore_expense(uuid) from public, anon;
grant execute on function public.delete_expense(uuid) to authenticated;
grant execute on function public.restore_expense(uuid) to authenticated;

-- Log anything that already exists so the history starts complete.
insert into public.activity_log (actor_id, action, expense_id, snapshot, at)
select e.payer_id, 'create', e.id, public.expense_snapshot(e.id), e.created_at
from public.expenses e;
