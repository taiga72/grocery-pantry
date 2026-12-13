import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { notificationSettings } from '../../data/pantry';
import { appReminderState, sendAppTest, turnOffAppReminders, turnOnAppReminders, type AppReminderState } from '../../lib/appReminders';
import { errorText } from '../../lib/errors';

const STATUS: Record<AppReminderState, string> = {
  on: 'On. Planned for the next 7 days each time you open Kusina.',
  off: 'Off. Turn on to get a reminder once a day.',
  denied: 'Blocked in your phone settings.',
};

/** "Notifications on this phone" inside the iPhone app: reminders the phone schedules itself. */
export function AppNotifications() {
  const { household } = useReadyHousehold();
  const snack = useSnackbar();
  const [state, setState] = useState<AppReminderState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const time = formatTime(notificationSettings(household).dailySummaryTime);

  // Checked again on coming back to Kusina, e.g. after allowing notifications in Settings.
  useEffect(() => {
    let live = true;
    const read = () => appReminderState().then((s) => live && setState(s)).catch(() => live && setState('off'));
    const back = () => { if (document.visibilityState === 'visible') void read(); };
    void read();
    document.addEventListener('visibilitychange', back);
    return () => { live = false; document.removeEventListener('visibilitychange', back); };
  }, []);

  async function run(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      if (msg) snack(msg);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setState(await appReminderState().catch(() => 'off' as const));
      setBusy(false);
    }
  }

  if (!state) return null;
  return (
    <section className="card push-card" aria-label="Notifications on this phone">
      <span className="push-card__head">
        <span aria-hidden="true" className="notify-preview__icon"><Icon name="bell" size={20} /></span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1 }}>
          <b style={{ fontWeight: 500 }}>Notifications on this phone</b>
          <span className="muted" style={{ fontSize: 14 }}>{STATUS[state]}</span>
        </span>
      </span>
      {state === 'denied' && (
        <p className="sheet-note" style={{ margin: 0 }}>Open Settings → Notifications → Kusina and turn on Allow Notifications.</p>
      )}
      {error && <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p>}
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {state === 'off' && (
          <button className="btn filled" disabled={busy} onClick={() => void run(async () => { await turnOnAppReminders(); return `Notifications are on. You'll get them at ${time}.`; })}>
            {busy ? 'Turning on…' : 'Turn on'}
          </button>
        )}
        {state === 'on' && (
          <>
            <button className="btn tonal" disabled={busy} onClick={() => void run(async () => { await sendAppTest(time); return 'A test is on its way.'; })}>Send a test</button>
            <button className="btn text" disabled={busy} onClick={() => void run(async () => { await turnOffAppReminders(); return 'Notifications are off on this phone.'; })}>Turn off</button>
          </>
        )}
      </span>
    </section>
  );
}

function formatTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
