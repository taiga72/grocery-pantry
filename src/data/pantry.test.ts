import { describe, expect, it } from 'vitest';
import { cookChanges, daysUntil, dueLabel, expiringSoon, isLow, levelOf, levelText, snapLevel, stockStep } from './pantry';
import type { Item } from './types';

const item = (p: Partial<Item>): Item => ({
  id: Math.random().toString(36), household_id: 'h', name: 'x', category_id: null, location_id: 'fridge', section: null,
  default_qty: null, unit: null, qty_note: null, est_price: null, repeat_list: null, track_stock: true,
  stock_qty: null, stock_unit: null, stock_note: null, min_qty: null, notify_low: false, auto_add_when_low: false,
  best_before: null, remind_days_before: null, last_price: null, last_bought_at: null, barcode: null, archived: false, ...p,
});
const FRI = new Date(2026, 11, 11, 10, 0); // Fri Dec 11 2026, 10 AM

describe('daysUntil / dueLabel', () => {
  it('counts calendar days', () => {
    expect(daysUntil('2026-12-11', FRI)).toBe(0);
    expect(daysUntil('2026-12-12', FRI)).toBe(1);
    expect(daysUntil('2026-12-10', FRI)).toBe(-1);
    expect(daysUntil('2027-01-01', FRI)).toBe(21);
  });
  it('labels like the mockup', () => {
    expect(dueLabel('2026-12-11', 0)).toBe('Today');
    expect(dueLabel('2026-12-13', 2)).toBe('Sun 13');
    expect(dueLabel('2026-12-09', -2)).toBe('Expired');
  });
});

describe('isLow', () => {
  it('uses the minimum', () => {
    expect(isLow(item({ stock_qty: 2, min_qty: 3 }))).toBe(true);   // tortillas: 2 left, alert below 3
    expect(isLow(item({ stock_qty: 1, min_qty: 1 }))).toBe(false);  // yogurt: 1 tub, alert below 1
    expect(isLow(item({ stock_qty: 0 }))).toBe(true);               // used it up
    expect(isLow(item({ stock_qty: 3 }))).toBe(false);
    expect(isLow(item({ stock_qty: null, min_qty: 2 }))).toBe(false); // not counted yet
    expect(isLow(item({ stock_qty: 0, track_stock: false }))).toBe(true); // has a count, so it's in the pantry
    expect(isLow(item({ stock_qty: 0, location_id: null }))).toBe(false);
  });
});

describe('expiringSoon', () => {
  it('respects remind days and sorts by date', () => {
    const list = expiringSoon([
      item({ name: 'yogurt', best_before: '2026-12-14' }),            // 3 days, default 2 → not yet
      item({ name: 'rice', best_before: '2026-12-11' }),              // today
      item({ name: 'pechay', best_before: '2026-12-13' }),            // 2 days
      item({ name: 'cheese', best_before: '2026-12-20', remind_days_before: 10 }),
      item({ name: 'gone', best_before: '2026-12-11', stock_qty: 0 }),
    ], 2, FRI);
    expect(list.map((x) => x.item.name)).toEqual(['rice', 'pechay', 'cheese']);
  });
});

describe('stockStep', () => {
  it('fits the unit', () => {
    expect(stockStep('g')).toBe(100);
    expect(stockStep('kg')).toBe(0.5);
    expect(stockStep('tubs')).toBe(1);
  });
});

describe('needsCategory', () => {
  it('lists items with no category or a removed one', async () => {
    const { needsCategory } = await import('./pantry');
    const cats = [{ id: 'veg', archived: false }, { id: 'old', archived: true }] as never[];
    const it = (name: string, category_id: string | null, archived = false) => ({ name, category_id, archived }) as never;
    const out = needsCategory([it('Tofu', null), it('Carrots', 'veg'), it('Ham', 'old'), it('Gone', null, true)], cats);
    expect(out.map((i: { name: string }) => i.name)).toEqual(['Ham', 'Tofu']);
  });
});

describe('cookChanges', () => {
  it('takes one portion of each counted, linked item and puts it back', async () => {
    const { cookChanges } = await import('./pantry');
    const mk = (id: string, stock_qty: number | null, stock_unit: string | null) => ({ id, name: id, stock_qty, stock_unit, stock_note: null, archived: false }) as never;
    const items = [mk('chicken', 1, 'kg'), mk('cabbage', 1, 'pc'), mk('garlic', null, null), mk('eggs', 0, 'pcs')];
    const used = cookChanges(['chicken', 'cabbage', 'garlic', 'eggs', null, 'chicken'], items, -1);
    expect(used.map((c) => [c.item.id, c.qty, c.used])).toEqual([['chicken', 0.75, 0.25], ['cabbage', 0, 1]]);
    const back = cookChanges(['chicken'], [mk('chicken', 0.75, 'kg')], 1);
    expect(back.map((c) => c.qty)).toEqual([1]);
  });
});

describe('levels', () => {
  it('reads levels and older counts', () => {
    expect(levelOf(item({ stock_qty: 75, stock_unit: '%' }))).toBe(75);
    expect(levelOf(item({ stock_qty: 60, stock_unit: '%' }))).toBe(50);
    expect(levelOf(item({ stock_qty: 6, stock_unit: 'pcs' }))).toBe(100);
    expect(levelOf(item({ stock_qty: 2, stock_unit: 'pcs', min_qty: 5 }))).toBe(25);
    expect(levelOf(item({ stock_qty: 0, stock_unit: 'pcs' }))).toBe(0);
    expect(levelOf(item({ stock_qty: null }))).toBeNull();
    expect(snapLevel(130)).toBe(100);
    expect(levelText(0)).toBe('0% · low');
    expect(levelText(50)).toBe('50%');
  });
  it('counts only 0% as low', () => {
    expect(isLow(item({ stock_qty: 25, stock_unit: '%', min_qty: 50 }))).toBe(false);
    expect(isLow(item({ stock_qty: 0, stock_unit: '%' }))).toBe(true);
  });
  it('leaves levels alone when a meal is cooked', () => {
    const lv = item({ id: 'a', stock_qty: 75, stock_unit: '%' });
    expect(cookChanges(['a'], [lv], -1)).toEqual([]);
  });
});
