import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(error.message);
  }

  return (
    <main className="center-page">
      <h1>Grocery + Pantry</h1>
      {!sent ? (
        <form onSubmit={sendCode} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p>Sign in with your email. We'll send you a sign-in code, no password needed.</p>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" inputMode="email" required
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn filled block" disabled={busy || !email}>Send code</button>
        </form>
      ) : (
        <form onSubmit={verify} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p>We sent a code to <strong>{email}</strong>. Enter it below, or tap the link in the email.</p>
          <div className="field">
            <label htmlFor="code">Code</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </div>
          {error && <p className="error-text" role="alert">{error}</p>}
          <button className="btn filled block" disabled={busy || code.length < 6}>Sign in</button>
          <button type="button" className="btn text" onClick={() => { setSent(false); setCode(''); }}>
            Use a different email
          </button>
        </form>
      )}
    </main>
  );
}
