/**
 * The once-a-day phone notification: what expires, what's low, shopping day and tonight's meal.
 * Pure, so the server (api/push.ts) and tests share it. Only imports types and pure helpers.
 */
import { expiringSoon, pendingEntry, runningLow, type NotificationSettings } from './pantry.js';
import type { Item, ListEntry, Meal } from './types';

export interface Digest {
  title: string;
  body: string;
  url: string;
}

export interface LocalNow {
  /** YYYY-MM-DD in the household's time zone */
  day: string;
  hour: number;
  /** 0 = Sunday */
  weekday: number;
}

/** Date parts of `at` in a time zone, e.g. Asia/Manila. */
export function localNow(at: Date, timeZone: string): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24, weekday };
}

/** The hour the daily notification goes out, from "09:00". */
export function sendHour(n: Pick<NotificationSettings, 'dailySummaryTime'>): number {
  const h = parseInt((n.dailySummaryTime ?? '09:00').split(':')[0], 10);
  return Number.isFinite(h) && h >= 0 && h < 24 ? h : 9;
}

function names(list: string[], max = 3): string {
  if (list.length <= 1) return list[0] ?? '';
  if (list.length <= max) return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
}

export function buildDigest(
  input: { items: Item[]; entries: ListEntry[]; meals: Meal[]; settings: NotificationSettings },
  now: LocalNow,
): Digest | null {
  const { items, entries, meals, settings: n } = input;
  const [y, m, d] = now.day.split('-').map(Number);
  const today = new Date(y, m - 1, d);
  const lines: { text: string; url: string }[] = [];

  const expiring = n.expiry ? expiringSoon(items, n.expiryDaysBefore, today) : [];
  const gone = expiring.filter((e) => e.days <= 0).map((e) => e.item.name);
  const soon = expiring.filter((e) => e.days > 0).map((e) => e.item.name);
  if (gone.length) lines.push({ text: `${names(gone)} ${gone.length === 1 ? 'expires' : 'expire'} today`, url: '/reminders' });
  if (soon.length) lines.push({ text: `${names(soon)} ${soon.length === 1 ? 'expires' : 'expire'} soon`, url: '/reminders' });

  const pending = entries.filter((e) => !e.checked_at);
  if (n.shoppingDay && now.weekday === n.shoppingWeekday && pending.length) {
    lines.push({ text: `Shopping day: ${pending.length} item${pending.length === 1 ? '' : 's'} on your list`, url: '/list' });
  }

  if (n.lowStock) {
    const low = runningLow(items).filter((i) => !pendingEntry(entries, i.id)).map((i) => i.name);
    if (low.length) lines.push({ text: `${names(low)} ${low.length === 1 ? 'is' : 'are'} running low`, url: '/reminders' });
  }

  if (n.dailySummary) {
    const tonight = meals.filter((x) => x.date === now.day && x.status !== 'skipped')[0];
    if (tonight) lines.push({ text: `Tonight: ${tonight.title}`, url: '/meals' });
  }

  if (!lines.length) return null;
  const [first, ...rest] = lines;
  return { title: first.text, body: rest.map((l) => `${l.text}.`).join(' '), url: first.url };
}
