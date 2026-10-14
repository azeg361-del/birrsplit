-- Edit expenses: the payer can change title, date, items and who shares it.
-- Every edit is logged with full before/after snapshots.
-- Run once in the Supabase SQL editor, after 003_clearer_delete_errors.sql.

alter table public.expenses add column updated_at timestamptz;

alter table public.activity_log drop constraint activity_log_action_check;
alter table public.activity_log
  add constraint activity_log_action_check check (action in ('create', 'delete', 'restore', 'edit'));

-- Shared by create and update: validates items + members, writes item and split rows,
-- returns the total in cents. Internal only (not callable through the API).
create or replace function public.write_expense_lines(p_id uuid, p_items jsonb, p_member_ids uuid[])
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_members     uuid[];
  v_n           int;
  v_total_cents bigint;
  v_base        bigint;
  v_rem         bigint;
begin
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

  select sum(round((it ->> 'price')::numeric * 100))::bigint into v_total_cents
  from jsonb_array_elements(p_items) it;
  v_base := v_total_cents / v_n;
  v_rem  := v_total_cents % v_n;

  delete from public.expense_items where expense_id = p_id;
  delete from public.expense_splits where expense_id = p_id;

  insert into public.expense_items (expense_id, name, price, position)
  select p_id, left(btrim(it ->> 'name'), 80), (it ->> 'price')::numeric, (ord - 1)::int
  from jsonb_array_elements(p_items) with ordinality as t(it, ord);

  insert into public.expense_splits (expense_id, profile_id, share)
  select p_id, m, (v_base + case when ord <= v_rem then 1 else 0 end) / 100.0
  from unnest(v_members) with ordinality as t(m, ord);

  return v_total_cents;
end;
$$;
revoke all on function public.write_expense_lines(uuid, jsonb, uuid[]) from public, anon, authenticated;

create or replace function public.update_expense(
  p_id         uuid,
  p_title      text,
  p_spent_on   date,
  p_items      jsonb,
  p_member_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row    public.expenses;
  v_before jsonb;
  v_total  bigint;
begin
  select * into v_row from public.expenses where id = p_id for update;
  if not found then
    raise exception 'That expense no longer exists';
  elsif v_row.payer_id is distinct from auth.uid() then
    raise exception 'Only the person who paid can edit this';
  elsif v_row.deleted_at is not null then
    raise exception 'Restore this expense before editing it';
  elsif v_row.is_settlement then
    raise exception 'Settle-up payments can''t be edited; undo it and record it again';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'Give the expense a title';
  end if;

  v_before := public.expense_snapshot(p_id);
  v_total  := public.write_expense_lines(p_id, p_items, p_member_ids);

  update public.expenses
     set title = left(btrim(p_title), 100),
         spent_on = coalesce(p_spent_on, spent_on),
         total = v_total / 100.0,
         updated_at = now()
   where id = p_id;

  insert into public.activity_log (actor_id, action, expense_id, snapshot)
  values (auth.uid(), 'edit', p_id, public.expense_snapshot(p_id) || jsonb_build_object('before', v_before));
end;
$$;

revoke all on function public.update_expense(uuid, text, date, jsonb, uuid[]) from public, anon;
grant execute on function public.update_expense(uuid, text, date, jsonb, uuid[]) to authenticated;
