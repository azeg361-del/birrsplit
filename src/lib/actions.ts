import { supabase, friendlyError } from './supabase.ts';
import { todayISO } from './household.ts';
import type { Expense, Profile } from './balances.ts';
import { methodLabel, type PaymentMethod } from './paymentMethods.ts';

/** Records that the signed-in user paid `toId` this amount, and how (Telebirr / CBE / cash). */
export async function recordPayment(toId: string, cents: number, method: PaymentMethod): Promise<string | null> {
  const { error } = await supabase.rpc('record_payment', { p_to: toId, p_amount: cents / 100, p_method: method });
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
    ['date', 'type', 'title', 'paid_by', 'total_etb', 'items', 'shared_by', 'share_etb', 'payment_method', 'status', 'expense_id'],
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
        methodLabel(e.payment_method) ?? '',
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
