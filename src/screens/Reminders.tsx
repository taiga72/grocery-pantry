import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { SubScreenBar } from '../components/SubScreenBar';
import { Switch } from '../components/Switch';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { buildDigest, localNow } from '../data/digest';
import { notificationSettings, type NotificationSettings } from '../data/pantry';
import { PhoneNotifications } from './settings/PhoneNotifications';

const HOURS = Array.from({ length: 17 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`); // 6 AM to 10 PM
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function Reminders() {
  const { household, meals, items, entries } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const n = notificationSettings(household);
  // What today's notification would say, from the same code the server uses.
  const today = buildDigest({ items, entries, meals, settings: n }, localNow(new Date(), 'Asia/Manila'));

  async function setPref(patch: Partial<NotificationSettings>) {
    await actions.updateNotifications(patch).catch(() => snack("Couldn't save that setting"));
  }

  return (
    <div className="screen">
      <SubScreenBar title="Reminders" />
      <div className="scroll" style={{ paddingTop: 0, gap: 16 }}>
        <section className="notify-preview" aria-label="Today's summary">
          <span aria-hidden="true" className="notify-preview__icon"><Icon name="bell" size={20} /></span>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>Kusina · {formatTime(n.dailySummaryTime)}</span>
            <span style={{ fontSize: 15, fontWeight: 500 }}>{today ? today.title : 'Nothing to tell you today'}</span>
            {today?.body && <span className="muted" style={{ fontSize: 14 }}>{today.body}</span>}
          </span>
        </section>

        <h2 className="section-title" style={{ margin: '4px 0 0 8px' }}>Notify me</h2>
        <PhoneNotifications />
        <section className="white-card" style={{ padding: '0 16px' }}>
          <label className="ofield" style={{ margin: '16px 0 8px' }}><span style={{ background: 'var(--paper)' }}>Send at</span>
            <select value={n.dailySummaryTime} onChange={(e) => void setPref({ dailySummaryTime: e.target.value })}>
              {HOURS.map((h) => <option key={h} value={h}>{formatTime(h)}</option>)}
            </select>
          </label>
          <Switch label="Tonight's meal" supporting="What's planned for dinner" checked={n.dailySummary} onChange={(v) => void setPref({ dailySummary: v })} />
          <Switch label="Use soon" supporting="Pantry items close to their date" checked={n.expiry} onChange={(v) => void setPref({ expiry: v })} />
          <Switch label="Running low" supporting="Low items not on your list yet" checked={n.lowStock} onChange={(v) => void setPref({ lowStock: v })} />
          <Switch label="Shopping day nudge" supporting={`On ${WEEKDAYS[n.shoppingWeekday]}s, with your list count`} checked={n.shoppingDay} onChange={(v) => void setPref({ shoppingDay: v })} />
          {n.shoppingDay && (
            <label className="ofield" style={{ margin: '4px 0 12px' }}><span style={{ background: 'var(--paper)' }}>Shopping day</span>
              <select value={n.shoppingWeekday} onChange={(e) => void setPref({ shoppingWeekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </label>
          )}
        </section>
        <p className="muted" style={{ fontSize: 12, padding: '0 8px' }}>One notification a day at {formatTime(n.dailySummaryTime)}, only when there's something to say.</p>
      </div>
    </div>
  );
}

function formatTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

