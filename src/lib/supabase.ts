import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Turns Supabase/Postgres errors into short messages people can act on. */
export function friendlyError(err: { message?: string } | null | undefined): string {
  const msg = err?.message ?? 'Something went wrong';
  if (/HOUSEHOLD_FULL|Database error saving new user/i.test(msg)) {
    return 'This household already has 6 members, so no new accounts can join.';
  }
  if (/Could not find the function/i.test(msg)) {
    return 'The database needs its latest update before this works. Run the newest file in supabase/migrations.';
  }
  if (/Invalid login credentials/i.test(msg)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(msg)) return 'Confirm your email first, using the link we sent you.';
  if (/User already registered/i.test(msg)) return 'That email already has an account. Sign in instead.';
  return msg;
}
