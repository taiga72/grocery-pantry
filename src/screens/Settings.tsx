import { BackupSheet } from './settings/BackupSheet';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SubScreenBar } from '../components/SubScreenBar';
import { Icon, type IconName } from '../components/Icon';
import { useReadyHousehold } from '../data/HouseholdContext';
import { hasAisles } from '../data/aisles';
import { BudgetSheet } from './Budget';
import { peso } from '../lib/format';
import { SCHEMES, mutedPref, schemePref, setMutedPref, setSchemePref, setThemePref, themePref, type SchemeId, type ThemePref } from '../lib/theme';
import { Switch } from '../components/Switch';
import { AislesCard } from './settings/AislesCard';
import { CategoriesCard } from './settings/CategoriesCard';

/** One tappable line in a settings group: icon, label, optional detail, and a value or chevron on the right. */
function Row({ icon, label, sub, value, to, onClick, children }: {
  icon: IconName; label: string; sub?: ReactNode; value?: ReactNode; to?: string; onClick?: () => void; children?: ReactNode;
}) {
  const body = (
    <>
      <span className="set-row__icon"><Icon name={icon} size={20} /></span>
      <span className="set-row__text">
        <span>{label}</span>
        {sub && <small>{sub}</small>}
      </span>
      {value != null && <span className="set-row__value">{value}</span>}
      {(to || onClick) && <span className="set-row__chev" aria-hidden="true" />}
      {children}
    </>
  );
  if (to) return <Link to={to} className="set-row">{body}</Link>;
  if (onClick) return <button type="button" className="set-row" onClick={onClick}>{body}</button>;
  return <div className="set-row">{body}</div>;
}

export function Settings() {
  const { household, members, me, session, signOut, categories } = useReadyHousehold();
  const [copied, setCopied] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(themePref);
  const [scheme, setScheme] = useState<SchemeId>(schemePref);
  const [muted, setMuted] = useState(mutedPref);
  const solo = members.length < 2;
  const shownCats = categories.filter((c) => !c.archived).length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(household.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is visible on screen anyway */
    }
  }

  const copyBtn = (
    <button type="button" className="btn outlined set-row__btn" onClick={() => void copy()} aria-label={`Copy invite code ${household.invite_code}`}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  );

  return (
    <div className="screen">
      <SubScreenBar title="Settings" />
      <div className="scroll">
        {solo && (
          <section className="card primary">
            <span style={{ fontSize: 14, fontWeight: 500 }}>Invite your partner</span>
            <span style={{ fontSize: 32, letterSpacing: 4, fontWeight: 500 }} aria-label={`Invite code ${household.invite_code.split('').join(' ')}`}>
              {household.invite_code}
            </span>
            <span style={{ fontSize: 14 }}>On their phone: open the app, sign in, then choose "Join with code" and enter this code.</span>
            <button className="btn tonal" style={{ alignSelf: 'flex-start' }} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy code'}</button>
          </section>
        )}

        <section className="set-group" aria-labelledby="set-household">
          <h2 id="set-household">Household</h2>
          <div className="set-list">
            <Row icon="household" label={household.name}
              sub={members.map((m) => (m.user_id === me.user_id ? `${m.display_name} (you)` : m.display_name)).join(', ')} />
            {!solo && <Row icon="plus" label="Invite code" sub={<b className="set-row__code">{household.invite_code}</b>}>{copyBtn}</Row>}
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-money">
          <h2 id="set-money">Money</h2>
          <div className="set-list">
            <Row icon="budget" label="Spending limit" sub="Per month, food and household"
              value={peso(Number(household.monthly_budget))} onClick={() => setBudgetOpen(true)} />
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-app">
          <h2 id="set-app">App</h2>
          <div className="set-list">
            <Row icon="bell" label="Reminders" sub="Tonight's meal, pantry, shopping day" to="/reminders" />
            <Row icon="tag" label="Categories" sub={hasAisles(categories) ? `${shownCats} store aisles and your own` : 'Switch to store aisles'} value={hasAisles(categories) ? undefined : <span className="set-row__dot" aria-label="Needs attention" />} to="/settings/categories" />
            <div className="set-row set-row--stack">
              <span className="set-row__icon"><Icon name="moon" size={20} /></span>
              <span className="set-row__text">
                <span id="appearance-title">Appearance</span>
                <small>System follows your phone. Saved on this phone only.</small>
                <span className="segmented" role="group" aria-labelledby="appearance-title">
                  {([['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const).map(([k, label]) => (
                    <button key={k} type="button" aria-pressed={theme === k} onClick={() => { setThemePref(k); setTheme(k); }}>{label}</button>
                  ))}
                </span>
              </span>
            </div>
            <div className="set-row set-row--stack">
              <span className="set-row__icon"><Icon name="sparkle" size={20} /></span>
              <span className="set-row__text">
                <span id="colours-title">Colours</span>
                <small>Saved on this phone only.</small>
                <span className="schemes" role="radiogroup" aria-labelledby="colours-title">
                  {SCHEMES.map((sc) => (
                    <button key={sc.id} type="button" role="radio" aria-checked={scheme === sc.id} className="scheme"
                      onClick={() => { setSchemePref(sc.id); setScheme(sc.id); }}>
                      <span className="scheme__dot" style={{ '--c': sc.colors[0] } as CSSProperties}>
                        {sc.colors.slice(1).map((c) => <i key={c} style={{ '--c': c } as CSSProperties} />)}
                      </span>
                      {sc.name}
                    </button>
                  ))}
                </span>
                <span className="schemes__muted">
                  <Switch label="Muted colours" supporting="Softer, grayer version of the colours" checked={muted}
                    onChange={(v) => { setMutedPref(v); setMuted(v); }} />
                </span>
              </span>
            </div>
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-data">
          <h2 id="set-data">Your data</h2>
          <div className="set-list">
            <Row icon="save" label="Back up and restore" sub="Save everything to a file, or put a backup back" onClick={() => setBackupOpen(true)} />
          </div>
        </section>

        <section className="set-group" aria-labelledby="set-account">
          <h2 id="set-account">Account</h2>
          <div className="set-list">
            <Row icon="logout" label="Sign out" sub={session?.user.email} onClick={() => void signOut()} />
          </div>
        </section>
      </div>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {backupOpen && <BackupSheet onClose={() => setBackupOpen(false)} />}
    </div>
  );
}

export function CategorySettings() {
  return (
    <div className="screen">
      <SubScreenBar title="Categories" />
      <div className="scroll">
        <AislesCard />
        <CategoriesCard />
      </div>
    </div>
  );
}
