import { supabase, friendlyError } from './supabase.ts';
import { todayISO } from './household.ts';
import type { Expense, Profile } from './balances.ts';

/** Records a settle-up payment from the signed-in user to `toId` as a one-person "expense". */
export async function recordPayment(toId: string, toName: string, cents: number): Promise<string | null> {
  const { error } = await supabase.rpc('create_expense', {
    p_title: `Payment to ${toName}`,
    p_spent_on: todayISO(),
    p_items: [{ name: 'Settle-up payment', price: cents / 100 }],
    p_member_ids: [toId],
    p_is_settlement: true,
  });
  return error ? friendlyError(error) : null;
}

/** Soft delete: the expense is hidden and stops counting, but stays restorable. */
export async function deleteExpense(e: Expense): Promise<string | null> {
  const { error } = await supabase.rpc('delete_expense', { p_id: e.id });
  return error ? friendlyError(error) : null;
}

export async function restoreExpense(e: Expense): Promise<string | null> {
  const { error } = await supabase.rpc('restore_expense', { p_id: e.id });
  return error ? friendlyError(error) : null;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Downloads every expense line (one row per person's share) as a CSV spreadsheet. */
export function downloadCsv(profiles: Profile[], expenses: Expense[]): void {
  const name = (id: string) => profiles.find((p) => p.id === id)?.display_name ?? id;
  const rows: (string | number)[][] = [
    ['date', 'type', 'title', 'paid_by', 'total_etb', 'items', 'shared_by', 'share_etb', 'status', 'expense_id'],
  ];
  for (const e of expenses) {
    const items = e.expense_items.map((i) => `${i.name} (${Number(i.price).toFixed(2)})`).join('; ');
    for (const s of e.expense_splits) {
      rows.push([
        e.spent_on,
        e.is_settlement ? 'payment' : 'purchase',
        e.title,
        name(e.payer_id),
        Number(e.total).toFixed(2),
        items,
        name(s.profile_id),
        Number(s.share).toFixed(2),
        e.deleted_at ? 'deleted' : 'active',
        e.id,
      ]);
    }
  }
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `birrsplit-${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
