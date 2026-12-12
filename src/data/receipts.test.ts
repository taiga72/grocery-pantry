import { describe, expect, it } from 'vitest';
import type { ParsedReceipt } from '../lib/scanApi';
import { boughtQty, buildDraft, findItem, isPastReceipt, linePerUnit, matchSavedLine, placeForNew, spendingTag, tripMatchesReceipt, newEstimate, priceChange, referencePrice, stockAfter, summarize } from './receipts';
import type { Category, Item, ListEntry, Location, Trip } from './types';

const item = (p: Partial<Item>): Item => ({
  id: p.name ?? 'x', household_id: 'h', name: 'x', category_id: null, location_id: 'fridge', section: null,
  default_qty: null, unit: null, qty_note: null, est_price: null, repeat_list: null, track_stock: false,
  stock_qty: null, stock_unit: null, stock_note: null, min_qty: null, notify_low: false, auto_add_when_low: false,
  best_before: null, remind_days_before: null, last_price: null, last_bought_at: null, barcode: null, archived: false, ...p,
});
const entry = (p: Partial<ListEntry>): ListEntry => ({
  id: 'e-' + p.item_id, household_id: 'h', list: 'weekly', item_id: null, name: 'x', category_id: null, qty: null, unit: null,
  qty_note: null, est_price: null, checked_at: null, checked_by: null, sort: 0, ...p,
});

const bananas = item({ name: 'Bananas (lakatan)', default_qty: 1, unit: 'kg', est_price: 180, repeat_list: 'weekly' });
const eggs = item({ name: 'Eggs', default_qty: 2.5, unit: 'dozen', est_price: 325, repeat_list: 'weekly' });
const parmesan = item({ name: 'Grated parmesan', track_stock: true, stock_qty: 0, unit: null });
const rice = item({ name: 'Jasmine rice', default_qty: 5, unit: 'kg', est_price: 320 });
const items = [bananas, eggs, parmesan, rice];
const entries = [entry({ item_id: 'Bananas (lakatan)', name: 'Bananas (lakatan)' }), entry({ item_id: 'Eggs', name: 'Eggs' })];

// Lines from the Receipt review mockup.
const parsed: ParsedReceipt = {
  store: 'The Marketplace', branch: 'Robinsons Galleria Cebu', purchased_on: '2026-11-27', total: 1124.18, notes: null,
  lines: [
    { raw_text: 'fs banana lacatan 1.172 x P190.00', name: 'Bananas, lakatan', kind: 'item', qty: null, unit_price: 190, weight_kg: 1.172, line_total: 222.68, matched_item: 'Bananas (lakatan)', tag: null },
    { raw_text: 'bf fresh egg premium 2 x P133.00', name: 'Eggs, premium', kind: 'item', qty: 2, unit_price: 133, weight_kg: null, line_total: 266, matched_item: 'Eggs', tag: null },
    { raw_text: 'CARMEL SUN GRATED PA', name: 'Grated parmesan', kind: 'item', qty: 1, unit_price: 149.75, weight_kg: null, line_total: 149.75, matched_item: 'grated parmesan', tag: null },
    { raw_text: 'POTATO KINGDOM CLASS', name: 'Potato Kingdom', kind: 'item', qty: 1, unit_price: 127, weight_kg: null, line_total: 127, matched_item: null, tag: 'Snack' },
    { raw_text: 'YAN YAN CHOCO STRWBR 2 x P54.50', name: 'Yan Yan choco strawberry', kind: 'item', qty: 2, unit_price: 54.5, weight_kg: null, line_total: 109, matched_item: null, tag: 'Snack' },
    { raw_text: 'VIRGINIA HONEYCURED', name: 'Virginia honey-cured', kind: 'item', qty: 1, unit_price: 166, weight_kg: null, line_total: 166, matched_item: null, tag: 'Processed meat' },
    { raw_text: 'LESS: PROMO', name: 'Promo discount', kind: 'discount', qty: null, unit_price: null, weight_kg: null, line_total: -20, matched_item: null, tag: null },
  ],
};

const shopDay = new Date('2026-11-27T15:00:00');

