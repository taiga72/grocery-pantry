import { describe, expect, it } from 'vitest';
import { groupByCategory, listProgress, plannedMonthly } from './selectors';
import type { Category, Household, ListEntry } from './types';

const cat = (id: string, name: string, sort: number): Category => ({
  id, household_id: 'h', name, short_name: null, kind: 'food', color: 'red', sort, archived: false,
});
const entry = (p: Partial<ListEntry>): ListEntry => ({
  id: Math.random().toString(36), household_id: 'h', list: 'weekly', item_id: null, name: 'x',
  category_id: null, qty: null, unit: null, qty_note: null, est_price: 0, checked_at: null,
  checked_by: null, sort: 0, ...p,
});

describe('listProgress', () => {
  it('totals checked and estimated prices', () => {
    const p = listProgress([
      entry({ est_price: 320, checked_at: '2026-12-11' }),
      entry({ est_price: 240 }),
      entry({ est_price: 325, checked_at: '2026-12-11' }),
    ]);
    expect(p).toMatchObject({ total: 3, checked: 2, estimate: 885, inCart: 645, percent: 73 });
  });
});

describe('groupByCategory', () => {
  it('orders by category sort with subtotals', () => {
    const cats = [cat('v', 'Vegetables', 2), cat('p', 'Protein', 1)];
    const g = groupByCategory(
      [entry({ category_id: 'v', est_price: 80 }), entry({ category_id: 'p', est_price: 320 }), entry({ est_price: 5 })],
      cats,
    );
    expect(g.map((x) => x.category?.name ?? null)).toEqual(['Protein', 'Vegetables', null]);
    expect(g[0].subtotal).toBe(320);
  });
});

describe('plannedMonthly', () => {
  it('matches the mockup: 2,095×4 + 1,130×2 + 600 = 11,240', () => {
    const household = { monthly_budget: 10000, settings: { household_monthly_estimate: 600 } } as unknown as Household;
    const r = plannedMonthly(
      [entry({ list: 'weekly', est_price: 2095 }), entry({ list: 'biweekly', est_price: 1130 })],
      household,
    );
    expect(r).toEqual({ planned: 11240, budget: 10000, over: 1240 });
  });
});
