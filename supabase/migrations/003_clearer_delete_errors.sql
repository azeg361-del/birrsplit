-- Clearer messages from delete/restore: "already deleted" is not the same as "not yours".
-- Run once in the Supabase SQL editor, after 002_safety.sql.

create or replace function public.delete_expense(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payer   uuid;
  v_deleted timestamptz;
begin
  select payer_id, deleted_at into v_payer, v_deleted from public.expenses where id = p_id for update;
  if not found then
    raise exception 'That expense no longer exists';
  elsif v_payer is distinct from auth.uid() then
    raise exception 'Only the person who paid can delete this';
  elsif v_deleted is not null then
    return; -- already deleted (e.g. a double tap): nothing to do
  end if;

  update public.expenses set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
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
declare
  v_payer   uuid;
  v_deleted timestamptz;
begin
  select payer_id, deleted_at into v_payer, v_deleted from public.expenses where id = p_id for update;
  if not found then
    raise exception 'That expense no longer exists';
  elsif v_payer is distinct from auth.uid() then
    raise exception 'Only the person who paid can restore this';
  elsif v_deleted is null then
    return; -- already restored
  end if;

  update public.expenses set deleted_at = null, deleted_by = null where id = p_id;
  insert into public.activity_log (actor_id, action, expense_id, snapshot)
  values (auth.uid(), 'restore', p_id, public.expense_snapshot(p_id));
end;
$$;
