import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, friendlyError } from './supabase.ts';
import { computeBalances, type Expense, type Profile } from './balances.ts';

/** Loads every profile and expense (a 6-person household is small enough to fetch all). */
export function useHousehold() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const [p, e] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase
        .from('expenses')
        .select('*, expense_items(*), expense_splits(profile_id, share)')
        .order('spent_on', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);
    if (p.error || e.error) {
      setError(friendlyError(p.error ?? e.error));
    } else {
      setError(null);
      setProfiles(p.data as Profile[]);
      const list = (e.data as Expense[]).map((x) => ({
        ...x,
        expense_items: [...x.expense_items].sort((a, b) => a.position - b.position),
      }));
      setAllExpenses(list);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    // Keep everyone's screens current when a roommate adds or deletes something.
    const channel = supabase
      .channel('household')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, () => reload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [reload]);

  // Deleted expenses are kept (and can be restored) but never count toward balances.
  const expenses = useMemo(() => allExpenses.filter((e) => !e.deleted_at), [allExpenses]);
  const deleted = useMemo(() => allExpenses.filter((e) => e.deleted_at), [allExpenses]);
  const balances = useMemo(() => computeBalances(profiles, expenses), [profiles, expenses]);
  const nameOf = useCallback(
    (id: string) => profiles.find((p) => p.id === id)?.display_name ?? 'Former member',
    [profiles],
  );

  return { profiles, expenses, deleted, balances, nameOf, loading, error, reload };
}

export function todayISO(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
