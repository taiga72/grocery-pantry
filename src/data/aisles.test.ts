import { describe, expect, it } from 'vitest';
import { classify, hasAisles, planAisles, smartDefaults, AISLES } from './aisles';
import type { Category, Item, Location } from './types';

const aisle = (n: string) => classify(n)?.aisle.name ?? null;
const storage = (n: string) => classify(n)?.storage ?? null;

describe('classify', () => {
  it('files common groceries by store aisle', () => {
    expect(aisle('Chicken breast fillet')).toBe('Meat & Seafood');
    expect(aisle('Eggs')).toBe('Dairy & Eggs');
    expect(aisle('Plain Greek yogurt')).toBe('Dairy & Eggs');
    expect(aisle('Kangkong')).toBe('Produce');
    expect(aisle('Bananas (lakatan)')).toBe('Produce');
    expect(aisle('Jasmine rice')).toBe('Pantry Staples');
    expect(aisle('Silver Swan soy sauce')).toBe('Condiments & Sauces');
    expect(aisle('Datu Puti vinegar')).toBe('Oils, Vinegars & Fats');
    expect(aisle('Magic Sarap')).toBe('Spices & Seasonings');
    expect(aisle('Gardenia bread')).toBe('Bakery & Bread');
    expect(aisle('Nescafe 3-in-1')).toBe('Beverages');
    expect(aisle('Yan Yan choco strawberry')).toBe('Snacks & Sweets');
  });
  it('lets the whole phrase win over a single word', () => {
    expect(aisle('Peanut butter')).toBe('Canned & Jarred');
    expect(aisle('Coconut milk')).toBe('Canned & Jarred');
    expect(aisle('Canned tuna in water')).toBe('Canned & Jarred');
    expect(aisle('Fish sauce')).toBe('Condiments & Sauces');
    expect(aisle('Garlic powder')).toBe('Spices & Seasonings');
    expect(aisle('Ice cream')).toBe('Frozen Foods');
    expect(aisle('Rice')).toBe('Pantry Staples');
  });
  it('picks a storage spot', () => {
    expect(storage('Fresh milk')).toBe('fridge');
    expect(storage('Alaska evap')).toBe('cupboard');
    expect(storage('Onions')).toBe('counter');
    expect(storage('Pechay')).toBe('fridge');
    expect(storage('Pork liempo')).toBe('freezer');
    expect(storage('Hotdog')).toBe('fridge');
  });
  it('returns null for things it does not know', () => {
    expect(classify('Dishwashing liquid')).toBeNull();
    expect(classify('x')).toBeNull();
  });
});

const cat = (name: string, kind: 'food' | 'household' = 'food', sort = 0): Category =>
  ({ id: name, household_id: 'h', name, short_name: name, kind, color: 'red', sort, archived: false } as Category);
const item = (name: string, category_id: string | null): Item => ({ id: name, name, category_id, archived: false } as Item);
const loc = (name: string, kind: 'food' | 'household' = 'food'): Location => ({ id: name, name, kind, archived: false } as Location);

describe('planAisles', () => {
  const categories = [cat('Protein', 'food', 1), cat('Vegetables', 'food', 2), cat('Fruit', 'food', 3), cat('Staples', 'food', 4), cat('Household', 'household', 5), cat('Baby', 'food', 6)];
  const items = [item('Eggs', 'Protein'), item('Chicken', 'Protein'), item('Bananas', 'Fruit'), item('Mystery', 'Staples'), item('Soap', 'Household'), item('Diapers', 'Baby'), item('Kangkong', null)];
  const plan = planAisles(categories, items);
  it('renames the old groups and folds Fruit into Produce', () => {
    expect(plan.renames.map((r) => [r.category.name, r.aisle.name])).toEqual([['Protein', 'Meat & Seafood'], ['Vegetables', 'Produce'], ['Staples', 'Pantry Staples']]);
    expect(plan.merges.map((m) => [m.category.name, m.aisle.name])).toEqual([['Fruit', 'Produce']]);
    expect(plan.creates).toHaveLength(AISLES.length - 3);
  });
  it('moves items by name, else by their old group, and leaves household and own categories alone', () => {
    const moves = Object.fromEntries(plan.itemMoves.map((m) => [m.item.name, m.aisle.name]));
    expect(moves).toEqual({ Eggs: 'Dairy & Eggs', Bananas: 'Produce', Kangkong: 'Produce' });
    expect(plan.counts['Meat & Seafood']).toBe(1);
    expect(plan.counts['Pantry Staples']).toBe(1); // Mystery stays with its renamed group
    expect(plan.unsure).toEqual([]);
  });
  it('merges duplicates and fixes spelling once the aisles exist', () => {
    const cats = [...AISLES.filter((a) => a.name !== 'Meat & Seafood').map((a, i) => cat(a.name, 'food', i + 1)), cat('Meat and seafood', 'food', 20), cat('Protein', 'food', 21), cat('Veg', 'food', 22)];
    const p = planAisles(cats, [item('Eggs', 'Protein'), item('Pork liempo', 'Protein')]);
    expect(p.creates).toEqual([]);
    expect(p.keeps.find((k) => k.category.name === 'Meat and seafood')?.aisle.name).toBe('Meat & Seafood');
    expect(p.merges.map((m) => [m.category.name, m.aisle.name])).toEqual([['Protein', 'Meat & Seafood'], ['Veg', 'Produce']]);
    expect(Object.fromEntries(p.itemMoves.map((m) => [m.item.name, m.aisle.name]))).toEqual({ Eggs: 'Dairy & Eggs', 'Pork liempo': 'Meat & Seafood' });
    expect(hasAisles(cats)).toBe(false);
  });
  it('knows when the switch is done', () => {
    expect(hasAisles(categories)).toBe(false);
    expect(hasAisles(AISLES.map((a) => cat(a.name)))).toBe(true);
  });
});

describe('smartDefaults', () => {
  it('finds the category and location by name', () => {
    const r = smartDefaults('Fresh milk', AISLES.map((a) => cat(a.name)), [loc('Fridge'), loc('Cupboard'), loc('Household', 'household')]);
    expect(r.category?.name).toBe('Dairy & Eggs');
    expect(r.location?.name).toBe('Fridge');
  });
  it('finds "Pantry" for the cupboard', () => {
    expect(smartDefaults('Rice', [], [loc('Pantry')]).location?.name).toBe('Pantry');
  });
});
