import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Expense } from '../lib/balances.ts';
import { toCents } from '../lib/money.ts';
import { formatDate } from '../lib/household.ts';
import { Avatar, Money } from './ui.tsx';
import { methodLabel } from '../lib/paymentMethods.ts';

type Props = {
  expense: Expense;
  nameOf: (id: string) => string;
  meId?: string;
  onDelete?: (e: Expense) => void;
  onRestore?: (e: Expense) => void;
};

export default function ExpenseCard({ expense: e, nameOf, meId, onDelete, onRestore }: Props) {
  const [open, setOpen] = useState(false);
  const payer = nameOf(e.payer_id);
  const mine = e.payer_id === meId;

  if (e.deleted_at) {
    return (
      <article className="card expense is-deleted">
        <div className="expense-head">
          <Avatar name={payer} id={e.payer_id} />
          <div className="expense-main">
            <p className="expense-title">{e.is_settlement ? 'Settle-up payment' : e.title}</p>
            <p className="expense-meta">
              {mine ? 'You' : payer} paid · deleted {formatDate(e.deleted_at.slice(0, 10))}
            </p>
          </div>
          <Money cents={toCents(e.total)} className="expense-total" />
        </div>
        {mine && onRestore && (
          <div className="expense-actions">
            <button className="btn-link" onClick={() => onRestore(e)}>
              Restore
            </button>
          </div>
        )}
      </article>
    );
  }

  if (e.is_settlement) {
    const to = e.expense_splits[0]?.profile_id;
    return (
      <article className="card expense settlement">
        <div className="expense-head">
          <span className="settle-icon" aria-hidden="true">⇄</span>
          <div className="expense-main">
            <p className="expense-title">
              {mine ? 'You' : payer} paid {to === meId ? 'you' : to ? nameOf(to) : 'someone'}
            </p>
            <p className="expense-meta">
              Settle-up{methodLabel(e.payment_method) && ` · ${methodLabel(e.payment_method)}`} · {formatDate(e.spent_on)}
            </p>
          </div>
          <Money cents={toCents(e.total)} className="expense-total" />
        </div>
        {mine && onDelete && (
          <div className="expense-actions">
            <button className="btn-link danger" onClick={() => onDelete(e)}>
              Undo payment
            </button>
          </div>
        )}
      </article>
    );
  }

  const myShare = e.expense_splits.find((s) => s.profile_id === meId);
  const n = e.expense_splits.length;
  return (
    <article className="card expense">
      <button className="expense-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Avatar name={payer} id={e.payer_id} />
        <div className="expense-main">
          <p className="expense-title">{e.title}</p>
          <p className="expense-meta">
            {mine ? 'You' : payer} paid · {formatDate(e.spent_on)} · {e.expense_items.length} item
            {e.expense_items.length === 1 ? '' : 's'}
            {e.updated_at && ' · edited'}
          </p>
        </div>
        <div className="expense-right">
          <Money cents={toCents(e.total)} className="expense-total" />
          {myShare && !mine && (
            <span className="chip">
              your share <Money cents={toCents(myShare.share)} />
            </span>
          )}
        </div>
        <span className={`chev ${open ? 'up' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="expense-body">
          <ul className="items">
            {e.expense_items.map((it) => (
              <li key={it.id}>
                <span>{it.name}</span>
                <Money cents={toCents(it.price)} />
              </li>
            ))}
            <li className="items-total">
              <span>Total</span>
              <Money cents={toCents(e.total)} />
            </li>
          </ul>
          <p className="split-label">
            Split {n} way{n === 1 ? '' : 's'}
          </p>
          <ul className="split-chips">
            {e.expense_splits.map((s) => (
              <li key={s.profile_id} className={s.profile_id === meId ? 'me' : ''}>
                <Avatar name={nameOf(s.profile_id)} id={s.profile_id} size="sm" />
                <span>{s.profile_id === meId ? 'You' : nameOf(s.profile_id)}</span>
                <Money cents={toCents(s.share)} />
              </li>
            ))}
          </ul>
          {mine && onDelete && (
            <div className="expense-actions">
              <Link to={`/expenses/${e.id}/edit`} className="btn-link">
                Edit
              </Link>
              <button className="btn-link danger" onClick={() => onDelete(e)}>
                Delete expense
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
