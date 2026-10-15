import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.tsx';
import { useHousehold } from '../lib/household.ts';
import { balanceParts, settleUp, visibleTo } from '../lib/balances.ts';
import { formatETB } from '../lib/money.ts';
import { recordPayment } from '../lib/actions.ts';
import { Avatar, EmptyState, ErrorNote, Loading, Money } from '../components/ui.tsx';
import ExpenseCard from '../components/ExpenseCard.tsx';
import TransferDetails from '../components/TransferDetails.tsx';
import { useChoose } from '../components/Confirm.tsx';
import { PAYMENT_METHODS, type PaymentMethod } from '../lib/paymentMethods.ts';

export default function Dashboard() {
  const { profile } = useAuth();
  const { profiles, expenses, balances, nameOf, loading, error, reload } = useHousehold();
  const [busy, setBusy] = useState<string | null>(null);
  const [openTransfer, setOpenTransfer] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const choose = useChoose();

  const transfers = useMemo(() => settleUp(balances.values()), [balances]);

  if (loading) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;

  const maxAbs = Math.max(1, ...[...balances.values()].map((b) => Math.abs(b.net)));
  const net = (profile && balances.get(profile.id)?.net) || 0;

  async function pay(to: string, amount: number) {
    const method = (await choose({
      title: `You paid ${nameOf(to)} ${formatETB(amount)}?`,
      message: 'How did you pay? Only record this once the money has actually changed hands.',
      confirmLabel: 'Record payment',
      choices: PAYMENT_METHODS,
    })) as PaymentMethod | null;
    if (!method) return;
    setBusy(to);
    setActionError(null);
    const err = await recordPayment(to, amount, method);
    if (err) setActionError(err);
    await reload();
    setBusy(null);
  }

  return (
    <div className="stack-lg">
      <section className={`hero-card ${net > 0 ? 'is-pos' : net < 0 ? 'is-neg' : ''}`}>
        <p className="eyebrow">Hi {profile?.display_name ?? 'there'}</p>
        {net === 0 ? (
          <p className="hero-amount">All square</p>
        ) : (
          <p className="hero-amount">{formatETB(Math.abs(net))}</p>
        )}
        <p className="hero-caption">
          {net > 0 ? 'The household owes you this in total.' : net < 0 ? 'You owe this to the household in total.' : 'You don’t owe anyone, and nobody owes you.'}
        </p>
        <Link to="/expenses/new" className="btn btn-primary">
          + Add expense
        </Link>
      </section>

      <section>
        <h2 className="section-title">Settle up</h2>
        {actionError && <ErrorNote>{actionError}</ErrorNote>}
        {transfers.length === 0 ? (
          <EmptyState title="Nobody owes anybody">Every balance is zero.</EmptyState>
        ) : (
          <ul className="card list transfers">
            {transfers.map((t) => {
              const fromMe = t.from === profile?.id;
              const toMe = t.to === profile?.id;
              const key = `${t.from}-${t.to}`;
              const open = openTransfer === key;
              return (
                <li key={key} className={fromMe || toMe ? 'involves-me' : ''}>
                  <div className="transfer-row">
                    <button
                      className="transfer-people"
                      aria-expanded={open}
                      onClick={() => setOpenTransfer(open ? null : key)}
                    >
                      <Avatar name={nameOf(t.from)} id={t.from} size="sm" />
                      <span>
                        <strong>{fromMe ? 'You' : nameOf(t.from)}</strong> {fromMe ? 'pay' : 'pays'}{' '}
                        <strong>{toMe ? 'you' : nameOf(t.to)}</strong>
                        <span className="transfer-why">{open ? 'Hide details' : 'How is this worked out?'}</span>
                      </span>
                    </button>
                    <div className="transfer-right">
                      <Money cents={t.amount} className="strong" />
                      {fromMe && (
                        <button className="btn btn-small" disabled={busy === t.to} onClick={() => pay(t.to, t.amount)}>
                          {busy === t.to ? 'Saving…' : 'Mark paid'}
                        </button>
                      )}
                    </div>
                  </div>
                  {open && (
                    <TransferDetails
                      transfer={t}
                      balances={balances}
                      expenses={expenses}
                      meId={profile?.id}
                      nameOf={nameOf}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="section-title">Household balances</h2>
        <ul className="card list balances">
          {profiles.map((p) => {
            const b = balances.get(p.id)!;
            const pct = (Math.abs(b.net) / maxAbs) * 50;
            const side = b.net >= 0 ? { left: '50%' } : { right: '50%' };
            return (
              <li key={p.id}>
                <Avatar name={p.display_name} id={p.id} size="sm" />
                <div className="balance-main">
                  <p className="balance-name">
                    {p.display_name}
                    {p.id === profile?.id && <span className="you-tag">you</span>}
                  </p>
                  <div className="bar" aria-hidden="true">
                    <span className={b.net >= 0 ? 'bar-pos' : 'bar-neg'} style={{ width: `${pct}%`, ...side }} />
                  </div>
                  {b.net !== 0 && (
                    <p className="balance-parts">
                      {balanceParts(b).map((part, i) => (
                        <span key={part.label}>
                          {i > 0 && ' · '}
                          <Money cents={part.cents} signed /> {part.label}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <Money cents={b.net} signed className="strong" />
              </li>
            );
          })}
        </ul>
        <p className="muted small">
          A plus means the household owes them; a minus means they owe. Each balance is: what they bought, minus their
          share, plus settle-up payments they made, minus payments they received.
        </p>
      </section>

      <section>
        <div className="section-row">
          <h2 className="section-title">Recent</h2>
          <Link to="/expenses" className="btn-link">
            See all
          </Link>
        </div>
        {expenses.length === 0 ? (
          <EmptyState title="No expenses yet">
            <Link to="/expenses/new" className="btn btn-primary">
              Log the first one
            </Link>
          </EmptyState>
        ) : (
          <div className="stack">
            {expenses.filter((e) => visibleTo(e, profile?.id)).slice(0, 3).map((e) => (
              <ExpenseCard key={e.id} expense={e} nameOf={nameOf} meId={profile?.id} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
