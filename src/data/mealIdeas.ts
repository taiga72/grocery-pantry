/** "Suggest meals": pantry → Gemini ideas. Runs only when the button is tapped; the last ideas are kept on the phone. */
import type { MealIdea, PantryForIdeas } from '../lib/scanApi';
import { qtyText } from '../lib/qty';
import { inPantry } from './pantry';
import type { Category, Item, Location, Meal, MealIngredient } from './types';
import { boughtWithin, linkIngredients } from './meals';

/** Food bought in the last three weeks, newest first (or, before any receipts, what's in the pantry), for meal ideas. */
export function pantryForIdeas(items: Item[], categories: Category[], locations: Location[], now = Date.now()): PantryForIdeas[] {
  const householdCat = new Set(categories.filter((c) => c.kind === 'household').map((c) => c.id));
  const householdLoc = new Set(locations.filter((l) => l.kind === 'household').map((l) => l.id));
  const food = items
    .filter((i) => !i.archived)
    .filter((i) => !(i.category_id && householdCat.has(i.category_id)) && !(i.location_id && householdLoc.has(i.location_id)));
  const recent = food.filter((i) => boughtWithin(i, 21, now) && (i.stock_qty == null || i.stock_qty > 0));
  const pick = recent.length
    ? recent.sort((a, b) => (b.last_bought_at ?? '').localeCompare(a.last_bought_at ?? '') || a.name.localeCompare(b.name))
    : food
      .filter((i) => inPantry(i) && (i.stock_qty == null || i.stock_qty > 0))
      .sort((a, b) => (a.best_before ?? '9999').localeCompare(b.best_before ?? '9999') || a.name.localeCompare(b.name));
  return pick.map((i) => ({
    name: i.name,
    qty: i.stock_qty != null ? (i.stock_unit === '%' ? `${Math.round(i.stock_qty)}% left` : qtyText({ qty: i.stock_qty, unit: i.stock_unit })) : null,
    expires: i.best_before,
  }));
}

/** Titles of recent meals, so the ideas don't repeat them. */
export function recentTitles(meals: Meal[], limit = 12): string[] {
  const seen = new Set<string>();
  return [...meals]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((m) => m.title.trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, limit);
}

/** What a picked idea fills into the meal sheet. Steps go into the notes, one per line, after a short summary. */
export function ideaToMeal(idea: MealIdea, items: Item[]): { title: string; notes: string; ingredients: MealIngredient[] } {
  const summary = [idea.minutes ? `${Math.round(idea.minutes)} min` : null, idea.why?.trim() || null].filter(Boolean).join(' · ');
  const steps = idea.steps.filter((s) => s.trim()).map((s, i) => `${i + 1}. ${s.trim()}`);
  return {
    title: idea.title.trim(),
    notes: [summary, ...steps].filter(Boolean).join('\n'),
    ingredients: linkIngredients(idea.ingredients.map((x) => x.name), items),
  };
}

export interface SavedIdeas {
  at: string;
  wish: string;
  ideas: MealIdea[];
}

const key = (householdId: string) => `meal-ideas:${householdId}`;

export function loadIdeas(householdId: string): SavedIdeas | null {
  try {
    const raw = localStorage.getItem(key(householdId));
    const v = raw ? (JSON.parse(raw) as SavedIdeas) : null;
    return v && Array.isArray(v.ideas) ? v : null;
  } catch {
    return null;
  }
}

export function saveIdeas(householdId: string, v: SavedIdeas | null) {
  try {
    if (v) localStorage.setItem(key(householdId), JSON.stringify(v));
    else localStorage.removeItem(key(householdId));
  } catch {
    // private mode: ideas just aren't remembered
  }
}
