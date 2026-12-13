import { describe, expect, it } from 'vitest';
import { addDays, closeNames, ingredientState, linkIngredients, mealOn, readinessLine, weekDays, weekStart } from './meals';
import type { Item, ListEntry, Meal } from './types';

const item = (p: Partial<Item>): Item => ({
  id: p.name ?? 'x', household_id: 'h', name: 'x', category_id: null, location_id: 'fridge', section: null,
  default_qty: null, unit: null, qty_note: null, est_price: null, repeat_list: null, track_stock: true,
  stock_qty: null, stock_unit: null, stock_note: null, min_qty: null, notify_low: false, auto_add_when_low: false,
  best_before: null, remind_days_before: null, last_price: null, last_bought_at: null, barcode: null, archived: false, ...p,
});
const chicken = item({ name: 'Chicken breast', stock_qty: 1, stock_unit: 'kg' });
const cabbage = item({ name: 'Cabbage', stock_qty: 0 });
const calamansi = item({ name: 'Calamansi', stock_qty: 0 });
const items = [chicken, cabbage, calamansi];
const entries: ListEntry[] = [{ id: 'e1', household_id: 'h', list: 'weekly', item_id: 'Calamansi', name: 'Calamansi', category_id: null, qty: null, unit: null, qty_note: null, est_price: 30, checked_at: null, checked_by: null, sort: 0 } as ListEntry];
const meal = (p: Partial<Meal>): Meal => ({ id: 'm', household_id: 'h', date: '2026-12-11', title: 'Air-fryer calamansi chicken', notes: null, servings: 4, ingredients: [], status: 'planned', ...p });

describe('weeks', () => {
  it('starts on Monday', () => {
    expect(weekStart('2026-12-11')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekDays('2026-12-11')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('ingredients', () => {
  const ings = linkIngredients(['Chicken breast', 'cabbage', 'Calamansi', 'Soy sauce'], items);
  it('links typed names to pantry items', () => {
    expect(ings.map((i) => i.item_id)).toEqual(['Chicken breast', 'Cabbage', 'Calamansi', null]);
  });
  it('marks pantry, list and missing', () => {
    expect(ings.map((i) => ingredientState(i, items, entries).state)).toEqual(['pantry', 'missing', 'list', 'missing']);
  });
  it('says what is missing', () => {
    expect(readinessLine(meal({ ingredients: ings.slice(0, 1) }), items, entries)).toBe('You have everything');
    expect(readinessLine(meal({ ingredients: [ings[0], ings[2]] }), items, entries)).toBe('Calamansi is on your list');
    expect(readinessLine(meal({ ingredients: ings }), items, entries)).toBe('Missing cabbage and soy sauce · 1 on your list');
  });
  it('prefers a planned meal over a skipped one', () => {
    const ms = [meal({ id: 'a', status: 'skipped' }), meal({ id: 'b' })];
    expect(mealOn(ms, '2026-12-11')?.id).toBe('b');
  });
});

describe('close ingredients and swaps', () => {
  it('matches variants but not different ingredients', () => {
    expect(closeNames('soy sauce', 'Light soy sauce')).toBe(true);
    expect(closeNames('dark soy sauce', 'Soy sauce')).toBe(true);
    expect(closeNames('Onions', 'Red onion')).toBe(true);
    expect(closeNames('banana', 'Bananas (lakatan)')).toBe(true);
    expect(closeNames('tomatoes', 'Tomato')).toBe(true);
    expect(closeNames('milk', 'Coconut milk')).toBe(false);
    expect(closeNames('potato', 'Sweet potatoes')).toBe(false);
    expect(closeNames('chicken', 'Chicken stock')).toBe(false);
    expect(closeNames('soy sauce', 'Oyster sauce')).toBe(false);
    expect(closeNames('pepper', 'Bell pepper')).toBe(false);
    expect(closeNames('salt', 'Garlic salt')).toBe(false);
  });
  it('counts a close variant you have, and an accepted swap', () => {
    const light = item({ name: 'Light soy sauce', stock_qty: 100, stock_unit: '%' });
    const patis = item({ name: 'Patis', stock_qty: 100, stock_unit: '%' });
    const all = [...items, light, patis];
    const soy = ingredientState({ name: 'Soy sauce', item_id: null }, all, entries);
    expect(soy.state).toBe('pantry');
    expect(soy.via?.name).toBe('Light soy sauce');
    expect(ingredientState({ name: 'Fish sauce', item_id: null }, all, entries).state).toBe('missing');
    const swapped = ingredientState({ name: 'Fish sauce', item_id: null, use: { name: 'Patis', item_id: 'Patis', how: null } }, all, entries);
    expect(swapped).toMatchObject({ state: 'pantry', via: { name: 'Patis' } });
    // A swap you no longer have falls back to the usual check.
    expect(ingredientState({ name: 'Fish sauce', item_id: null, use: { name: 'Gone', item_id: 'nope', how: null } }, all, entries).state).toBe('missing');
  });
});
