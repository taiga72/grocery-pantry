import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

type Mode = 'sign-in' | 'sign-up';

/**
 * Email + password sign-in. No emails are sent (Supabase's free email sender only reaches
 * the project owner and its templates can't be edited), so "Confirm email" must be off in
 * Supabase → Authentication → Sign In / Providers → Email.
 */
export function SignIn() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const creds = { email: email.trim(), password };
    if (mode === 'sign-in') {
      const { error } = await supabase.auth.signInWithPassword(creds);
      if (error) setError(friendly(error.message, mode));
    } else {
      const { data, error } = await supabase.auth.signUp(creds);
      if (error) setError(friendly(error.message, mode));
      else if (!data.session) {
        setNotice(
          'Account created, but Supabase is waiting for an email confirmation. Turn off "Confirm email" in Supabase (Authentication → Sign In / Providers → Email), then sign in.',
        );
        setMode('sign-in');
      }
    }
    setBusy(false);
  }

  return (
    <main className="center-page">
      <h1>Grocery + Pantry</h1>
      <div className="segmented" role="group" aria-label="Account">
        <button type="button" aria-pressed={mode === 'sign-in'} onClick={() => { setMode('sign-in'); setError(null); }}>Sign in</button>
        <button type="button" aria-pressed={mode === 'sign-up'} onClick={() => { setMode('sign-up'); setError(null); }}>Create account</button>
      </div>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p>{mode === 'sign-in' ? 'Welcome back.' : 'Each of you makes your own account, then you share one household.'}</p>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" inputMode="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" required minLength={8}
            autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
            value={password} onChange={(e) => setPassword(e.target.value)} />
          {mode === 'sign-up' && <span className="supporting">At least 8 characters</span>}
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        {notice && <p className="supporting" role="status">{notice}</p>}
        <button className="btn filled block" disabled={busy || !email || password.length < 8}>
          {mode === 'sign-in' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </main>
  );
}

function friendly(message: string, mode: Mode): string {
  if (/invalid login credentials/i.test(message)) {
    return 'Email or password is wrong. New here? Tap "Create account".';
  }
  if (/already registered|already exists/i.test(message)) return 'That email already has an account. Tap "Sign in".';
  if (/email not confirmed/i.test(message)) {
    return 'Supabase wants this email confirmed first. Turn off "Confirm email" in Supabase (Authentication → Sign In / Providers → Email), then try again.';
  }
  if (/not authorized|signups not allowed/i.test(message) && mode === 'sign-up') {
    return `Supabase blocked the sign-up: ${message}. Check that email sign-ups are enabled and "Confirm email" is off.`;
  }
  return message;
}
