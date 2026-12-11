import { describe, expect, it } from 'vitest';
import { categoryRows, periodRange, priceMoves, snackSpend } from './budget';
import type { Category, Household, Item, Receipt, ReceiptLine } from './types';

describe('periods', () => {
  it('covers the month and the Monday-to-Sunday week', () => {
    const now = new Date('2026-12-11T12:00:00');
    expect(periodRange('month', now)).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'December', monthShare: 1 });
    const w = periodRange('week', now);
    expect([w.from, w.to]).toEqual(['2026-12-07', '2026-12-13']);
    expect(w.monthShare).toBeCloseTo(7 / 31);
  });
});

describe('snacks', () => {
  it('adds snack and processed meat lines and counts trips', () => {
    const receipts = [
      { id: 'r1', trip_id: 't1', purchased_on: '2026-11-25' },
      { id: 'r2', trip_id: 't2', purchased_on: '2026-11-28' },
      { id: 'r3', trip_id: 't3', purchased_on: '2026-12-03' },
    ] as Receipt[];
    const line = (receipt_id: string, tag: string | null, line_total: number) => ({ receipt_id, tag, line_total }) as ReceiptLine;
    const lines = [line('r1', 'Snack', 127), line('r1', 'Processed meat', 166), line('r2', 'Snack', 109), line('r2', null, 300), line('r3', 'Snack', 65)];
    const nov = periodRange('month', new Date('2026-11-15T12:00:00'));
    expect(snackSpend(receipts, lines, nov)).toEqual({ total: 402, trips: 2, label: 'November' });
  });
});

describe('price moves', () => {
  const items = [{ id: 'b', name: 'Bananas, lakatan', archived: false }, { id: 'e', name: 'Eggs', archived: false }] as Item[];
  it('compares the latest receipt price with the plan or the price before', () => {
    const moves = priceMoves([
      { item_id: 'b', price: 190, per_unit: 'kg', source: 'receipt', observed_on: '2026-12-03' },
      { item_id: 'b', price: 90, per_unit: 'kg', source: 'manual', observed_on: '2026-12-02' },
      { item_id: 'e', price: 130, per_unit: 'pc', source: 'receipt', observed_on: '2026-12-03' },
      { item_id: 'e', price: 129.5, per_unit: 'pc', source: 'receipt', observed_on: '2026-11-25' },
    ], items);
    expect(moves).toEqual([{ itemId: 'b', name: 'Bananas, lakatan', per: 'kg', now: 190, before: 90, beforeIsPlan: true, on: '2026-12-03' }]);
  });
});

describe('category rows', () => {
  it('files tagged receipt lines under their store aisle, not a separate Snacks row', () => {
    const cat = (id: string, name: string, kind = 'food') => ({ id, name, kind, archived: false, sort: 1 }) as Category;
    const categories = [cat('s', 'Snacks & Sweets'), cat('m', 'Meat & Seafood'), cat('h', 'Household', 'household')];
    const line = (tag: string | null, line_total: number) => ({ receipt_id: 'r', tag, line_total, category_id: null, item_id: null, name: 'x' }) as ReceiptLine;
    const rows = categoryRows('month', periodRange('month', new Date('2026-12-11T12:00:00')), [], categories,
      { monthly_budget: 10000, settings: {} } as unknown as Household, [line('Snack', 100), line('Processed meat', 50), line('Drinks', 30)], []);
    expect(rows.map((r) => [r.name, r.spent])).toEqual([['Snacks & Sweets', 100], ['Meat & Seafood', 50], ['Other', 30]]);
  });
});
