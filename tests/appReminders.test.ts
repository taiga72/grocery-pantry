import { describe, expect, it } from 'vitest';
import { planAppReminders } from '../src/data/appReminders';
import { DEFAULT_NOTIFICATIONS, type NotificationSettings } from '../src/data/pantry';
import type { Item, ListEntry, Meal } from '../src/data/types';

// Same fixture shapes as src/data/digest.test.ts. Dates use local constructors, so any time zone works.
const item = (p: Partial<Item>): Item => ({
  id: p.name ?? 'x', household_id: 'h', name: 'x', category_id: null, location_id: 'Fridge', section: null,
  default_qty: null, unit: null, qty_note: null, est_price: null, repeat_list: null, track_stock: true,
  stock_qty: 1, stock_unit: null, stock_note: null, min_qty: null, notify_low: false, auto_add_when_low: false,
  best_before: null, remind_days_before: null, last_price: null, last_bought_at: null, barcode: null, archived: false, ...p,
});
const entry = (p: Partial<ListEntry>): ListEntry => ({
  id: 'e', household_id: 'h', list: 'weekly', item_id: null, name: 'x', category_id: null, qty: null, unit: null,
  qty_note: null, est_price: null, checked_at: null, checked_by: null, sort: 0, ...p,
});
const meal = (date: string, title: string) => ({ date, title, status: 'planned' } as Meal);
const off: NotificationSettings = { ...DEFAULT_NOTIFICATIONS, expiry: false, lowStock: false, dailySummary: false, shoppingDay: false };
const mondayMorning = new Date(2026, 11, 14, 8); // Mon 14 Dec 2026, 8 AM

describe('planAppReminders', () => {
  it('schedules a planned dinner on its own day at the chosen hour, and nothing on empty days', () => {
    const plan = planAppReminders({ items: [], entries: [], meals: [meal('2026-12-15', 'Adobo')], settings: { ...off, dailySummary: true } }, mondayMorning);
    expect(plan).toEqual([{ id: 2, at: new Date(2026, 11, 15, 9), title: 'Tonight: Adobo', body: '', url: '/meals' }]);
  });
  it('skips today once its hour has passed', () => {
    const settings = { ...off, dailySummary: true };
    const meals = [meal('2026-12-14', 'Sinigang')];
    expect(planAppReminders({ items: [], entries: [], meals, settings }, mondayMorning)).toHaveLength(1);
    expect(planAppReminders({ items: [], entries: [], meals, settings }, new Date(2026, 11, 14, 10))).toEqual([]);
  });
  it('schedules nothing when every switch is off', () => {
    expect(planAppReminders({ items: [item({ name: 'Rice', stock_qty: 0 })], entries: [], meals: [meal('2026-12-14', 'X')], settings: off }, mondayMorning)).toEqual([]);
  });
  it('never more than 7 days, with ids 1 to 7 by day', () => {
    const plan = planAppReminders({ items: [item({ name: 'Rice', stock_qty: 0 })], entries: [], meals: [], settings: { ...off, lowStock: true } }, mondayMorning);
    expect(plan.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(plan[6].at).toEqual(new Date(2026, 11, 20, 9));
  });
  it('nudges only on shopping day, with the list count', () => {
    const plan = planAppReminders({ items: [], entries: [entry({ name: 'Bananas' })], meals: [], settings: { ...off, shoppingDay: true, shoppingWeekday: 6 } }, mondayMorning);
    expect(plan).toEqual([{ id: 6, at: new Date(2026, 11, 19, 9), title: 'Shopping day: 1 item on your list', body: '', url: '/list' }]);
  });
  it('works out expiry for each day, not just today', () => {
    const plan = planAppReminders({ items: [item({ name: 'Milk', best_before: '2026-12-17' })], entries: [], meals: [], settings: { ...off, expiry: true, expiryDaysBefore: 2 } }, mondayMorning);
    expect(plan[0]).toMatchObject({ id: 2, at: new Date(2026, 11, 15, 9), title: 'Milk expires soon' });
    expect(plan.find((p) => p.id === 4)?.title).toBe('Milk expires today');
  });
  it('uses the chosen hour', () => {
    const plan = planAppReminders({ items: [], entries: [], meals: [meal('2026-12-15', 'Adobo')], settings: { ...off, dailySummary: true, dailySummaryTime: '17:00' } }, mondayMorning);
    expect(plan[0].at).toEqual(new Date(2026, 11, 15, 17));
  });
});
