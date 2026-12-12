import { describe, expect, it } from 'vitest';
import { ideaToMeal, pantryForIdeas, recentTitles } from './mealIdeas';
import type { Category, Item, Location, Meal } from './types';

const item = (p: Partial<Item>): Item => ({
  id: p.name ?? 'x', household_id: 'h', name: 'x', category_id: null, location_id: 'Cupboard', section: null,
  default_qty: null, unit: null, qty_note: null, est_price: null, repeat_list: null, track_stock: true,
  stock_qty: null, stock_unit: null, stock_note: null, min_qty: null, notify_low: false, auto_add_when_low: false,
  best_before: null, remind_days_before: null, last_price: null, last_bought_at: null, barcode: null, archived: false, ...p,
});
const locations = [{ id: 'Cupboard', kind: 'food' }, { id: 'Fridge', kind: 'food' }, { id: 'Household', kind: 'household' }] as Location[];
const categories = [{ id: 'hh', kind: 'household' }] as Category[];

describe('pantryForIdeas', () => {
  it('sends Pantry food you have (not running low), soonest expiry first, with amounts', () => {
    const out = pantryForIdeas([
      item({ name: 'Rice', stock_qty: 2, stock_unit: 'kg' }),
      item({ name: 'Chicken', location_id: 'Fridge', stock_qty: 1.1, stock_unit: 'kg', best_before: '2026-12-13' }),
      item({ name: 'Gata', stock_qty: 0 }),
      item({ name: 'Trash bags', location_id: 'Household', stock_qty: 3 }),
      item({ name: 'Dish soap', category_id: 'hh', stock_qty: 1 }),
      item({ name: 'Old', archived: true, stock_qty: 1 }),
      item({ name: 'Garlic' }),
      item({ name: 'Eggs', stock_qty: 100, stock_unit: '%' }),
      item({ name: 'Soy sauce', stock_qty: 0, stock_unit: '%' }),
    ], categories, locations);
    expect(out.map((p) => p.name)).toEqual(['Chicken', 'Eggs', 'Garlic', 'Rice']);
    expect(out[0]).toEqual({ name: 'Chicken', qty: '1.1 kg', expires: '2026-12-13' });
    expect(out[1].qty).toBeNull();
    expect(out[2].qty).toBeNull();
  });
});

describe('recentTitles', () => {
  it('lists recent meals once each, newest first', () => {
    const m = (date: string, title: string) => ({ date, title }) as Meal;
    expect(recentTitles([m('2026-12-01', 'Adobo'), m('2026-12-09', 'Tinola'), m('2026-12-05', 'adobo ')])).toEqual(['Tinola', 'adobo']);
  });
});

describe('ideaToMeal', () => {
  it('fills the meal sheet: summary then numbered steps, pantry items linked', () => {
    const m = ideaToMeal(
      { title: 'Chicken curry', why: 'Uses up the chicken and gata.', minutes: 40, ingredients: [{ name: 'Chicken', from_pantry: true }, { name: 'Potatoes', from_pantry: false }], steps: ['Brown the chicken.', 'Add curry and gata.'] },
      [item({ name: 'Chicken' })],
    );
    expect(m.title).toBe('Chicken curry');
    expect(m.notes).toBe('40 min · Uses up the chicken and gata.\n1. Brown the chicken.\n2. Add curry and gata.');
    expect(m.ingredients).toEqual([{ name: 'Chicken', item_id: 'Chicken' }, { name: 'Potatoes', item_id: null }]);
  });
});
