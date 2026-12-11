import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { previousMonth, snackSpend, useSpendingData } from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { dayKey, mealOn, readinessLine } from '../data/meals';
import { expiringSoon, notificationSettings, runningLow, type Expiring } from '../data/pantry';
import { listEntries, listProgress, plannedMonthly } from '../data/selectors';
import { greeting, initial, longDate, peso } from '../lib/format';
import { isIOS, isStandalone } from '../lib/push';

export function Home() {
  const { me, household, entries, items, meals } = useReadyHousehold();
  const tonight = mealOn(meals, dayKey(new Date()));
  const spending = useSpendingData();
  const lastSnacks = spending.data ? snackSpend(spending.data.receipts, spending.data.lines, previousMonth()) : null;
  const week = listProgress(listEntries(entries, 'weekly'));
  const budget = plannedMonthly(entries, household);
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long' });

  const n = notificationSettings(household);
  const expiring = expiringSoon(items, n.expiryDaysBefore);
  const low = runningLow(items);
  const reminderCount = expiring.length + low.length;

  return (
    <div className="screen">
      <header className="top-bar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="eyebrow">{longDate()}</span>
          <h1>{greeting()}, {me.display_name}</h1>
        </div>
        <div style={{ display: 'flex' }}>
          <Link to="/reminders" className="icon-btn" aria-label={reminderCount ? `Reminders, ${reminderCount} active` : 'Reminders'}>
            <Icon name="bell" size={24} />
            {reminderCount > 0 && <span aria-hidden="true" className="badge">{reminderCount}</span>}
          </Link>
          <Link to="/settings" className="icon-btn" aria-label="Settings and household">
            <span aria-hidden="true" className="avatar avatar--blue" style={{ width: 32, height: 32, fontSize: 14, background: 'var(--md-primary)', color: '#fff' }}>
              {initial(me.display_name)}
            </span>
          </Link>
        </div>
      </header>
      <div className="scroll">
        <InstallBanner />
        <Link to="/meals" className="card primary">
          <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-on-primary-container-variant)' }}>Tonight</span>
          <span style={{ fontSize: 22, lineHeight: 1.25 }}>{tonight ? tonight.title : 'Nothing planned yet'}</span>
          <span style={{ fontSize: 14, color: 'var(--md-on-primary-container-variant)' }}>
            {tonight ? (tonight.status === 'done' ? 'Cooked' : readinessLine(tonight, items, entries)) : 'Tap to plan tonight\'s meal'}
          </span>
        </Link>

        <Link to="/list" className="card">
          <span style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span className="muted" style={{ fontSize: 14 }}>This week's grocery run</span>
            <span className="muted" style={{ fontSize: 14 }}>{week.checked} of {week.total}</span>
          </span>
          <span style={{ fontSize: 24 }}>
            {peso(week.inCart)} <span className="muted" style={{ fontSize: 14 }}>of {peso(week.estimate)}</span>
          </span>
          <span role="progressbar" aria-label="Grocery run progress" aria-valuenow={week.percent} aria-valuemin={0} aria-valuemax={100} className="progress">
            <span style={{ width: `${week.percent}%` }} />
          </span>
        </Link>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
          <Link to="/reminders" className="card warning">
            <span style={{ fontSize: 14, fontWeight: 500 }}>Expiring soon</span>
            <span style={{ fontSize: 32, lineHeight: 1 }}>{expiring.length}</span>
            <span style={{ fontSize: 13 }}>{expiringLine(expiring)}</span>
          </Link>
          <Link to="/reminders" className="card error">
            <span style={{ fontSize: 14, fontWeight: 500 }}>Running low</span>
            <span style={{ fontSize: 32, lineHeight: 1 }}>{low.length}</span>
            <span style={{ fontSize: 13 }}>{low.length ? names(low.map((i) => i.name)) : 'All stocked'}</span>
          </Link>
        </div>

        <Link to="/budget" className="card">
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 14 }}>{monthName} budget · food + household</span>
            {budget.over > 0 ? (
              <span style={{ fontSize: 13, fontWeight: 500, padding: '3px 8px', borderRadius: 8, background: 'var(--md-error-container)', color: 'var(--md-on-error-container)' }}>
                {peso(budget.over)} over
              </span>
            ) : (
              <span style={{ fontSize: 13, fontWeight: 500, padding: '3px 8px', borderRadius: 8, background: 'var(--md-success-container)', color: 'var(--md-on-success-container)' }}>
                {peso(-budget.over)} left
              </span>
            )}
          </span>
          <span style={{ fontSize: 24 }}>
            {peso(budget.planned)} <span className="muted" style={{ fontSize: 14 }}>planned of {peso(budget.budget)}</span>
          </span>
          {lastSnacks && lastSnacks.total > 0 && (
            <span className="muted" style={{ fontSize: 14 }}>Snacks were {peso(lastSnacks.total)} last month</span>
          )}
        </Link>

        <h2 className="section-title">Quick actions</h2>
        <div className="quick-actions">
          <Link to="/scan?mode=receipt" className="quick-action"><span className="tile"><Icon name="scan" size={24} /></span>Scan receipt</Link>
          <Link to="/list?add=" className="quick-action"><span className="tile"><Icon name="plus" size={24} /></span>Add item</Link>
          <Link to="/pantry?tab=Household" className="quick-action"><span className="tile"><Icon name="household" size={24} /></span>Household</Link>
          <Link to="/reminders" className="quick-action"><span className="tile"><Icon name="bell" size={24} /></span>Reminders</Link>
        </div>
      </div>
    </div>
  );
}

function expiringLine(xs: Expiring[]) {
  if (!xs.length) return 'Nothing due';
  const first = xs[0];
  if (first.days < 0) return `${first.item.name} is past its date`;
  if (first.days === 0) return `${first.item.name} is due today`;
  return names(xs.map((x) => x.item.name));
}

function names(xs: string[]) {
  return xs.length <= 2 ? xs.join(', ') : `${xs.slice(0, 2).join(', ')} +${xs.length - 2}`;
}

const INSTALL_KEY = 'kusina.install-banner';

/** On iPhone Safari: a nudge to add Kusina to the Home Screen (needed for notifications). */
function InstallBanner() {
  const [hidden, setHidden] = useState(() => !isIOS() || isStandalone() || localStorage.getItem(INSTALL_KEY) === 'hidden');
  if (hidden) return null;
  return (
    <section className="card install-banner" aria-label="Add Kusina to your Home Screen">
      <img src="/icons/apple-touch-icon.png" alt="" />
      <Link to="/reminders" style={{ flex: 1, color: 'inherit', fontSize: 14, lineHeight: 1.4 }}>
        <b style={{ fontWeight: 500 }}>Add Kusina to your Home Screen</b><br />
        <span className="muted">It opens like an app and can send reminders. Tap to see how.</span>
      </Link>
      <button className="icon-btn" aria-label="Hide" onClick={() => { localStorage.setItem(INSTALL_KEY, 'hidden'); setHidden(true); }}><Icon name="close" size={20} /></button>
    </section>
  );
}
