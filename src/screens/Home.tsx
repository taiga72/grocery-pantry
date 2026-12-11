import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { previousMonth, snackSpend, useSpendingData } from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { dayKey, dayLabel, ingredientState, mealOn, readinessLine, weekDays } from '../data/meals';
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

  const today = dayKey(new Date());
  const tonightIngs = tonight?.ingredients.map((ing) => ({ name: ing.name, state: ingredientState(ing, items, entries).state })) ?? [];

  return (
    <div className="screen">
      <header className="top-bar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="eyebrow">{longDate()}</span>
          <h1>{greeting()},<br />{me.display_name}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-start' }}>
          <Link to="/reminders" className="icon-btn" aria-label={reminderCount ? `Reminders, ${reminderCount} active` : 'Reminders'}>
            <Icon name="bell" size={22} />
            {reminderCount > 0 && <span aria-hidden="true" className="badge">{reminderCount}</span>}
          </Link>
          <Link to="/settings" className="icon-btn avatar-btn" aria-label="Settings and household">
            <span aria-hidden="true">{initial(me.display_name)}</span>
          </Link>
        </div>
      </header>
      <div className="scroll">
        <InstallBanner />
        <nav className="week-strip week-strip--home" aria-label="Meals this week">
          {weekDays(today).map((d) => {
            const m = mealOn(meals, d);
            return (
              <Link key={d} to={d === today ? '/meals' : `/meals?day=${d}`} className={`week-strip__day${d < today ? ' past' : ''}${d === today ? ' on' : ''}`}
                aria-current={d === today ? 'date' : undefined}
                aria-label={`${dayLabel(d, { weekday: 'long', day: 'numeric' })}: ${m ? m.title : 'nothing planned'}`}>
                <span>{dayLabel(d, { weekday: 'short' })}</span>
                <b>{dayLabel(d, { day: 'numeric' })}</b>
                <i aria-hidden="true" className={m ? (m.status === 'done' ? 'dot done' : 'dot') : 'dot none'} />
              </Link>
            );
          })}
        </nav>

        <div className="bento">
          <Link to="/meals" className="card primary bento__tonight">
            <span className="open-arrow" aria-hidden="true"><Icon name="arrow" size={20} /></span>
            <span className="bento__label">Tonight</span>
            <span className="bento__title">{tonight ? tonight.title : 'Nothing planned yet'}</span>
            {tonightIngs.length > 0 && (
              <span className="bento__ings">
                {tonightIngs.slice(0, 4).map((ing, i) => (
                  <span key={i} className={ing.state === 'missing' ? 'missing' : undefined}>
                    {ing.state === 'pantry' ? '✓ ' : ''}{ing.name}
                  </span>
                ))}
                {tonightIngs.length > 4 && <span>+{tonightIngs.length - 4}</span>}
              </span>
            )}
            <span className="bento__foot">
              {tonight ? (tonight.status === 'done' ? 'Cooked' : readinessLine(tonight, items, entries)) : 'Tap to plan tonight\'s meal'}
            </span>
          </Link>
          <div className="bento__stack">
            <Link to="/reminders" className="card warning bento__tile">
              <span className="bento__label">Expiring soon</span>
              <span className="big-num">{expiring.length}</span>
              <span className="bento__foot">{expiringLine(expiring)}</span>
            </Link>
            <Link to="/reminders" className="card error bento__tile">
              <span className="bento__label">Running low</span>
              <span className="big-num">{low.length}</span>
              <span className="bento__foot">{low.length ? names(low.map((i) => i.name)) : 'All stocked'}</span>
            </Link>
          </div>
        </div>

        <Link to="/list" className="card">
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="muted" style={{ fontSize: 13 }}>This week's grocery run</span>
              <span className="money">{peso(week.inCart)} <small>of {peso(week.estimate)}</small></span>
            </span>
            <span className="pill-tag">{week.checked} of {week.total}</span>
          </span>
          <span role="progressbar" aria-label="Grocery run progress" aria-valuenow={week.percent} aria-valuemin={0} aria-valuemax={100} className="progress">
            <span style={{ width: `${week.percent}%` }} />
          </span>
        </Link>

        <Link to="/budget" className="card dark">
          <span className="open-arrow" aria-hidden="true"><Icon name="arrow" size={20} /></span>
          <span className="muted" style={{ fontSize: 13 }}>{monthName} budget · food + household</span>
          <span className="money">{peso(budget.planned)} <small>planned of {peso(budget.budget)}</small></span>
          <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`pill-tag ${budget.over > 0 ? 'pill-tag--over' : 'pill-tag--ok'}`}>
              {budget.over > 0 ? `${peso(budget.over)} over` : `${peso(-budget.over)} left`}
            </span>
            {lastSnacks && lastSnacks.total > 0 && (
              <span className="muted" style={{ fontSize: 13 }}>Snacks were {peso(lastSnacks.total)} last month</span>
            )}
          </span>
        </Link>

        <h2 className="section-title">Quick actions</h2>
        <div className="quick-actions">
          <Link to="/scan?mode=receipt" className="quick-action"><span className="tile"><Icon name="receipt" size={24} /></span>Scan receipt</Link>
          <Link to="/list?add=" className="quick-action"><span className="tile"><Icon name="plus" size={24} /></span>Add item</Link>
          <Link to="/meals" className="quick-action"><span className="tile"><Icon name="meals" size={24} /></span>Meals</Link>
          <Link to="/pantry?tab=Household" className="quick-action"><span className="tile"><Icon name="household" size={24} /></span>Household</Link>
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
