import { describe, expect, it } from 'vitest';
import { buildBought, howOften } from './purchases';
import type { Category, Item, Receipt, ReceiptLine } from './types';

const cats = [
  { id: 'meat', name: 'Meat & Seafood', kind: 'food', archived: false },
  { id: 'snk', name: 'Snacks & Sweets', kind: 'food', archived: false },
  { id: 'hh', name: 'Household', kind: 'household', archived: false },
] as Category[];
const items = [{ id: 'chk', name: 'Chicken breast', category_id: 'meat', archived: false }] as Item[];
const receipts = [
  { id: 'r1', store: 'S&R', purchased_on: '2026-11-20', raw: { source: 'scan' } },
  { id: 'r2', store: 'The Marketplace', purchased_on: '2026-12-01', raw: { source: 'scan' } },
  { id: 'r3', store: 'The Marketplace', purchased_on: '2026-12-03', raw: { source: 'list' } },
] as Receipt[];
let n = 0;
const line = (receipt_id: string, name: string, line_total: number, extra: Partial<ReceiptLine> = {}) =>
  ({ id: `l${++n}`, receipt_id, name, line_total, qty: 1, weight_kg: null, tag: null, category_id: null, item_id: null, ...extra }) as ReceiptLine;

describe('what I buy', () => {
  const lines = [
    line('r1', 'Chicken breast', 380, { item_id: 'chk', weight_kg: 1 }),
    line('r2', 'CHICKEN BREAST', 414, { weight_kg: 1 }), // unlinked, joins the item by name
    line('r1', 'Cheezy', 65, { tag: 'Snack' }),
    line('r2', 'Trash bags', 108, { tag: 'Household' }),
    line('r2', 'Discount', -20, { tag: 'Discount' }),
    line('r3', 'Chicken breast', 999, { item_id: 'chk' }), // list snapshot, not a real price
  ];
  const all = buildBought(receipts, lines, items, cats, '2026-12-01');

  it('groups by item and leaves out list snapshots and discounts', () => {
    expect(all.map((b) => b.name)).toEqual(['Chicken breast', 'Trash bags', 'Cheezy']);
    const chicken = all[0];
    expect(chicken.purchases.map((p) => p.total)).toEqual([414, 380]);
    expect(chicken.change).toBe(34);
    expect(chicken.everyDays).toBe(11);
    expect(chicken.monthSpend).toBe(414);
    expect(chicken.stores.find((s) => s.cheapest)?.store).toBe('S&R');
    expect(chicken.groupName).toBe('Meat & Seafood');
  });

  it('files tagged lines like Budget does', () => {
    expect(all.find((b) => b.name === 'Cheezy')?.groupName).toBe('Snacks & Sweets');
    expect(all.find((b) => b.name === 'Trash bags')?.household).toBe(true);
  });

  it('describes how often', () => {
    expect(howOften(null)).toBe('Bought once');
    expect(howOften(11)).toBe('Every ~2 weeks');
    expect(howOften(7)).toBe('Every ~7 days');
    expect(howOften(30)).toBe('About monthly');
  });
});
