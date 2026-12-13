/**
 * Daily reminders inside the iPhone app. Web push doesn't run there, so the app hands iOS the next 7 days of
 * reminders itself (planned by src/data/appReminders.ts) and plans again whenever it opens or the data changes.
 * Nothing goes through a server: they're as fresh as the last time Kusina was open.
 */
import { LocalNotifications, type LocalNotificationsPlugin } from '@capacitor/local-notifications';
import { APP_REMINDER_DAYS, type PlannedReminder } from '../data/appReminders';
import { isNativeApp } from './nativeAuth';

export type NotificationsPlugin = Pick<LocalNotificationsPlugin, 'getPending' | 'cancel' | 'schedule'>;
export type AppReminderState = 'on' | 'off' | 'denied';

/** On this phone only, like a browser's notification sign-up. */
const ON_KEY = 'kusina:app-reminders';
export const CHANGED = 'kusina:app-reminders-changed';
const DAY_IDS = Array.from({ length: APP_REMINDER_DAYS }, (_, i) => i + 1);
const TEST_ID = 99;

export const readOn = () => { try { return localStorage.getItem(ON_KEY) === '1'; } catch { return false; } };
const writeOn = (on: boolean) => {
  try { localStorage.setItem(ON_KEY, on ? '1' : '0'); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(CHANGED));
};

/** Cancels the daily reminders still pending (never the test), then schedules `plan`. */
export async function replaceReminders(plugin: NotificationsPlugin, plan: PlannedReminder[]): Promise<void> {
  const { notifications } = await plugin.getPending();
  const old = notifications.filter((n) => DAY_IDS.includes(n.id)).map((n) => ({ id: n.id }));
  if (old.length) await plugin.cancel({ notifications: old });
  if (plan.length) {
    await plugin.schedule({
      notifications: plan.map((r) => ({ id: r.id, title: r.title, body: r.body, extra: { url: r.url }, schedule: { at: r.at, allowWhileIdle: true } })),
    });
  }
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Replaces the scheduled reminders one run at a time. `plan` is worked out when this run's turn comes, so a
 * clear (sign-out, Turn off) queued after a reschedule always has the last word.
 */
export function replaceInOrder(plugin: NotificationsPlugin, plan: () => PlannedReminder[]): Promise<void> {
  const run = queue.then(() => replaceReminders(plugin, plan()));
  queue = run.catch(() => undefined);
  return run;
}

export async function appReminderState(): Promise<AppReminderState> {
  const { display } = await LocalNotifications.checkPermissions();
  if (display === 'denied') return 'denied';
  return display === 'granted' && readOn() ? 'on' : 'off';
}

/** Asks iOS for permission (once), then turns reminders on for this phone. */
export async function turnOnAppReminders(): Promise<void> {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== 'granted') throw new Error('Notifications are off for Kusina. Turn them on in Settings → Notifications → Kusina.');
  writeOn(true);
}

export async function turnOffAppReminders(): Promise<void> {
  writeOn(false);
  await clearAppReminders();
}

/** Removes the daily reminders, e.g. on sign-out, so a signed-out phone gets nothing. */
export async function clearAppReminders(): Promise<void> {
  if (!isNativeApp()) return;
  await replaceInOrder(LocalNotifications, () => []);
}

export async function sendAppTest(time: string): Promise<void> {
  await LocalNotifications.schedule({
    notifications: [{ id: TEST_ID, title: 'Kusina', body: `Reminders are on. You'll get them at ${time}.`, extra: { url: '/reminders' }, schedule: { at: new Date(Date.now() + 5000) } }],
  });
}
