import { useState, type FormEvent } from 'react';
import { isNativeApp, signInWithProvider } from '../lib/nativeAuth';
import { supabase } from '../lib/supabase';

type Mode = 'sign-in' | 'sign-up';

/**
 * Google sign-in first; email + password as a fallback (no emails are sent, so
 * "Confirm email" must be off in Supabase → Authentication → Sign In / Providers → Email).
 */
export function SignIn() {
  const [mode, setMode] = useState<Mode>('sign-in');
  const [showEmail, setShowEmail] = useState(false);
  const [oauthError] = useState(readOAuthError);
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

  async function google() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const failed = (message: string) => {
      setError(/provider is not enabled|unsupported provider/i.test(message)
        ? 'Google sign-in isn\'t switched on in Supabase yet (Authentication → Sign In / Providers → Google).'
        : message);
      setBusy(false);
    };
    if (isNativeApp()) {
      // iPhone app: Apple's sign-in sheet; closing it just returns here.
      try {
        await signInWithProvider(supabase.auth, 'google');
        setBusy(false);
      } catch (e) {
        failed((e as Error).message);
      }
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
    });
    // On success the browser leaves for Google, so only errors get here.
    if (error) failed(error.message);
  }

  return (
    <main className="center-page">
      <h1>Kusina</h1>
      <p>Your shared grocery list, pantry and budget.</p>
      <button type="button" className="btn google block" onClick={() => void google()} disabled={busy}>
        <GoogleLogo />Continue with Google
      </button>
      {(oauthError || (error && !showEmail)) && <p className="error-text" role="alert">{oauthError ?? error}</p>}
      {!showEmail ? (
        <button type="button" className="btn text" onClick={() => { setShowEmail(true); setError(null); }}>
          Use email and password instead
        </button>
      ) : (
      <>
      <div className="divider" role="separator"><span>or with email</span></div>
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
      </>
      )}
    </main>
  );
}

/** Supabase sends OAuth failures back as ?error_description=… or #error_description=… */
function readOAuthError(): string | null {
  const params = new URLSearchParams(window.location.search || window.location.hash.replace(/^#/, ''));
  const desc = params.get('error_description');
  if (!desc) return null;
  window.history.replaceState(null, '', window.location.pathname);
  return `Google sign-in didn't finish: ${desc.replace(/\+/g, ' ')}`;
}

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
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
