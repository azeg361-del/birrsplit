-- Settle-up payments record how the money was sent: Telebirr, CBE or cash.
-- Run once in the Supabase SQL editor, after 004_edit_expense.sql.

alter table public.expenses
  add column payment_method text check (payment_method in ('telebirr', 'cbe', 'cash'));

-- Records "I (the signed-in user) paid p_to p_amount ETB via p_method".
create or replace function public.record_payment(p_to uuid, p_amount numeric, p_method text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_id   uuid;
begin
  if p_method is null or p_method not in ('telebirr', 'cbe', 'cash') then
    raise exception 'Choose how you paid: Telebirr, CBE or cash';
  end if;
  if p_to = auth.uid() then
    raise exception 'You can''t record a payment to yourself';
  end if;
  select display_name into v_name from public.profiles where id = p_to;
  if v_name is null then
    raise exception 'Unknown household member';
  end if;

  -- create_expense checks membership, the amount and writes item + split rows.
  v_id := public.create_expense(
    'Payment to ' || v_name,
    (now() at time zone 'Africa/Addis_Ababa')::date,
    jsonb_build_array(jsonb_build_object('name', 'Settle-up payment', 'price', p_amount)),
    array[p_to],
    true);

  update public.expenses set payment_method = p_method where id = v_id;
  return v_id;
end;
$$;

revoke all on function public.record_payment(uuid, numeric, text) from public, anon;
grant execute on function public.record_payment(uuid, numeric, text) to authenticated;
