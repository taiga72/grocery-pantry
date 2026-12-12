import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { linesIn, periodRange, previousMonth, snackSpend, useSpendingData } from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { addDays, dayKey, dayLabel, ingredientState, mealOn, readinessLine } from '../data/meals';
import { expiringSoon, notificationSettings, runningLow, type Expiring } from '../data/pantry';
import { plannedMonthly } from '../data/selectors';
import { greeting, initial, longDate, peso } from '../lib/format';
import { isIOS, isStandalone } from '../lib/push';

export function Home() {
  const { me, household, entries, items, meals } = useReadyHousehold();
  const today = dayKey(new Date());
  const tonight = mealOn(meals, today);
  const upcoming = [1, 2, 3].map((n) => addDays(today, n)).map((day) => ({ day, meal: mealOn(meals, day) }));
  const spending = useSpendingData();
  // Same numbers as the Budget snack card: this month, or last month while this one has none yet.
  const thisSnacks = spending.data ? snackSpend(spending.data.receipts, spending.data.lines, periodRange('month')) : null;
  const lastSnacks = spending.data && !thisSnacks?.total ? snackSpend(spending.data.receipts, spending.data.lines, previousMonth()) : null;
  const budget = plannedMonthly(entries, household);
  const monthSpent = spending.data ? Math.round(linesIn(spending.data, periodRange('month')).receipts.reduce((s, r) => s + Number(r.total ?? 0), 0)) : null;
  const limit = budget.budget;
  const monthName = new Date().toLocaleDateString('en-US', { month: 'long' });

  const n = notificationSettings(household);
  const expiring = expiringSoon(items, n.expiryDaysBefore);
  const low = runningLow(items);
  const toBuy = entries.filter((e) => !e.checked_at).length;

  const tonightIngs = tonight?.ingredients.map((ing) => ({ name: ing.name, state: ingredientState(ing, items, entries).state })) ?? [];

  return (
    <div className="screen">
      <header className="top-bar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="eyebrow">{longDate()}</span>
          <h1>{greeting()},<br />{me.display_name}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-start' }}>
          <Link to="/list" className="icon-btn" aria-label={toBuy ? `Shopping list, ${toBuy} to buy` : 'Shopping list'}>
            <Icon name="cart" size={22} />
            {toBuy > 0 && <span aria-hidden="true" className="badge">{toBuy}</span>}
          </Link>
          <Link to="/settings" className="icon-btn avatar-btn" aria-label="Settings and household">
            <span aria-hidden="true">{initial(me.display_name)}</span>
          </Link>
        </div>
      </header>
      <div className="scroll">
        <InstallBanner />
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

        {upcoming.some((u) => u.meal) && (
          <section className="card coming-up" aria-labelledby="coming-up-title">
            <span id="coming-up-title" className="muted" style={{ fontSize: 13 }}>Coming up</span>
            {upcoming.map(({ day, meal: m }) => (
              <Link key={day} to={`/meals?day=${day}`} className="coming-up__row">
                <span className="coming-up__day">{day === addDays(today, 1) ? 'Tomorrow' : dayLabel(day, { weekday: 'short', day: 'numeric' })}</span>
                <span className={m ? undefined : 'muted'}>{m ? m.title : 'Nothing planned'}</span>
              </Link>
            ))}
          </section>
        )}

        <Link to="/budget" className="card dark">
          <span className="open-arrow" aria-hidden="true"><Icon name="arrow" size={20} /></span>
          <span className="muted" style={{ fontSize: 13 }}>Spent in {monthName} · food + household</span>
          <span className="money">{monthSpent == null ? '…' : peso(monthSpent)} <small>of {peso(limit)} limit</small></span>
          <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {monthSpent != null && (
              <span className={`pill-tag ${monthSpent > limit ? 'pill-tag--over' : 'pill-tag--ok'}`}>
                {monthSpent > limit ? `${peso(monthSpent - limit)} over` : `${peso(limit - monthSpent)} left`}
              </span>
            )}
            {thisSnacks && thisSnacks.total > 0 ? (
              <span className="muted" style={{ fontSize: 13 }}>Snacks {peso(thisSnacks.total)} so far</span>
            ) : lastSnacks && lastSnacks.total > 0 ? (
              <span className="muted" style={{ fontSize: 13 }}>Snacks were {peso(lastSnacks.total)} last month</span>
            ) : null}
          </span>
        </Link>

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
