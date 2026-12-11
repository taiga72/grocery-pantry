import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useHousehold } from '../data/HouseholdContext';

export function HouseholdSetup() {
  const { reload, signOut, session } = useHousehold();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const meta = session?.user.user_metadata ?? {};
  const [name, setName] = useState<string>(String(meta.given_name ?? meta.full_name ?? meta.name ?? '').split(' ')[0] ?? '');
  const [householdName, setHouseholdName] = useState('Our household');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } =
      mode === 'create'
        ? await supabase.rpc('create_household', { p_name: householdName, p_display_name: name })
        : await supabase.rpc('join_household', { p_code: code, p_display_name: name });
    setBusy(false);
    if (error) setError(error.message);
    else await reload();
  }

  return (
    <main className="center-page">
      <h1>Set up your household</h1>
      <p>Start a new household, or join the one your partner already made with their invite code.</p>
      <div className="segmented" role="group" aria-label="Household">
        <button type="button" aria-pressed={mode === 'create'} onClick={() => setMode('create')}>Start new</button>
        <button type="button" aria-pressed={mode === 'join'} onClick={() => setMode('join')}>Join with code</button>
      </div>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" required autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {mode === 'create' ? (
          <div className="field">
            <label htmlFor="hh">Household name</label>
            <input id="hh" value={householdName} onChange={(e) => setHouseholdName(e.target.value)} />
            <span className="supporting">Your starter Weekly and Every 2 weeks lists are added automatically.</span>
          </div>
        ) : (
          <div className="field">
            <label htmlFor="code">Invite code</label>
            <input id="code" required autoCapitalize="characters" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <span className="supporting">Find it in Settings on your partner's phone.</span>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn filled block" disabled={busy || !name}>{mode === 'create' ? 'Create household' : 'Join household'}</button>
      </form>
      <button type="button" className="btn text" onClick={() => void signOut()}>
        Sign out{session?.user.email ? ` (${session.user.email})` : ''}
      </button>
    </main>
  );
}
