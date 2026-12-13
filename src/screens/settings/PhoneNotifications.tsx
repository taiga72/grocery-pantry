import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { isIOS, pushState, sendTest, turnOff, turnOn, type PushState } from '../../lib/push';
import { isNativeApp } from '../../lib/nativeAuth';
import { supabase } from '../../lib/supabase';
import { errorText } from '../../lib/errors';

/** "Notifications on this phone": turn on / off, send a test, or how to get there on iPhone. */
export function PhoneNotifications() {
  const { household, me } = useReadyHousehold();
  const snack = useSnackbar();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    pushState().then((s) => live && setState(s)).catch(() => live && setState('unsupported'));
    return () => {
      live = false;
    };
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
      setState(await pushState().catch(() => 'unsupported' as const));
      setBusy(false);
    }
  }

  async function on() {
    await turnOn(household.id, me.user_id);
    // Send times follow this phone's time zone.
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== household.timezone) await supabase?.from('households').update({ timezone: tz }).eq('id', household.id);
    const sent = await sendTest().catch(() => 0);
    return sent ? 'Notifications are on. A test is on its way.' : 'Notifications are on.';
  }

  if (isNativeApp()) {
    // Web push doesn't run inside the iPhone app.
    return (
      <section className="card push-card" aria-label="Notifications on this phone">
        <span className="push-card__head">
          <span aria-hidden="true" className="notify-preview__icon"><Icon name="bell" size={20} /></span>
          <span className="muted" style={{ fontSize: 14, flex: 1 }}>Reminders aren't available in the iPhone app yet.</span>
        </span>
      </section>
    );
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

      {state === 'needs-install' && (
        <ol className="install-steps">
          <li>Tap the <b>Share</b> button <span aria-hidden="true">(the square with an arrow)</span> in Safari.</li>
          <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>Kusina</b> from your Home Screen and come back here.</li>
        </ol>
      )}
      {state === 'blocked' && (
        <p className="sheet-note" style={{ margin: 0 }}>
          {isIOS() ? 'Open Settings → Notifications → Kusina and turn on Allow Notifications.' : "Allow notifications for this site in your browser's settings, then come back."}
        </p>
      )}
      {error && <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p>}

      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {state === 'off' && <button className="btn filled" disabled={busy} onClick={() => void run(on)}>{busy ? 'Turning on…' : 'Turn on'}</button>}
        {state === 'on' && (
          <>
            <button className="btn tonal" disabled={busy} onClick={() => void run(async () => { const n = await sendTest(); return n ? 'Test sent.' : 'Nothing was sent. Try turning notifications off and on.'; })}>Send a test</button>
            <button className="btn text" disabled={busy} onClick={() => void run(async () => { await turnOff(); return 'Notifications are off on this phone.'; })}>Turn off</button>
          </>
        )}
      </span>
    </section>
  );
}

const STATUS: Record<PushState, string> = {
  on: 'On. Each phone that turns this on gets its own.',
  off: 'Off. Turn on to get a reminder once a day.',
  blocked: 'Blocked in your phone settings.',
  'needs-install': 'On iPhone, add Kusina to your Home Screen first (iOS 16.4 or newer).',
  unsupported: "This browser can't show notifications. Reminders still show here and on Home.",
};
