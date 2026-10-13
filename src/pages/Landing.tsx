import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.tsx';
import { Brand } from '../components/Layout.tsx';

export default function Landing() {
  const { session } = useAuth();
  const cta = session ? { to: '/dashboard', label: 'Open your balances' } : { to: '/auth', label: 'Sign in' };
  return (
    <div className="landing">
      <header className="landing-top">
        <Brand />
        <Link to={cta.to} className="btn btn-ghost">
          {session ? 'Dashboard' : 'Sign in'}
        </Link>
      </header>

      <section className="hero">
        <p className="eyebrow">For the six of us, in Birr</p>
        <h1>
          Split the groceries,
          <br />
          not the friendship.
        </h1>
        <p className="lede">
          Log what you bought item by item, tick who shares it, and BirrSplit works out who owes whom. No more
          notebook maths at the end of the month.
        </p>
        <div className="hero-actions">
          <Link to={cta.to} className="btn btn-primary btn-lg">
            {cta.label}
          </Link>
          {!session && (
            <Link to="/auth?mode=signup" className="btn btn-ghost btn-lg">
              Create an account
            </Link>
          )}
        </div>

        <div className="receipt" aria-hidden="true">
          <p className="receipt-head">Shai bet run · paid by Sara</p>
          <p className="receipt-row"><span>Teff, 5 kg</span><span>650.00</span></p>
          <p className="receipt-row"><span>Berbere</span><span>180.00</span></p>
          <p className="receipt-row"><span>Coffee beans</span><span>370.00</span></p>
          <p className="receipt-row receipt-total"><span>Total</span><span>1,200.00 ETB</span></p>
          <p className="receipt-split">Split 6 ways · 200.00 ETB each</p>
        </div>
      </section>

      <section className="features">
        <div>
          <h2>Item by item</h2>
          <p>Add each thing you bought. The total adds itself up as you type.</p>
        </div>
        <div>
          <h2>Only who shared it</h2>
          <p>Tick the people who share the cost, and it's divided equally to the santim.</p>
        </div>
        <div>
          <h2>Settle up simply</h2>
          <p>See everyone's balance and the fewest payments that clear them.</p>
        </div>
      </section>
    </div>
  );
}