describe('buildDraft', () => {
  const draft = buildDraft(parsed, items, entries, null, shopDay);
  it('checks off list items, stocks pantry items, puts new products in the pantry', () => {
    expect(draft.lines.map((l) => l.action.kind)).toEqual(['list', 'list', 'item', 'new', 'new', 'new', 'tag']);
    expect(draft.lines[6].action).toEqual({ kind: 'tag', tag: 'Discount' });
  });
  it('keeps the snack tag for spending on new pantry items', () => {
    expect(spendingTag(draft.lines[3])).toBe('Snack');
    expect(spendingTag(draft.lines[5])).toBe('Processed meat');
    expect(spendingTag(draft.lines[0])).toBeNull();
    expect(spendingTag({ ...draft.lines[3], action: { kind: 'skip' } })).toBeNull();
  });
  it('matches pantry items only, once the trip was already finished by hand', () => {
    const d = buildDraft(parsed, items, entries, { id: 't', household_id: 'h', list: 'weekly', store: null, started_at: '', completed_at: '', total: 0 });
    expect(d.lines.slice(0, 3).map((l) => l.action.kind)).toEqual(['item', 'item', 'item']);
  });
  it('summarises like the mockup chips', () => {
    const s = summarize(draft, items, []);
    expect(s.checkedOff).toBe(2);
    expect(s.priceChanges).toBe(1); // bananas ₱180 → ₱190/kg
    expect(s.tagTotals).toEqual([{ tag: 'Snack', total: 236 }, { tag: 'Processed meat', total: 166 }]);
    expect(s.linesTotal).toBe(1020.43);
    expect(s.itemCount).toBe(6);
  });
});

describe('prices', () => {
  it('works out per kg and per piece', () => {
    expect(linePerUnit({ qty: null, unit_price: null, weight_kg: 1.172, line_total: 222.68 })).toEqual({ price: 190, per: 'kg' });
    expect(linePerUnit({ qty: 2, unit_price: null, weight_kg: null, line_total: 109 })).toEqual({ price: 54.5, per: 'pc' });
  });
  it('compares against the last price, else the list estimate', () => {
    expect(referencePrice(bananas, 'kg', [])).toBe(180);
    expect(referencePrice(rice, 'kg', [])).toBe(64);
    expect(referencePrice(eggs, 'pc', [])).toBeNull(); // dozen vs tray: can't compare
    expect(referencePrice(bananas, 'kg', [{ item_id: bananas.id, price: 195, per_unit: 'kg', observed_on: '2026-11-20' }, { item_id: bananas.id, price: 170, per_unit: 'kg', observed_on: '2026-10-01' }])).toBe(195);
    const draft = buildDraft(parsed, items, entries, null, shopDay);
    expect(priceChange(draft.lines[0], items, [])).toEqual({ direction: 'up', perUnit: 190, per: 'kg', previous: 180 });
    expect(priceChange(draft.lines[0], items, [{ item_id: bananas.id, price: 189, per_unit: 'kg', observed_on: '2026-11-20' }])).toBeNull();
  });
  it('updates the plan estimate in the item’s own unit', () => {
    expect(newEstimate(bananas, { perUnit: 190, per: 'kg' })).toBe(190);
    expect(newEstimate(rice, { perUnit: 70, per: 'kg' })).toBe(350);
    expect(newEstimate(eggs, { perUnit: 133, per: 'pc' })).toBeNull();
  });
});

describe('stock', () => {
  it('adds weighed and counted lines', () => {
    expect(boughtQty({ qty: null, weight_kg: 1.172 }, bananas)).toEqual({ qty: 1.172, unit: 'kg' });
    expect(boughtQty({ qty: 2, weight_kg: null }, parmesan)).toEqual({ qty: 2, unit: null });
    expect(boughtQty({ qty: 1, weight_kg: null }, rice)).toEqual({ qty: 5, unit: 'kg' });
    // Buying fills an item back up: the pantry shows levels.
    expect(stockAfter(item({ stock_qty: 25, stock_unit: '%' }), { qty: 500, unit: 'g' })).toEqual({ stock_qty: 100, stock_unit: '%' });
    expect(stockAfter(item({ stock_qty: 0 }), { qty: 2, unit: null })).toEqual({ stock_qty: 100, stock_unit: '%' });
  });
  it('finds items by exact or near name', () => {
    expect(findItem(items, 'EGGS')?.id).toBe('Eggs');
    expect(findItem(items, 'Banana (lakatan)')?.id).toBe('Bananas (lakatan)');
    expect(findItem(items, 'Chocolate milk')).toBeNull();
  });
});

