import { describe, expect, it } from 'vitest';
import { buildDigest, localNow, sendHour } from './digest';
import { DEFAULT_NOTIFICATIONS } from './pantry';
import type { Item, ListEntry, Meal } from './types';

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
const fri = { day: '2026-12-11', hour: 9, weekday: 5 };

describe('localNow', () => {
  it('uses the household time zone', () => {
    expect(localNow(new Date('2026-12-11T01:30:00Z'), 'Asia/Manila')).toEqual({ day: '2026-12-11', hour: 9, weekday: 5 });
    expect(localNow(new Date('2026-12-11T17:00:00Z'), 'Asia/Manila')).toEqual({ day: '2026-12-12', hour: 1, weekday: 6 });
    expect(localNow(new Date('2026-12-11T16:00:00Z'), 'Asia/Manila').hour).toBe(0);
  });
  it('reads the send hour', () => {
    expect(sendHour({ dailySummaryTime: '07:00' })).toBe(7);
    expect(sendHour({ dailySummaryTime: 'x' })).toBe(9);
  });
});

describe('buildDigest', () => {
  const items = [
    item({ name: 'Milk', best_before: '2026-12-11' }),
    item({ name: 'Chicken', best_before: '2026-12-13' }),
    item({ name: 'Rice', stock_qty: 0 }),
    item({ name: 'Eggs', stock_qty: 0 }),
  ];
  const entries = [entry({ item_id: 'Eggs', name: 'Eggs' }), entry({ name: 'Bananas' })];
  const meals = [{ date: '2026-12-11', title: 'Chicken curry', status: 'planned' } as Meal];

  it('leads with what expires today, then the rest', () => {
    const d = buildDigest({ items, entries, meals, settings: DEFAULT_NOTIFICATIONS }, fri)!;
    expect(d.title).toBe('Milk expires today');
    expect(d.body).toBe('Chicken expires soon. Rice is running low. Tonight: Chicken curry.');
    expect(d.url).toBe('/reminders');
  });
  it('adds the shopping day nudge on that day', () => {
    const d = buildDigest({ items: [], entries, meals: [], settings: { ...DEFAULT_NOTIFICATIONS, shoppingDay: true, shoppingWeekday: 5 } }, fri)!;
    expect(d).toEqual({ title: 'Shopping day: 2 items on your list', body: '', url: '/list' });
  });
  it('says nothing when there is nothing to say or it is all switched off', () => {
    expect(buildDigest({ items: [], entries: [], meals: [], settings: DEFAULT_NOTIFICATIONS }, fri)).toBeNull();
    expect(buildDigest({ items, entries, meals, settings: { ...DEFAULT_NOTIFICATIONS, expiry: false, lowStock: false, dailySummary: false } }, fri)).toBeNull();
  });
});
