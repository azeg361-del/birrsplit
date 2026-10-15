import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.tsx';
import { useHousehold } from '../lib/household.ts';
import { deleteExpense, downloadCsv, restoreExpense } from '../lib/actions.ts';
import { involves, paymentsAfter, visibleTo, type Expense } from '../lib/balances.ts';
import { formatETB, toCents } from '../lib/money.ts';
import { EmptyState, ErrorNote, Loading, Money } from '../components/ui.tsx';
import ExpenseCard from '../components/ExpenseCard.tsx';
import { useConfirm } from '../components/Confirm.tsx';

type Filter = 'all' | 'mine' | 'payments' | 'deleted';
const FILTER_LABELS: Record<Filter, string> = { all: 'All', mine: 'Mine', payments: 'Payments', deleted: 'Deleted' };

export default function Expenses() {
  const { profile } = useAuth();
  const { profiles, expenses, deleted, nameOf, loading, error, reload } = useHousehold();
  const [filter, setFilter] = useState<Filter>('all');
  const [actionError, setActionError] = useState<string | null>(null);
  const confirm = useConfirm();

  const shown = useMemo(() => {
    const me = profile?.id;
    if (filter === 'deleted') return deleted.filter((e) => visibleTo(e, me));
    if (filter === 'payments') return expenses.filter((e) => e.is_settlement && involves(e, me));
    const purchases = expenses.filter((e) => !e.is_settlement);
    if (filter === 'mine') return purchases.filter((e) => involves(e, me));
    return purchases;
  }, [expenses, deleted, filter, profile]);

  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;

  const spent = expenses.filter((e) => !e.is_settlement).reduce((sum, e) => sum + toCents(e.total), 0);

  async function remove(e: Expense) {
    const what = e.is_settlement ? 'this payment' : `"${e.title}"`;
    const later = e.is_settlement ? [] : paymentsAfter(e, expenses);
    const warning = later.length
      ? ` Careful: ${later
          .map((p) => `${nameOf(p.payer_id)} already recorded paying you ${formatETB(toCents(p.total))}`)
          .join(', ')} after this. If that was for this expense, they should undo it under Payments, or the app will count it as money you owe back.`
      : '';
    const ok = await confirm({
      title: `Delete ${what}?`,
      message: `It stops counting toward balances. You can restore it from the Deleted tab.${warning}`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    setActionError(null);
    const err = await deleteExpense(e);
    if (err) setActionError(err);
    await reload();
  }

  async function restore(e: Expense) {
    setActionError(null);
    const err = await restoreExpense(e);
    if (err) setActionError(err);
    await reload();
  }

  return (
    <div className="stack-lg">
      <div className="section-row">
        <div>
          <h1 className="page-title">Expenses</h1>
          <p className="muted">
            Household spend so far: <Money cents={spent} className="strong" />
          </p>
        </div>
        <div className="row-gap">
          <button className="btn btn-ghost" onClick={() => downloadCsv(profiles, [...expenses, ...deleted])}>
            Export CSV
          </button>
          <Link to="/expenses/new" className="btn btn-primary desktop-only">
            + Add
          </Link>
        </div>
      </div>

      <div className="segmented" role="tablist" aria-label="Filter">
        {(Object.keys(FILTER_LABELS) as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {actionError && <ErrorNote>{actionError}</ErrorNote>}
      {shown.length === 0 ? (
        <EmptyState
          title={filter === 'payments' ? 'You have no settle-up payments yet' : filter === 'deleted' ? 'Nothing deleted' : 'Nothing here yet'}
        >
          {(filter === 'all' || filter === 'mine') && (
            <Link to="/expenses/new" className="btn btn-primary">
              Add an expense
            </Link>
          )}
        </EmptyState>
      ) : (
        <div className="stack">
          {shown.map((e) => (
            <ExpenseCard key={e.id} expense={e} nameOf={nameOf} meId={profile?.id} onDelete={remove} onRestore={restore} />
          ))}
        </div>
      )}
    </div>
  );
}
