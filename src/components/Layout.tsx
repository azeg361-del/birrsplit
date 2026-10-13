import { NavLink, Outlet, Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.tsx';
import { Avatar } from './ui.tsx';

const NAV = [
  { to: '/dashboard', label: 'Balances', icon: 'M4 19h16M7 16V9m5 7V5m5 11v-4' },
  { to: '/expenses', label: 'Expenses', icon: 'M6 4h12v16l-3-2-3 2-3-2-3 2zM9 9h6m-6 4h4', end: true },
  { to: '/expenses/new', label: 'Add', icon: 'M12 5v14M5 12h14', primary: true },
  { to: '/profile', label: 'Me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark" aria-hidden="true">B</span>
      <span>
        Birr<span className="brand-accent">Split</span>
      </span>
    </Link>
  );
}

export default function Layout() {
  const { profile, signOut } = useAuth();
  return (
    <div className="shell">
      <header className="topbar">
        <Brand />
        <nav className="topnav" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={n.primary ? 'topnav-add' : undefined}>
              {n.primary ? '+ Add expense' : n.label}
            </NavLink>
          ))}
        </nav>
        <div className="topbar-user">
          {profile && <Avatar name={profile.display_name} id={profile.id} size="sm" />}
          <button className="btn-link" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={n.primary ? 'tab tab-add' : 'tab'}>
            <Icon d={n.icon} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
