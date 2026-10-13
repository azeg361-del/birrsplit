-- OPTIONAL. Run only if the existing `profiles` / `expenses` tables in this
-- project hold nothing you need. This permanently deletes them and their data.
-- Then run 001_birrsplit.sql.

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.create_expense(text, date, jsonb, uuid[], boolean) cascade;
drop function if exists public.is_member() cascade;
drop table if exists public.expense_splits cascade;
drop table if exists public.expense_items cascade;
drop table if exists public.expenses cascade;
drop table if exists public.profiles cascade;
