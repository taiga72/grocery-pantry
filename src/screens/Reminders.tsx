import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { SubScreenBar } from '../components/SubScreenBar';
import { Switch } from '../components/Switch';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { dueLabel, expiringSoon, kindLabel, notificationSettings, pendingEntry, runningLow, type Expiring, type NotificationSettings } from '../data/pantry';
import { LIST_LABELS, type Item, type ListEntry } from '../data/types';
import { formatQty } from '../lib/format';
import { stockText } from './pantry/stockText';
import { PhoneNotifications } from './settings/PhoneNotifications';

const HOURS = Array.from({ length: 17 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`); // 6 AM to 10 PM
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function Reminders() {
  const { items, entries, locations, categories, household } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const n = notificationSettings(household);
  const expiring = expiringSoon(items, n.expiryDaysBefore);
  const low = runningLow(items);
  const notOnList = low.filter((i) => !pendingEntry(entries, i.id));
  const where = (i: Item) => locations.find((l) => l.id === i.location_id)?.name;

  async function add(i: Item) {
    try {
      const e = await actions.addItemToList(i);
      if (e) snack(`Added ${i.name} to ${LIST_LABELS[e.list]}`, { action: { label: 'Undo', onClick: () => void actions.removeEntry(e) } });
    } catch {
      snack(`Couldn't add ${i.name}`);
    }
  }

  async function addAll() {
    const added: ListEntry[] = [];
    for (const i of notOnList) {
      try {
        const e = await actions.addItemToList(i);
        if (e) added.push(e);
      } catch { /* keep going; report count below */ }
    }
    snack(`Added ${added.length} item${added.length === 1 ? '' : 's'} to your lists`, {
      action: added.length ? { label: 'Undo', onClick: () => added.forEach((e) => void actions.removeEntry(e)) } : undefined,
    });
  }

  async function setPref(patch: Partial<NotificationSettings>) {
    await actions.updateNotifications(patch).catch(() => snack("Couldn't save that setting"));
  }

  return (
    <div className="screen">
      <SubScreenBar title="Reminders" />
      <div className="scroll" style={{ paddingTop: 0, gap: 16, paddingBottom: 'calc(var(--nav-height) + var(--safe-bottom) + 32px)' }}>
        <section className="notify-preview" aria-label="Today's summary">
          <span aria-hidden="true" className="notify-preview__icon"><Icon name="bell" size={20} /></span>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>Kusina · {formatTime(n.dailySummaryTime)}</span>
            <span style={{ fontSize: 15, fontWeight: 500 }}>{summaryTitle(expiring, low)}</span>
            {summaryBody(expiring, low) && <span className="muted" style={{ fontSize: 14 }}>{summaryBody(expiring, low)}</span>}
          </span>
        </section>

        <h2 className="section-title" style={{ margin: '4px 0 0 8px' }}><span className="title-dot title-dot--butter" aria-hidden="true" />Expiring soon</h2>
        {expiring.length ? (
          <section className="white-card">
            {expiring.map(({ item, days }) => (
              <div key={item.id} className="rrow">
                <Link to={`/pantry/item/${item.id}`} className="rrow__text">
                  <span style={{ fontSize: 16 }}>{item.name}</span>
                  <span className="row__sub">{[where(item), item.stock_qty != null ? stockText(item) : null].filter(Boolean).join(' · ')}</span>
                </Link>
                <span className={`due${days <= 0 ? ' due--today' : days > 2 ? ' due--later' : ''}`}>{dueLabel(item.best_before!, days)}</span>
              </div>
            ))}
          </section>
        ) : (
          <p className="placeholder">Nothing is close to its best-before date. Add dates from an item's details in the Pantry.</p>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0 0 8px' }}>
          <h2 className="section-title" style={{ margin: 0 }}><span className="title-dot title-dot--lilac" aria-hidden="true" />Running low</h2>
          {notOnList.length > 0 && <button className="btn text" onClick={() => void addAll()}>Add all to list</button>}
        </div>
        {low.length ? (
          <section className="white-card">
            {low.map((i) => {
              const kind = kindLabel(i, categories);
              const waiting = pendingEntry(entries, i.id);
              const min = i.min_qty;
              return (
                <div key={i.id} className="rrow">
                  <Link to={`/pantry/item/${i.id}`} className="rrow__text">
                    <span className="prow__title">{i.name}<span className={`chip ${kind === 'Food' ? 'food' : 'household'}`}>{kind}</span></span>
                    <span className="row__sub">{[kind, stockText(i) + (min != null ? `, alert below ${formatQty(min)}` : '')].join(' · ')}</span>
                  </Link>
                  {waiting ? (
                    <span className="muted" style={{ fontSize: 13, flex: 'none' }}>On {LIST_LABELS[waiting.list]}</span>
                  ) : (
                    <button className="btn tonal small" onClick={() => void add(i)} aria-label={`Add ${i.name} to list`}>Add</button>
                  )}
                </div>
              );
            })}
          </section>
        ) : (
          <p className="placeholder">Nothing is running low. Set "Alert when below" on an item to get warned.</p>
        )}

        <h2 className="section-title" style={{ margin: '4px 0 0 8px' }}>Notify me</h2>
        <PhoneNotifications />
        <section className="white-card" style={{ padding: '0 16px' }}>
          <label className="ofield" style={{ margin: '16px 0 8px' }}><span style={{ background: '#fff' }}>Send at</span>
            <select value={n.dailySummaryTime} onChange={(e) => void setPref({ dailySummaryTime: e.target.value })}>
              {HOURS.map((h) => <option key={h} value={h}>{formatTime(h)}</option>)}
            </select>
          </label>
          <Switch label="Expiry alerts" supporting={`${n.expiryDaysBefore} day${n.expiryDaysBefore === 1 ? '' : 's'} before the date, and on the day`} checked={n.expiry} onChange={(v) => void setPref({ expiry: v })} />
          {n.expiry && (
            <label className="ofield" style={{ margin: '4px 0 12px' }}><span style={{ background: '#fff' }}>Default warning</span>
              <select value={n.expiryDaysBefore} onChange={(e) => void setPref({ expiryDaysBefore: Number(e.target.value) })}>
                {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'} before</option>)}
              </select>
            </label>
          )}
          <Switch label="Low stock alerts" supporting="Items below their minimum that aren't on a list yet" checked={n.lowStock} onChange={(v) => void setPref({ lowStock: v })} />
          <Switch label="Tonight's meal" supporting="What's planned for dinner" checked={n.dailySummary} onChange={(v) => void setPref({ dailySummary: v })} />
          <Switch label="Shopping day nudge" supporting={`On ${WEEKDAYS[n.shoppingWeekday]}s, with how much is on your list`} checked={n.shoppingDay} onChange={(v) => void setPref({ shoppingDay: v })} />
          {n.shoppingDay && (
            <label className="ofield" style={{ margin: '4px 0 12px' }}><span style={{ background: '#fff' }}>Shopping day</span>
              <select value={n.shoppingWeekday} onChange={(e) => void setPref({ shoppingWeekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </label>
          )}
        </section>
        <p className="muted" style={{ fontSize: 12, padding: '0 8px' }}>One notification a day at {formatTime(n.dailySummaryTime)}, only when there's something to say. Everything also shows here and on Home.</p>
      </div>
    </div>
  );
}

function formatTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function summaryTitle(expiring: Expiring[], low: Item[]): string {
  const today = expiring.filter((e) => e.days <= 0);
  if (today.length) return `${joinNames(today.map((e) => e.item.name))} ${today.length === 1 ? 'expires' : 'expire'} today`;
  if (expiring.length) return `${joinNames(expiring.slice(0, 2).map((e) => e.item.name))} ${expiring.length === 1 ? 'expires' : 'expire'} soon`;
  if (low.length) return `${joinNames(low.slice(0, 2).map((i) => i.name))} ${low.length === 1 ? 'is' : 'are'} running low`;
  return 'All good: nothing expiring or running low';
}

function summaryBody(expiring: Expiring[], low: Item[]): string {
  const parts: string[] = [];
  const later = expiring.filter((e) => e.days > 0);
  if (expiring.some((e) => e.days <= 0) && later.length) parts.push(`${joinNames(later.map((e) => e.item.name))} ${later.length === 1 ? 'expires' : 'expire'} soon.`);
  if (expiring.length && low.length) parts.push(`${joinNames(low.map((i) => i.name))} ${low.length === 1 ? 'is' : 'are'} running low.`);
  return parts.join(' ');
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
