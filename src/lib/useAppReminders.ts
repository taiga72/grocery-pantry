import { LocalNotifications } from '@capacitor/local-notifications';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { planAppReminders } from '../data/appReminders';
import { useHousehold } from '../data/HouseholdContext';
import { notificationSettings } from '../data/pantry';
import { CHANGED, readOn, replaceInOrder } from './appReminders';
import { isNativeApp } from './nativeAuth';

/** In the signed-in app: keeps the next 7 days scheduled, and opens the right screen when one is tapped. */
export function useAppReminders(): void {
  const { household, items, entries, meals } = useHousehold();
  const navigate = useNavigate();
  const [on, setOn] = useState(readOn);
  // Coming back to Kusina moves the 7 days forward, even when nothing else changed.
  const [opened, setOpened] = useState(0);

  // The tap listener is added once; navigate changes with every screen, so it's read through a ref.
  const go = useRef(navigate);
  go.current = navigate;
  useEffect(() => {
    if (!isNativeApp()) return;
    const changed = () => setOn(readOn());
    const back = () => { if (document.visibilityState === 'visible') setOpened((n) => n + 1); };
    window.addEventListener(CHANGED, changed);
    document.addEventListener('visibilitychange', back);
    const tapped = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const url = (notification.extra as { url?: string } | undefined)?.url;
      if (url) go.current(url);
    });
    return () => {
      window.removeEventListener(CHANGED, changed);
      document.removeEventListener('visibilitychange', back);
      void tapped.then((h) => h.remove());
    };
  }, []);

  useEffect(() => {
    if (!isNativeApp() || !household) return;
    // A moment after the last change, so ticking off several list items doesn't reschedule each time.
    const timer = window.setTimeout(() => {
      // On/off is read when the run starts, so a Turn off in between always wins.
      const plan = () => (readOn() ? planAppReminders({ items, entries, meals, settings: notificationSettings(household) }, new Date()) : []);
      replaceInOrder(LocalNotifications, plan).catch((e) => console.warn('Reminders not scheduled:', e));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [on, opened, household, items, entries, meals]);
}
