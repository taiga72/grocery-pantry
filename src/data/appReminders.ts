/**
 * The iPhone app's own daily reminders: the same digest the server sends (buildDigest), worked out for each of
 * the next few days from the data on the phone. Pure; src/lib/appReminders.ts hands the result to iOS.
 */
import { buildDigest, sendHour } from './digest';
import type { NotificationSettings } from './pantry';
import type { Item, ListEntry, Meal } from './types';

export interface PlannedReminder {
  /** 1 = today, 2 = tomorrow, … */
  id: number;
  at: Date;
  title: string;
  body: string;
  url: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** How many days ahead the phone schedules. Each day's reminder has id 1..APP_REMINDER_DAYS. */
export const APP_REMINDER_DAYS = 7;

/** Up to `days` reminders at the chosen hour, in the phone's local time; none for a day with nothing to say. */
export function planAppReminders(
  input: { items: Item[]; entries: ListEntry[]; meals: Meal[]; settings: NotificationSettings },
  now: Date,
  days = APP_REMINDER_DAYS,
): PlannedReminder[] {
  const hour = sendHour(input.settings);
  const plan: PlannedReminder[] = [];
  for (let i = 0; i < days; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour);
    if (at.getTime() <= now.getTime()) continue;
    const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
    const digest = buildDigest(input, { day, hour, weekday: at.getDay() });
    if (digest) plan.push({ id: i + 1, at, ...digest });
  }
  return plan;
}
