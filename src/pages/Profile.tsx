import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth.tsx';
import { formatDate, useHousehold } from '../lib/household.ts';
import { supabase, friendlyError } from '../lib/supabase.ts';
import { toCents } from '../lib/money.ts';
import { methodLabel } from '../lib/paymentMethods.ts';
import { Avatar, EmptyState, ErrorNote, Loading, Money } from '../components/ui.tsx';

export default function Profile() {
  const { profile, session, refreshProfile } = useAuth();
  const { expenses, balances, nameOf, loading, error, reload } = useHousehold();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading || !profile) return <Loading />;
  if (error) return <ErrorNote>{error}</ErrorNote>;

  const me = balances.get(profile.id) ?? { paid: 0, share: 0, paymentsSent: 0, paymentsReceived: 0, net: 0 };
  const history = expenses.filter(
    (e) => e.payer_id === profile.id || e.expense_splits.some((s) => s.profile_id === profile.id),
  );

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSaveError(null);
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() }).eq('id', profile!.id);
    if (error) return setSaveError(friendlyError(error));
    setEditing(false);
    await Promise.all([refreshProfile(), reload()]);
  }

  return (
    <div className="stack-lg">
      <section className="card pad profile-head">
        <Avatar name={profile.display_name} id={profile.id} size="lg" />
        {editing ? (
          <form onSubmit={saveName} className="rename">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus aria-label="Display name" />
            <button className="btn btn-small btn-primary" disabled={!name.trim()}>Save</button>
            <button type="button" className="btn-link" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <div>
            <h1 className="page-title">{profile.display_name}</h1>
            <p className="muted small">{session?.user.email}</p>
            <button
              className="btn-link"
              onClick={() => {
                setName(profile.display_name);
                setEditing(true);
              }}
            >
              Change display name
            </button>
          </div>
        )}
      </section>
      {saveError && <ErrorNote>{saveError}</ErrorNote>}

      <section className="stats">
        <div className="stat">
          <p className="stat-label">You paid</p>
          <Money cents={me.paid} className="stat-value" />
          <p className="stat-sub">for shared purchases</p>
        </div>
        <div className="stat">
          <p className="stat-label">Your share</p>
          <Money cents={me.share} className="stat-value" />
          <p className="stat-sub">of what was bought</p>
        </div>
        <div className={`stat stat-wide ${me.net > 0 ? 'is-pos' : me.net < 0 ? 'is-neg' : ''}`}>
          <p className="stat-label">{me.net > 0 ? "You're owed" : me.net < 0 ? 'You owe' : 'Balance'}</p>
          <Money cents={Math.abs(me.net)} className="stat-value" />
          <p className="stat-sub">
            {me.paymentsSent || me.paymentsReceived ? (
              <>
                after settle-ups: <Money cents={me.paymentsSent} /> paid, <Money cents={me.paymentsReceived} /> received
              </>
            ) : (
              'what you paid minus your share'
            )}
          </p>
        </div>
      </section>

      <section>
        <h2 className="section-title">Your history</h2>
        {history.length === 0 ? (
          <EmptyState title="Nothing yet">Expenses you paid for or share will show up here.</EmptyState>
        ) : (
          <ul className="card list history">
            {history.map((e) => {
              const paid = e.payer_id === profile.id ? toCents(e.total) : 0;
              const share = toCents(e.expense_splits.find((s) => s.profile_id === profile.id)?.share ?? 0);
              const effect = paid - share;
              let detail: string;
              if (e.is_settlement) {
                const via = methodLabel(e.payment_method) ? ` via ${methodLabel(e.payment_method)}` : '';
                detail = (paid ? `You paid ${nameOf(e.expense_splits[0]?.profile_id ?? '')}` : `${nameOf(e.payer_id)} paid you`) + via;
              } else if (paid && share) {
                detail = 'You paid, and you share it';
              } else if (paid) {
                detail = "You paid; you're not sharing it";
              } else {
                detail = `${nameOf(e.payer_id)} paid; your share`;
              }
              return (
                <li key={e.id}>
                  <div className="history-main">
                    <p className="history-title">{e.is_settlement ? 'Settle-up payment' : e.title}</p>
                    <p className="muted small">
                      {formatDate(e.spent_on)} · {detail}
                    </p>
                  </div>
                  <div className="history-right">
                    <Money cents={effect} signed className="strong" />
                    {!e.is_settlement && <p className="muted small">of <Money cents={toCents(e.total)} /></p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="muted small">Each line shows how it moved your balance: + means others owe you more.</p>
      </section>
    </div>
  );
}
