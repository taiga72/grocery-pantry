import { apiUrl } from './apiBase';
import { supabase } from './supabase';
import type { PreparedImage } from './image';

/** Shapes returned by /api/scan (see api/scan.ts). */
export interface ParsedReceiptLine {
  raw_text: string;
  name: string;
  kind: 'item' | 'discount' | 'fee';
  qty: number | null;
  unit_price: number | null;
  weight_kg: number | null;
  line_total: number;
  matched_item: string | null;
  tag: string | null;
  barcode?: string | null;
  storage?: 'fridge' | 'freezer' | 'cupboard' | 'counter' | 'household' | null;
  food_group?: string | null;
}
export interface ParsedReceipt {
  store: string | null;
  branch: string | null;
  purchased_on: string | null;
  total: number | null;
  lines: ParsedReceiptLine[];
  notes: string | null;
}
export interface ParsedPriceTag {
  name: string;
  price: number;
  per_unit: 'pc' | 'kg' | 'pack';
  size: string | null;
  barcode: string | null;
  matched_item: string | null;
  store: string | null;
}
export interface ParsedProduct {
  name: string;
  matched_item: string | null;
  count: number | null;
  size: string | null;
  storage: 'fridge' | 'freezer' | 'cupboard' | 'counter' | 'household';
  best_before: string | null;
  barcode: string | null;
}
export type BarcodeLookup = { found: false } | { found: true; name: string; brand: string | null; quantity: string | null };

async function post<T>(body: unknown): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  let res: Response;
  try {
    res = await fetch(apiUrl('/api/scan'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(130_000),
    });
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? 'Reading took too long. Try again.' : "Couldn't reach the server. Check your connection.");
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    // e.g. the Vite dev server, which has no /api
  }
  if (!res.ok || 'error' in json) {
    throw new Error(typeof json.error === 'string' ? json.error : `Scanning isn't available here (${res.status}).`);
  }
  return json as T;
}

const strip = (imgs: PreparedImage[]) => imgs.map(({ media_type, data }) => ({ media_type, data }));

export async function readReceipt(images: PreparedImage[], items: string[]): Promise<ParsedReceipt> {
  return (await post<{ result: ParsedReceipt }>({ mode: 'receipt', images: strip(images), items })).result;
}

export async function readPriceTag(image: PreparedImage, items: string[]): Promise<ParsedPriceTag> {
  return (await post<{ result: ParsedPriceTag }>({ mode: 'price_tag', images: strip([image]), items })).result;
}

export async function readProduct(image: PreparedImage, items: string[]): Promise<ParsedProduct> {
  return (await post<{ result: ParsedProduct }>({ mode: 'product', images: strip([image]), items })).result;
}

/** Every product in one photo (a haul on the counter, a shelf). */
export async function readProducts(image: PreparedImage, items: string[]): Promise<ParsedProduct[]> {
  return (await post<{ result: { products: ParsedProduct[] } }>({ mode: 'products', images: strip([image]), items })).result.products ?? [];
}

export function lookupBarcode(code: string): Promise<BarcodeLookup> {
  return post<BarcodeLookup>({ mode: 'barcode', code });
}

export interface MealIdea {
  title: string;
  why: string;
  minutes: number | null;
  ingredients: { name: string; from_pantry: boolean }[];
  steps: string[];
}

export interface PantryForIdeas {
  name: string;
  qty?: string | null;
  expires?: string | null;
}

export async function suggestMeals(pantry: PantryForIdeas[], recent: string[], wish: string, today: string): Promise<MealIdea[]> {
  const r = await post<{ result: { ideas: MealIdea[] } }>({ mode: 'meal_ideas', pantry, recent, wish, today });
  return r.result.ideas ?? [];
}

export interface RecipeSteps {
  minutes: number | null;
  steps: string[];
}

/** Cooking steps for a planned dish that has none (Gemini, only when asked). */
export async function writeRecipeSteps(title: string, ingredients: string[], servings: number | null): Promise<RecipeSteps> {
  return (await post<{ result: RecipeSteps }>({ mode: 'recipe_steps', title, ingredients, servings })).result;
}

export interface ParsedRecipe {
  found: boolean;
  title: string;
  servings: number | null;
  minutes: number | null;
  ingredients: { name: string; amount: string | null }[];
  steps: string[];
}

/** A recipe copied from a web page link, or from photos / screenshots (cookbook page, a post's caption). */
export async function readRecipe(from: { url: string } | { images: PreparedImage[] }): Promise<ParsedRecipe> {
  const body = 'url' in from ? { mode: 'recipe', url: from.url } : { mode: 'recipe', images: strip(from.images) };
  return (await post<{ result: ParsedRecipe }>(body)).result;
}

export interface Swap { missing: string; use: string[]; how: string }

/** Swaps from the pantry for missing ingredients (Gemini, only when asked). */
export async function findSwaps(dish: string, missing: string[], pantry: string[]): Promise<Swap[]> {
  return (await post<{ result: { swaps: Swap[] } }>({ mode: 'swaps', dish, missing, pantry })).result.swaps ?? [];
}
