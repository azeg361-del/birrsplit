import { useState, type ReactNode } from 'react';
import type { Expense, Transfer } from '../lib/balances.ts';
import TransferDetails from './TransferDetails.tsx';
import { Avatar, EmptyState, Money } from './ui.tsx';

type View = 'mine' | 'everyone';
const VIEW_KEY = 'birrsplit.settleView';

function loadView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'everyone' ? 'everyone' : 'mine';
  } catch {
    return 'mine';
  }
}

type Props = {
  transfers: Transfer[];
  expenses: Expense[];
  meId?: string;
  nameOf: (id: string) => string;
  busyFor: string | null;
  onPay: (to: string, amount: number) => void;
};

export default function SettleUp({ transfers, expenses, meId, nameOf, busyFor, onPay }: Props) {
  const [view, setView] = useState<View>(loadView);
  const [open, setOpen] = useState<string | null>(null);

  function pick(v: View) {
    setView(v);
    setOpen(null);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // private mode: the choice just isn't remembered
    }
  }

  const iOwe = transfers.filter((t) => t.from === meId);
  const owedToMe = transfers.filter((t) => t.to === meId);
  const sum = (ts: Transfer[]) => ts.reduce((s, t) => s + t.amount, 0);

  function row(t: Transfer, other: string, label: ReactNode, action?: ReactNode) {
    const key = `${t.from}-${t.to}`;
    const isOpen = open === key;
    return (
      <li key={key} className={isOpen ? 'is-open' : ''}>
        <div className="su-row">
          <button className="su-main" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
            <Avatar name={nameOf(other)} id={other} size="sm" />
            <span className="su-label">{label}</span>
            <Money cents={t.amount} className="strong" />
            <span className={`chev ${isOpen ? 'up' : ''}`} aria-hidden="true">
              ▾
            </span>
          </button>
          {action}
        </div>
        {isOpen && <TransferDetails transfer={t} expenses={expenses} meId={meId} nameOf={nameOf} />}
      </li>
    );
  }

  return (
    <section>
      <div className="section-row">
        <h2 className="section-title">Settle up</h2>
        <div className="segmented segmented-small" role="tablist" aria-label="Show">
          <button role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'on' : ''} onClick={() => pick('mine')}>
            Mine
          </button>
          <button
            role="tab"
            aria-selected={view === 'everyone'}
            className={view === 'everyone' ? 'on' : ''}
            onClick={() => pick('everyone')}
          >
            Everyone
          </button>
        </div>
      </div>

      {view === 'mine' ? (
        iOwe.length === 0 && owedToMe.length === 0 ? (
          <EmptyState title="You're all settled">You don't owe anyone, and nobody owes you.</EmptyState>
        ) : (
          <div className="stack">
            {iOwe.length > 0 && (
              <div className="card su-group su-owe">
                <div className="su-head">
                  <span>You owe</span>
                  <Money cents={sum(iOwe)} />
                </div>
                <ul className="su-list">
                  {iOwe.map((t) =>
                    row(
                      t,
                      t.to,
                      nameOf(t.to),
                      <button className="btn btn-small" disabled={busyFor === t.to} onClick={() => onPay(t.to, t.amount)}>
                        {busyFor === t.to ? 'Saving…' : 'Mark paid'}
                      </button>,
                    ),
                  )}
                </ul>
              </div>
            )}
            {owedToMe.length > 0 && (
              <div className="card su-group su-owed">
                <div className="su-head">
                  <span>Owed to you</span>
                  <Money cents={sum(owedToMe)} />
                </div>
                <ul className="su-list">{owedToMe.map((t) => row(t, t.from, nameOf(t.from)))}</ul>
              </div>
            )}
          </div>
        )
      ) : transfers.length === 0 ? (
        <EmptyState title="Nobody owes anybody">Every balance is zero.</EmptyState>
      ) : (
        <div className="stack">
          {[...new Set(transfers.map((t) => t.from))]
            .sort((a, b) => sum(transfers.filter((t) => t.from === b)) - sum(transfers.filter((t) => t.from === a)))
            .map((debtor) => {
            const theirs = transfers.filter((t) => t.from === debtor);
            return (
              <div key={debtor} className="card su-group">
                <div className="su-head">
                  <span className="su-head-person">
                    <Avatar name={nameOf(debtor)} id={debtor} size="sm" />
                    {debtor === meId ? 'You owe' : `${nameOf(debtor)} owes`}
                  </span>
                  <Money cents={sum(theirs)} />
                </div>
                <ul className="su-list">
                  {theirs.map((t) => row(t, t.to, <>to {t.to === meId ? 'you' : nameOf(t.to)}</>))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <p className="muted small su-hint">Tap a row to see the expenses behind the amount.</p>
    </section>
  );
}
