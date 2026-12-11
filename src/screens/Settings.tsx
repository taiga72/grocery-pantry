import { useState } from 'react';
import { SubScreenBar } from '../components/SubScreenBar';
import { Icon } from '../components/Icon';
import { useReadyHousehold } from '../data/HouseholdContext';
import { BudgetSheet } from './Budget';
import { peso } from '../lib/format';
import { setThemePref, themePref, type ThemePref } from '../lib/theme';
import { AislesCard } from './settings/AislesCard';
import { CategoriesCard } from './settings/CategoriesCard';

export function Settings() {
  const { household, members, me, session, signOut } = useReadyHousehold();
  const [copied, setCopied] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(themePref);

  async function copy() {
    try {
      await navigator.clipboard.writeText(household.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is visible on screen anyway */
    }
  }

  return (
    <div className="screen">
      <SubScreenBar title="Settings" />
      <div className="scroll">
        <section className="card">
          <span className="muted" style={{ fontSize: 14 }}>Household</span>
          <span style={{ fontSize: 22 }}>{household.name}</span>
          <span className="muted" style={{ fontSize: 14 }}>
            {members.map((m) => (m.user_id === me.user_id ? `${m.display_name} (you)` : m.display_name)).join(' · ')}
          </span>
        </section>
        <section className="card primary">
          <span style={{ fontSize: 14, fontWeight: 500 }}>Invite your partner</span>
          <span style={{ fontSize: 32, letterSpacing: 4, fontWeight: 500 }} aria-label={`Invite code ${household.invite_code.split('').join(' ')}`}>
            {household.invite_code}
          </span>
          <span style={{ fontSize: 14 }}>On their phone: open the app, sign in, then choose "Join with code" and enter this code.</span>
          <button className="btn tonal" style={{ alignSelf: 'flex-start' }} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy code'}</button>
        </section>
        <button type="button" className="card settings-row" onClick={() => setBudgetOpen(true)}>
          <span>
            <span className="muted" style={{ fontSize: 14 }}>Monthly budget</span>
            <span style={{ fontSize: 22, display: 'block' }}>{peso(Number(household.monthly_budget))}</span>
          </span>
          <span className="settings-row__action"><Icon name="edit" size={18} />Change</span>
        </button>
        <section className="card" aria-labelledby="appearance-title">
          <span id="appearance-title" className="muted" style={{ fontSize: 14 }}>Appearance</span>
          <div className="segmented" role="group" aria-labelledby="appearance-title">
            {([['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={theme === k} onClick={() => { setThemePref(k); setTheme(k); }}>{label}</button>
            ))}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>System follows your phone's light or dark setting. Saved on this phone only.</span>
        </section>
        <AislesCard />
        <CategoriesCard />
        <section className="card">
          <span className="muted" style={{ fontSize: 14 }}>Signed in as</span>
          <span>{session?.user.email}</span>
          <button className="btn outlined" style={{ alignSelf: 'flex-start' }} onClick={() => void signOut()}>
            <Icon name="logout" size={18} />Sign out
          </button>
        </section>
      </div>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
    </div>
  );
}
