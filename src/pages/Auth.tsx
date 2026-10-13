import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { supabase, friendlyError } from '../lib/supabase.ts';
import { useAuth } from '../lib/auth.tsx';
import { Brand } from '../components/Layout.tsx';
import { ErrorNote } from '../components/ui.tsx';

export default function AuthPage() {
  const { session } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'signin' | 'signup'>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  if (session) return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(friendlyError(error));
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { display_name: name.trim() }, emailRedirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) setError(friendlyError(error));
      else if (!data.session) setNotice('Check your inbox and click the confirmation link, then sign in here.');
    }
    setBusy(false);
  }

  const isSignup = mode === 'signup';
  return (
    <div className="auth">
      <div className="auth-card">
        <Brand />
        <div className="segmented" role="tablist" aria-label="Account">
          <button role="tab" aria-selected={!isSignup} className={!isSignup ? 'on' : ''} onClick={() => setMode('signin')}>
            Sign in
          </button>
          <button role="tab" aria-selected={isSignup} className={isSignup ? 'on' : ''} onClick={() => setMode('signup')}>
            Sign up
          </button>
        </div>

        <form onSubmit={submit} className="stack">
          {isSignup && (
            <label className="field">
              <span>Display name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} placeholder="e.g. Abebe" autoComplete="nickname" />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
            {isSignup && <small>At least 6 characters.</small>}
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          {notice && <p className="notice">{notice}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="muted small center">The household has room for 6 accounts.</p>
      </div>
    </div>
  );
}
