/** Meal planning: one dinner per day, ingredients checked against the pantry and the list. */
import { useEffect, useMemo, useState } from 'react';
import { cached, remember } from '../lib/screenCache';
import { bestMatches } from '../lib/match';
import { fetchAll } from '../lib/fetchAll';
import { supabase } from '../lib/supabase';
import { useActions } from './actions';
import { useReadyHousehold } from './HouseholdContext';
import { cookChanges, pendingEntry, todayIso } from './pantry';
import type { Item, ListEntry, Meal, MealIngredient } from './types';

export type IngredientState = 'pantry' | 'list' | 'missing';

export function dayKey(d: Date): string {
  return todayIso(d);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

/** Monday of the week that holds `day`. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return addDays(day, -((date.getDay() + 6) % 7));
}

export function weekDays(day: string): string[] {
  const mon = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

/** "Fri 11" by default; other formats via Intl options. */
export function dayLabel(day: string, opts?: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (!opts || (opts.weekday && opts.day && !opts.month)) {
    return `${date.toLocaleDateString('en-US', { weekday: opts?.weekday ?? 'short' })} ${d}`;
  }
  return date.toLocaleDateString('en-US', opts);
}

/** The meal for a day (a cooked or planned one before a skipped one). */
export function mealOn(meals: Meal[], day: string): Meal | undefined {
  const mine = meals.filter((m) => m.date === day);
  return mine.find((m) => m.status !== 'skipped') ?? mine[0];
}

function linkedItem(ing: MealIngredient, items: Item[]): Item | undefined {
  const live = items.filter((i) => !i.archived);
  if (ing.item_id) {
    const byId = live.find((i) => i.id === ing.item_id);
    if (byId) return byId;
  }
  return live.find((i) => i.name.toLowerCase() === ing.name.trim().toLowerCase());
}

export interface IngredientCheck {
  state: IngredientState;
  item?: Item;
  /** The pantry item that stands in: a close variant ("Light soy sauce" for soy sauce) or an accepted swap. */
  via?: Item;
}

/** In the pantry now: counted and above zero, or not counted and bought in the last two weeks. */
export function haveItem(item: Item): boolean {
  if (item.archived) return false;
  if (item.stock_qty != null) return item.stock_qty > 0;
  return boughtWithin(item, 14);
}

// Words that make a different ingredient when they come in front: coconut milk isn't milk, sweet potato isn't potato.
const DIFFERENT = new Set(['coconut', 'almond', 'oat', 'soy', 'soya', 'peanut', 'chocolate', 'ice', 'sour', 'baking', 'cream', 'sesame', 'condensed',
  'corn', 'sweet', 'green', 'spring', 'bell', 'garlic', 'onion', 'fish', 'oyster', 'hot', 'chili', 'chilli', 'rice', 'glutinous', 'malagkit', 'sweetened']);

function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.endsWith('oes')) return w.slice(0, -2);
  if (/(ch|sh|ss|x)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** "Bananas (lakatan)" → ['banana'] ; "Light Soy-Sauce" → ['light', 'soy', 'sauce']. */
export function nameWords(name: string): string[] {
  return name.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter(Boolean).map(singular);
}

/**
 * True when one name is the other with describing words in front: "light soy sauce" ~ "soy sauce",
 * "red onions" ~ "onion". The shorter name must be the end of the longer one (the thing itself),
 * and none of the extra words may turn it into another ingredient (coconut milk, sweet potato).
 */
export function closeNames(a: string, b: string): boolean {
  const x = nameWords(a), y = nameWords(b);
  if (!x.length || !y.length) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (!short.some((w) => w.length >= 3)) return false;
  const tail = long.slice(long.length - short.length);
  if (tail.join(' ') !== short.join(' ')) return false;
  return long.slice(0, long.length - short.length).every((w) => !DIFFERENT.has(w));
}

/** The pantry item you have that's a close variant of this ingredient (fewest extra words wins). */
export function closeItem(name: string, items: Item[], skipId?: string): Item | undefined {
  const n = nameWords(name).length;
  return items
    .filter((i) => i.id !== skipId && haveItem(i) && closeNames(name, i.name))
    .sort((a, b) => Math.abs(nameWords(a.name).length - n) - Math.abs(nameWords(b.name).length - n))[0];
}

export function ingredientState(ing: MealIngredient, items: Item[], entries: ListEntry[]): IngredientCheck {
  // An accepted swap: the swap item stands in while you have it.
  if (ing.use?.item_id) {
    const u = items.find((i) => i.id === ing.use!.item_id);
    if (u && haveItem(u)) return { state: 'pantry', item: u, via: u };
  }
  const item = linkedItem(ing, items);
  // In stock wins over "on list": the list entry is for restocking.
  if (item && haveItem(item)) return { state: 'pantry', item, via: nameWords(item.name).join(' ') === nameWords(ing.name).join(' ') ? undefined : item };
  // A close variant you have counts too (light soy sauce for soy sauce).
  const near = closeItem(ing.name, items, item?.id);
  if (near) return { state: 'pantry', item: near, via: near };
  if (item) return { state: pendingEntry(entries, item.id) ? 'list' : 'missing', item };
  const name = ing.name.trim().toLowerCase();
  if (entries.some((e) => !e.checked_at && e.name.toLowerCase() === name)) return { state: 'list' };
  return { state: 'missing' };
}

/** True when a receipt or finished trip bought the item in the last `days` days. */
export function boughtWithin(item: Item, days: number, now = Date.now()): boolean {
  return !!item.last_bought_at && now - Date.parse(item.last_bought_at) <= days * 86_400_000;
}

/** "You have everything", "Calamansi is on your list", "Missing chicken and rice · 1 on your list". */
export function readinessLine(meal: Meal, items: Item[], entries: ListEntry[]): string {
  if (!meal.ingredients.length) return meal.notes || 'No ingredients listed';
  const states = meal.ingredients.map((i) => ({ i, s: ingredientState(i, items, entries).state }));
  const missing = states.filter((x) => x.s === 'missing').map((x) => x.i.name.toLowerCase());
  const onList = states.filter((x) => x.s === 'list').map((x) => x.i.name.toLowerCase());
  const short = (xs: string[]) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, 2).join(', ')} +${xs.length - 2}`);
  if (!missing.length && !onList.length) return 'You have everything';
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (!missing.length) return `${cap(short(onList))} ${onList.length === 1 ? 'is' : 'are'} on your list`;
  return `Missing ${short(missing)}${onList.length ? ` · ${onList.length} on your list` : ''}`;
}

/** "You have everything", "2 missing", "1 on your list"; null when no ingredients are listed. */
export function shortReadiness(meal: Meal, items: Item[], entries: ListEntry[]): string | null {
  if (!meal.ingredients.length) return null;
  const states = meal.ingredients.map((i) => ingredientState(i, items, entries).state);
  const missing = states.filter((x) => x === 'missing').length;
  const onList = states.filter((x) => x === 'list').length;
  return missing ? `${missing} missing` : onList ? `${onList} on your list` : 'You have everything';
}

/** Links typed ingredient names to pantry items where the name clearly matches. */
export function linkIngredients(names: string[], items: Item[]): MealIngredient[] {
  const live = items.filter((i) => !i.archived);
  return names
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => {
      const exact = live.find((i) => i.name.toLowerCase() === name.toLowerCase());
      const near = exact ?? bestMatches(name, live, (i) => i.name, 0.8)[0];
      return { name, item_id: near?.id ?? null };
    });
}

/** One dish you've planned, cooked or saved, with the most complete version of it (most steps, then most ingredients). */
export interface Dish {
  key: string;
  title: string;
  best: Meal;
  /** Times it was on the calendar (a saved recipe doesn't count). */
  times: number;
  last: string;
  /** Only ever saved from a link or photo, never planned. */
  savedOnly: boolean;
}

export function allDishes(meals: Meal[]): Dish[] {
  const by = new Map<string, Dish>();
  const score = (m: Meal) => (m.notes?.trim().length ?? 0) * 10 + m.ingredients.length;
  for (const m of meals) {
    if (m.status === 'skipped' || !m.title.trim()) continue;
    const key = m.title.trim().toLowerCase();
    const saved = m.status === 'saved';
    const d = by.get(key);
    if (!d) { by.set(key, { key, title: m.title.trim(), best: m, times: saved ? 0 : 1, last: m.date, savedOnly: saved }); continue; }
    if (!saved) d.times++;
    d.savedOnly = d.savedOnly && saved;
    if (m.date > d.last) { d.last = m.date; d.title = m.title.trim(); }
    if (score(m) > score(d.best)) d.best = m;
  }
  return [...by.values()].sort((a, b) => b.last.localeCompare(a.last));
}

// The full meal history (kept while the app is open). Saving or changing a meal patches it, so Your dishes stays current.
const allMealsListeners = new Set<() => void>();
function patchAllMeals(householdId: string, change: (ms: Meal[]) => Meal[]) {
  const key = `all-meals:${householdId}`;
  const now = cached<Meal[]>(key);
  if (!now) return;
  remember(key, change(now));
  allMealsListeners.forEach((f) => f());
}

/**
 * Every dish ever planned or saved. The app only keeps the last 3 weeks of meals loaded, so this fetches the
 * full history once (kept while the app is open) and merges in the loaded meals, which are fresher.
 */
export function useAllDishes(): Dish[] {
  const { household, meals } = useReadyHousehold();
  const key = `all-meals:${household.id}`;
  const [older, setOlder] = useState<Meal[]>(() => cached<Meal[]>(key) ?? []);
  useEffect(() => {
    let live = true;
    const sync = () => { if (live) setOlder(cached<Meal[]>(key) ?? []); };
    allMealsListeners.add(sync);
    void fetchAll<Meal>((a, b) => db().from('meals').select('*').eq('household_id', household.id).order('date', { ascending: false }).order('id').range(a, b), 5000)
      .then((data) => { if (live) setOlder(remember(key, data)); })
      .catch(() => {});
    return () => { live = false; allMealsListeners.delete(sync); };
  }, [household.id, key]);
  return useMemo(() => {
    const byId = new Map(older.map((m) => [m.id, m]));
    for (const m of meals) byId.set(m.id, m);
    return allDishes([...byId.values()]);
  }, [older, meals]);
}

export function pastTitles(meals: Meal[], limit = 8): Meal[] {
  const seen = new Set<string>();
  const out: Meal[] = [];
  for (const m of [...meals].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = m.title.trim().toLowerCase();
    if (seen.has(key) || m.status === 'skipped') continue;
    seen.add(key);
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export interface MealInput {
  date: string;
  title: string;
  notes: string | null;
  servings: number | null;
  ingredients: MealIngredient[];
}

export function useMealActions() {
  const h = useReadyHousehold();
  const actions = useActions();
  const { household, items, entries, meals, setMeals } = h;
  const hid = household.id;

  return useMemo(() => {
    async function saveMeal(input: MealInput, existing?: Meal): Promise<Meal> {
      const row = { date: input.date, title: input.title.trim(), notes: input.notes?.trim() || null, servings: input.servings, ingredients: input.ingredients };
      if (existing) {
        const next = { ...existing, ...row };
        setMeals((ms) => ms.map((m) => (m.id === existing.id ? next : m)));
        try {
          check(await db().from('meals').update(row).eq('id', existing.id));
        } catch (e) {
          setMeals((ms) => ms.map((m) => (m.id === existing.id ? existing : m)));
          throw e;
        }
        patchAllMeals(hid, (ms) => ms.map((m) => (m.id === existing.id ? next : m)));
        return next;
      }
      const meal = check(await db().from('meals').insert({ household_id: hid, ...row, status: 'planned' }).select().single()) as Meal;
      setMeals((ms) => [...ms, meal]);
      patchAllMeals(hid, (ms) => [meal, ...ms]);
      return meal;
    }

    /** Keeps a recipe read from a link or photo in Your dishes (status 'saved': not on the calendar). */
    async function saveRecipe(input: Omit<MealInput, 'date'>): Promise<Meal> {
      const row = { household_id: hid, date: dayKey(new Date()), title: input.title.trim(), notes: input.notes?.trim() || null, servings: input.servings, ingredients: input.ingredients, status: 'saved' };
      const r = await db().from('meals').insert(row).select().single();
      if (r.error) {
        if (r.error.code === '23514') throw new Error('Saving recipes needs a one-time database update: paste saved-recipes.sql into the Supabase SQL editor.');
        throw Object.assign(new Error(r.error.message), { code: r.error.code });
      }
      const meal = r.data as Meal;
      patchAllMeals(hid, (ms) => [meal, ...ms]);
      return meal;
    }

    /** Takes a saved recipe out of Your dishes (planned and cooked meals stay). */
    async function removeRecipe(meal: Meal) {
      check(await db().from('meals').delete().eq('id', meal.id).eq('status', 'saved'));
      patchAllMeals(hid, (ms) => ms.filter((m) => m.id !== meal.id));
    }

    /**
     * Cooking a meal takes one portion of each linked pantry item off its stock;
     * "Not cooked yet" puts it back. Returns the items whose stock changed.
     */
    async function setStatus(meal: Meal, status: Meal['status']): Promise<{ item: Item; used: number }[]> {
      setMeals((ms) => ms.map((m) => (m.id === meal.id ? { ...m, status } : m)));
      try {
        check(await db().from('meals').update({ status }).eq('id', meal.id));
      } catch (e) {
        setMeals((ms) => ms.map((m) => (m.id === meal.id ? meal : m)));
        throw e;
      }
      const dir = status === 'done' && meal.status !== 'done' ? -1 : meal.status === 'done' && status !== 'done' ? 1 : 0;
      if (!dir) return [];
      const changes = cookChanges(meal.ingredients.map((i) => i.item_id), items, dir);
      for (const c of changes) await actions.updateItem(c.item, { stock_qty: c.qty });
      return changes;
    }

    async function removeMeal(meal: Meal) {
      setMeals((ms) => ms.filter((m) => m.id !== meal.id));
      try {
        check(await db().from('meals').delete().eq('id', meal.id));
      } catch (e) {
        setMeals((ms) => [...ms, meal]);
        throw e;
      }
      patchAllMeals(hid, (ms) => ms.filter((m) => m.id !== meal.id));
    }

    /** Moves a meal to another day; whatever was planned there moves to this meal's day. */
    async function swapDays(meal: Meal, day: string) {
      if (day === meal.date) return;
      const other = mealOn(meals, day);
      const from = meal.date;
      setMeals((ms) => ms.map((m) => (m.id === meal.id ? { ...m, date: day } : other && m.id === other.id ? { ...m, date: from } : m)));
      try {
        check(await db().from('meals').update({ date: day }).eq('id', meal.id));
        if (other) check(await db().from('meals').update({ date: from }).eq('id', other.id));
      } catch (e) {
        setMeals((ms) => ms.map((m) => (m.id === meal.id ? meal : other && m.id === other.id ? other : m)));
        throw e;
      }
    }

    /** Puts every missing ingredient on the shopping list. Returns how many were added. */
    async function addMissingToList(meal: Meal): Promise<number> {
      let added = 0;
      for (const ing of meal.ingredients) {
        const { state, item } = ingredientState(ing, items, entries);
        if (state !== 'missing') continue;
        if (item) {
          if (await actions.addItemToList(item)) added++;
        } else {
          await actions.addEntry({ list: 'weekly', name: ing.name.trim(), categoryId: null, qty: { qty: null, unit: null }, estPrice: null, repeat: false, remindLow: false });
          added++;
        }
      }
      return added;
    }

    return { saveMeal, saveRecipe, removeRecipe, setStatus, removeMeal, swapDays, addMissingToList };
  }, [hid, items, entries, meals, setMeals, actions]);
}