describe('old receipts', () => {
  const trip = (completed_at: string): Trip => ({ id: 't', household_id: 'h', list: 'weekly', store: null, started_at: completed_at, completed_at, total: 0 });

  it('counts a receipt older than yesterday as past', () => {
    const now = new Date('2026-12-11T12:00:00');
    expect(isPastReceipt('2026-11-25', now)).toBe(true);
    expect(isPastReceipt('2026-12-09', now)).toBe(true);
    expect(isPastReceipt('2026-12-10', now)).toBe(false);
    expect(isPastReceipt('2026-12-11', now)).toBe(false);
    expect(isPastReceipt(null, now)).toBe(false);
  });

  it('does not check anything off the list for a past receipt', () => {
    const d = buildDraft(parsed, items, entries, null, new Date('2026-12-11T12:00:00'));
    expect(d.lines.some((l) => l.action.kind === 'list')).toBe(false);
    expect(d.lines[0].action).toEqual({ kind: 'item', itemId: 'Bananas (lakatan)' });
  });

  it('only offers a finished trip from the same day', () => {
    const t = trip(new Date('2026-12-11T11:05:00').toISOString());
    expect(tripMatchesReceipt(t, '2026-11-25')).toBe(false);
    expect(tripMatchesReceipt(t, '2026-12-11')).toBe(true);
    expect(tripMatchesReceipt(t, null)).toBe(true);
  });

  it('keeps the barcode printed on a line', () => {
    const d = buildDraft(
      { ...parsed, lines: [{ raw_text: 'CHEEZY RED HOT CHEES 65.00 V 04000007336368', name: 'Cheezy', kind: 'item', qty: 1, unit_price: 65, weight_kg: null, line_total: 65, matched_item: null, tag: 'Snack' }] },
      items, entries, null, shopDay,
    );
    expect(d.lines[0].barcode).toBe('4000007336368');
  });
});

describe('receipt dates', () => {
  it('flags dates in the future or months ago', async () => {
    const { dateWarning } = await import('./receipts');
    const now = new Date('2026-12-11T12:00:00');
    expect(dateWarning('2024-12-03', now)).toMatch(/months ago/);
    expect(dateWarning('2026-12-20', now)).toMatch(/future/);
    expect(dateWarning('2026-11-25', now)).toBeNull();
    expect(dateWarning(null, now)).toBeNull();
  });
});

describe('placeForNew', () => {
  const loc = (name: string, kind: 'food' | 'household'): Location => ({ id: name, household_id: 'h', name, kind, sort: 0, archived: false } as Location);
  const cat = (name: string, kind: 'food' | 'household'): Category => ({ id: name, household_id: 'h', name, short_name: name, kind, color: 'blue', sort: 0, archived: false } as Category);
  const locations = [loc('Fridge', 'food'), loc('Freezer', 'food'), loc('Cupboard', 'food'), loc('Counter', 'food'), loc('Household', 'household')];
  const categories = [cat('Protein', 'food'), cat('Staples', 'food'), cat('Milk', 'food'), cat('Household', 'household')];
  it('uses where the reader says it is kept', () => {
    expect(placeForNew({ storage: 'fridge', food_group: 'Dairy', tag: null, weight_kg: null }, categories, locations)).toEqual({ location_id: 'Fridge', category_id: 'Milk' });
    expect(placeForNew({ storage: 'cupboard', food_group: 'Condiments', tag: 'Other', weight_kg: null }, categories, locations)).toEqual({ location_id: 'Cupboard', category_id: 'Staples' });
  });
  it('puts household things in Household', () => {
    expect(placeForNew({ storage: null, food_group: null, tag: 'Household', weight_kg: null }, categories, locations)).toEqual({ location_id: 'Household', category_id: 'Household' });
  });
  it('falls back to the cupboard, or the fridge for weighed food', () => {
    expect(placeForNew({ storage: null, food_group: null, tag: 'Snack', weight_kg: null }, categories, locations)).toEqual({ location_id: 'Cupboard', category_id: null });
    expect(placeForNew({ storage: null, food_group: null, tag: null, weight_kg: 1.1 }, categories, locations).location_id).toBe('Fridge');
  });
});

describe('matchSavedLine', () => {
  const its = [item({ name: 'Jasmine rice' }), item({ name: 'Rice' }), item({ name: 'Eggs' }), item({ name: 'Cheese' }), item({ name: 'Chicken breast fillet' })];
  it('finds the item a receipt name is', () => {
    expect(matchSavedLine('Hearty jasmine rice', its)?.name).toBe('Jasmine rice');
    expect(matchSavedLine('Robinsons large eggs 12s', its)?.name).toBe('Eggs');
    expect(matchSavedLine('Chicken breast fillet', its)?.name).toBe('Chicken breast fillet');
  });
  it('does not guess from look-alike words', () => {
    expect(matchSavedLine('Cheezy Red Hot', its)).toBeNull();
    expect(matchSavedLine('Kimnori seaweed BBQ', its)).toBeNull();
  });
});
