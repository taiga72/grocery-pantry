/**
 * POST /api/scan — reads receipts and price tags with Claude, and looks up barcodes.
 *
 * Photos are read by Gemini when GEMINI_API_KEY is set (default model gemini-3.8-flash, override
 * with GEMINI_MODEL), otherwise by Claude when ANTHROPIC_API_KEY is set. Keys live only here, in the
 * Vercel environment.
 * Callers must send their Supabase session token and belong to a household, so the
 * endpoint can't be used by strangers to spend the household's API credit.
 *
 * Body (JSON):
 *   { mode: 'receipt',   images: [{ media_type, data }], items?: string[] }
 *   { mode: 'price_tag', images: [{ media_type, data }], items?: string[] }
 *   { mode: 'product',   images: [{ media_type, data }], items?: string[] }
 *   { mode: 'products',  images: [{ media_type, data }], items?: string[] }   every product in the photo
 *   { mode: 'barcode',   code: string }
 *   { mode: 'recipe_steps', title, ingredients?: string[], servings? }  -> { minutes, steps[] }
 *   { mode: 'recipe', url } or { mode: 'recipe', images }  -> a recipe read from a web page or photos/screenshots
 *   { mode: 'swaps', dish, missing: string[], pantry: string[] }  -> { swaps: [{ missing, use[], how }] } from the pantry
 *   { mode: 'meal_ideas', pantry: [{ name, qty?, expires? }], recent?: string[], wish?: string }
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { ApiError as GeminiApiError, GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const MODEL = 'claude-opus-5-5';
export const GEMINI_MODEL = 'gemini-3.8-flash';
const MAX_IMAGES = 4;
const MAX_ITEM_NAMES = 400;

// ---------------------------------------------------------------- schemas

export const ReceiptLineSchema = z.object({
  raw_text: z.string().describe('The line exactly as printed, including any quantity/weight line under it, joined with a space'),
  name: z.string().describe('Short, friendly product name a person would write on a shopping list, e.g. "Bananas, lakatan", "Eggs, premium", "Grated parmesan"'),
  kind: z.enum(['item', 'discount', 'fee']).describe('item = a product; discount = a negative adjustment; fee = bag fee, service charge, etc.'),
  qty: z.number().nullable().describe('Number of pieces/packs bought; null for items sold by weight'),
  unit_price: z.number().nullable().describe('Price per piece, or per kg for items sold by weight'),
  weight_kg: z.number().nullable().describe('Weight in kg for items sold by weight (e.g. 1.172 from "1.172 x P190.00"), else null'),
  line_total: z.number().describe('Amount charged for this line in pesos; negative for discounts'),
  matched_item: z.string().nullable().describe('Exact name from the household item list that this product is, or null if none fits'),
  tag: z.enum(['Snack', 'Processed meat', 'Household', 'Drinks', 'Personal care', 'Other']).nullable()
    .describe('Only for products that are NOT matched to the household item list; null when matched_item is set'),
  barcode: z.string().nullable().optional().describe('The product barcode digits printed on this line (8 to 14 digits, keep leading zeros), else null'),
  storage: z.enum(['fridge', 'freezer', 'cupboard', 'counter', 'household']).nullable().optional()
    .describe('Where this product is usually kept at home: fridge, freezer, cupboard, counter (fresh fruit, bread), or household (cleaning, toiletries, non-food)'),
  food_group: z.enum(['Protein', 'Vegetables', 'Fruit', 'Staples', 'Dairy', 'Snacks', 'Condiments', 'Drinks', 'Household']).nullable().optional()
    .describe('Rough group for this product'),
});

export const ReceiptSchema = z.object({
  store: z.string().nullable().describe('Store name, e.g. "The Marketplace", "S&R"'),
  branch: z.string().nullable().describe('Branch or mall, e.g. "Robinsons Galleria Cebu"'),
  purchased_on: z.string().nullable().describe('Purchase date as YYYY-MM-DD, only from a date printed on the receipt; null if none is readable'),
  total: z.number().nullable().describe('Amount due / total as printed'),
  lines: z.array(ReceiptLineSchema),
  notes: z.string().nullable().describe('Anything the person should double-check (blurry lines, cut-off receipt), else null'),
});

export const PriceTagSchema = z.object({
  name: z.string().describe('Short, friendly product name'),
  price: z.number().describe('Shelf price in pesos'),
  per_unit: z.enum(['pc', 'kg', 'pack']).describe('What the price is for: one piece, one kg, or one pack'),
  size: z.string().nullable().describe('Pack size as printed, e.g. "500 g", "1 L"'),
  barcode: z.string().nullable().describe('Digits of the barcode if printed on the tag, else null'),
  matched_item: z.string().nullable().describe('Exact name from the household item list, or null'),
  store: z.string().nullable(),
});

export const ProductSchema = z.object({
  name: z.string().describe('Short, friendly product name a person would write on a shopping list, e.g. "Fresh milk", "Eggs", "Dishwashing liquid"; add the brand only when it matters, e.g. "Eden cheese"'),
  matched_item: z.string().nullable().describe('Exact name from the household item list when the photo clearly shows that item, else null'),
  count: z.number().nullable().describe('How many of this product are in the photo, counted the way a household counts stock: cartons, cans, bottles, packs, or single pieces (a full tray of eggs is 30, a dozen pack is 12); null if unclear'),
  size: z.string().nullable().describe('Pack size as printed, e.g. "1 L", "500 g", "30 pcs"; null if not visible'),
  storage: z.enum(['fridge', 'freezer', 'cupboard', 'counter', 'household']).describe('Where this product is usually kept at home'),
  best_before: z.string().nullable().describe('Best-before or expiry date as YYYY-MM-DD, only if printed and readable; else null'),
  barcode: z.string().nullable().describe('Barcode digits if printed under the barcode and readable, else null'),
});

export const ProductsSchema = z.object({
  products: z.array(ProductSchema).describe('One entry per different product in the photo, biggest or most visible first'),
});

export const MealIdeasSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string().describe('Dish name a home cook would say, e.g. "Chicken curry with rice"'),
      why: z.string().describe('One short sentence on why it fits: which pantry items it uses, especially ones expiring soon'),
      minutes: z.number().nullable().describe('Rough total cooking time in minutes'),
      ingredients: z.array(
        z.object({
          name: z.string().describe('Ingredient name; for pantry items use the exact pantry name'),
          from_pantry: z.boolean().describe('true if it is on the pantry list given'),
        }),
      ),
      steps: z.array(z.string()).describe('3 to 6 short cooking steps'),
    }),
  ),
});

export const RecipeStepsSchema = z.object({
  minutes: z.number().nullable().describe('Rough total time in minutes, prep included'),
  steps: z.array(z.string()).describe('4 to 8 short steps in order. Put cooking times in the step as numbers, e.g. "Simmer for 15 minutes".'),
});

export const RecipeSchema = z.object({
  found: z.boolean().describe('false when there is no recipe in what was given'),
  title: z.string().describe('The dish name only, e.g. "Chicken adobo" (no site name, no "Best ever", no emojis)'),
  servings: z.number().nullable(),
  minutes: z.number().nullable().describe('Total time in minutes if the recipe says it or it is clear, else null'),
  ingredients: z.array(z.object({
    name: z.string().describe('Short shopping-list name, e.g. "Pork belly", "Soy sauce", "Calamansi". No amounts or prep words.'),
    amount: z.string().nullable().describe('Amount as written, e.g. "500 g", "2 tbsp", "1 thumb, sliced"'),
  })),
  steps: z.array(z.string()).describe('The recipe steps in order, one action or two per step. Empty if the recipe has no method.'),
});

export const SwapsSchema = z.object({
  swaps: z.array(z.object({
    missing: z.string().describe('The missing ingredient, exactly as given'),
    use: z.array(z.string()).describe('Pantry items to use instead, copied exactly from the pantry list'),
    how: z.string().describe('One short line on how to use them, e.g. "Use the same amount of light soy sauce plus a pinch of salt"'),
  })),
});

export type ParsedReceipt = z.infer<typeof ReceiptSchema>;
export type Swaps = z.infer<typeof SwapsSchema>;
export type ParsedRecipe = z.infer<typeof RecipeSchema>;
export type RecipeSteps = z.infer<typeof RecipeStepsSchema>;
export type MealIdeas = z.infer<typeof MealIdeasSchema>;
export type ParsedPriceTag = z.infer<typeof PriceTagSchema>;
export type ParsedProduct = z.infer<typeof ProductSchema>;
export type ParsedProducts = z.infer<typeof ProductsSchema>;

// ---------------------------------------------------------------- prompts

const SYSTEM = `You read grocery receipts, shelf price tags and product photos for a two-person household in Cebu, Philippines.
Prices are in Philippine pesos (₱, often printed as P or PHP). They usually shop at The Marketplace and S&R.

Receipt conventions:
- Product names are abbreviated and often upper-case ("CARMEL SUN GRATED PA", "fs banana lacatan").
- Items sold by weight have a second line like "1.172 x P190.00": that is 1.172 kg at ₱190.00/kg. Join it into the same line.
- Multi-buys look like "2 x P54.50": qty 2, unit_price 54.50.
- Ignore subtotal, VAT, VATable sales, tendered cash, change, points, card numbers and other non-product lines.
- Some receipts print the product barcode on each line (e.g. "CHEEZY RED HOT CHEES 65.00 V 04000007336368"): copy those digits into barcode.
- Keep discounts as their own lines with kind "discount" and a negative line_total.
- purchased_on: use only a date printed as a date (e.g. "12/03/26 14:22"). Never work it out from MIN, serial, permit, TIN or
  transaction numbers. Philippine receipts usually print MM/DD/YY. If no date is readable, use null and say so in notes.
- Copy amounts exactly as printed. If a number is unreadable, give your best reading and mention it in notes.

Matching: you are given the household's item list. Set matched_item to the exact list name when the product is clearly that item
(e.g. "bf fresh egg premium" is "Eggs"; "fs banana lacatan" is "Bananas"). Different products in the same family do not match
(chocolate milk is not "Milk" unless the list says so). When nothing fits, leave matched_item null and pick a tag.
For every product also say where it is usually kept at home (storage) and its rough food_group, so new products can be
put in the right place in the pantry (e.g. coconut milk in a carton: cupboard, Condiments; chicken fillet: fridge, Protein).`;

const MEAL_SYSTEM = `You suggest home-cooked dinners for a two-person household in Cebu, Philippines.
They cook everyday Filipino and Asian home food (adobo, tinola, sinigang, curry, ginisa, stir-fries, pasta) and shop at
The Marketplace and S&R. Suggest dishes that mainly use what is already in their pantry, need at most two or three things
they don't have, and use up items that expire soon first. Basic seasonings (salt, pepper, oil, soy sauce, vinegar, garlic,
onion) can be assumed only if they are on the pantry list; otherwise count them as missing. Keep dishes realistic for a
weeknight. Don't repeat the meals they cooked recently. Write in plain, friendly English.`;

const RECIPE_SYSTEM = `You write short, clear home-cooking steps for a two-person household in Cebu, Philippines.
Write each step as one or two plain sentences a home cook can follow at the stove. Whenever a step involves waiting
(boiling, simmering, frying, resting, baking, marinating), say how long as a number with a unit, e.g. "Simmer for 15 minutes"
or "Fry 3 to 4 minutes per side". Use the ingredients given; you may add basic seasonings. Keep it to a weeknight-friendly method.`;

const RECIPE_READ_SYSTEM = `You copy recipes into a home cooking app for a two-person household in Cebu, Philippines.
You are given a recipe web page (or its structured recipe data), or photos: a cookbook page, a handwritten card, or
screenshots of a social media post and its caption. Copy the recipe faithfully: keep the author's ingredients, amounts and
method. Don't invent ingredients or steps that aren't there. Tidy the steps into clear sentences, one or two actions each,
and whenever a step involves waiting (boiling, simmering, frying, resting, baking, marinating) keep the time as a number
with a unit, e.g. "Simmer for 15 minutes". Ingredient names are short shopping-list names in English, keeping common
Filipino names (kangkong, calamansi, sitaw, patis); put the amount and prep ("minced", "cut into cubes") in amount.
If the text or photos hold no recipe, set found to false.`;

const SWAP_SYSTEM = `You help a home cook in Cebu, Philippines make a dish with what they already have.
For each missing ingredient, suggest a swap ONLY from their pantry list, and only when it works for that dish
(light soy sauce for soy sauce, patis for fish sauce, calamansi for lemon, evaporated milk for cream in a sauce).
Copy pantry names exactly. Basic water is always available. Leave out a missing ingredient when nothing in the pantry
is a fair swap; don't stretch (no ketchup for tomatoes in sinigang). Keep each "how" to one short, practical line.`;

export function swapsText(dish: string, missing: string[], pantry: string[]): string {
  const clean = (xs: string[], n: number) => xs.filter((x) => typeof x === 'string' && x.trim()).slice(0, n).map((x) => `- ${x.trim().slice(0, 80)}`);
  return [
    `Dish: ${dish.trim().slice(0, 120) || 'a home-cooked dish'}`,
    `Missing:\n${clean(missing, 30).join('\n')}`,
    `Pantry (what they have):\n${clean(pantry, 250).join('\n') || '(nothing recorded)'}`,
    'Suggest swaps from the pantry for the missing ingredients.',
  ].join('\n\n');
}

export function recipeStepsText(title: string, ingredients: string[] = [], servings: number | null = null): string {
  const ings = ingredients.filter((x) => typeof x === 'string' && x.trim()).slice(0, 40).map((x) => `- ${x.trim().slice(0, 80)}`);
  return [
    `Dish: ${title.trim().slice(0, 120)}`,
    servings ? `Servings: ${Math.round(servings)}` : 'Servings: 2',
    ings.length ? `Ingredients they have planned:\n${ings.join('\n')}` : '',
    'Write the cooking steps.',
  ].filter(Boolean).join('\n\n');
}

const MAX_PANTRY = 150;

export interface PantryInput {
  name: string;
  qty?: string | null;
  expires?: string | null;
}

export function mealIdeasText(pantry: PantryInput[], recent: string[] = [], wish = '', today = new Date().toISOString().slice(0, 10)): string {
  const lines = pantry
    .filter((p) => p && typeof p.name === 'string' && p.name.trim())
    .slice(0, MAX_PANTRY)
    .map((p) => `- ${p.name.trim().slice(0, 80)}${p.qty ? ` (${String(p.qty).slice(0, 30)})` : ''}${p.expires ? `, best before ${String(p.expires).slice(0, 10)}` : ''}`);
  const past = recent.filter((r) => typeof r === 'string' && r.trim()).slice(0, 20).map((r) => r.trim().slice(0, 80));
  return [
    `Today is ${today}.`,
    `Pantry:\n${lines.length ? lines.join('\n') : '(nothing recorded)'}`,
    past.length ? `Cooked recently (don't repeat): ${past.join('; ')}` : '',
    wish.trim() ? `They'd like: ${wish.trim().slice(0, 200)}` : '',
    'Suggest 4 different dinners for two.',
  ].filter(Boolean).join('\n\n');
}

function itemListText(items: string[] | undefined): string {
  const names = (items ?? []).filter((s) => typeof s === 'string' && s.trim()).slice(0, MAX_ITEM_NAMES);
  return names.length ? `Household item list:\n${names.map((n) => `- ${n}`).join('\n')}` : 'Household item list: (empty)';
}

// ---------------------------------------------------------------- recipe pages

const SOCIAL_HOSTS = /(^|\.)(instagram\.com|instagr\.am|tiktok\.com|facebook\.com|fb\.watch|fb\.com|threads\.net|threads\.com)$/i;
const MAX_PAGE_BYTES = 3_000_000;
const MAX_PAGE_TEXT = 40_000;

/** Checks a pasted link: http(s), a public host name, not a social app that hides posts behind a login. */
export function recipeUrl(raw: unknown): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw new ScanError(400, "That doesn't look like a link. Copy the whole address, starting with https://");
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ScanError(400, 'Only web links (https://…) can be read.');
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':')) {
    throw new ScanError(400, "That link can't be read.");
  }
  if (SOCIAL_HOSTS.test(host)) {
    throw new ScanError(422, "Instagram, TikTok and Facebook don't let apps read their posts. Screenshot the caption and add the screenshots instead.");
  }
  return url;
}

const decodeEntities = (t: string) => t
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#x27;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

type Json = Record<string, unknown>;
function isRecipe(x: unknown): x is Json {
  if (!x || typeof x !== 'object') return false;
  const t = (x as Json)['@type'];
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'));
}
function findRecipe(x: unknown): Json | null {
  if (Array.isArray(x)) { for (const y of x) { const r = findRecipe(y); if (r) return r; } return null; }
  if (!x || typeof x !== 'object') return null;
  if (isRecipe(x)) return x;
  const o = x as Json;
  return findRecipe(o['@graph']) ?? findRecipe(o.mainEntity) ?? null;
}
function stepTexts(x: unknown): string[] {
  if (!x) return [];
  if (typeof x === 'string') return [decodeEntities(x.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()].filter(Boolean);
  if (Array.isArray(x)) return x.flatMap(stepTexts);
  const o = x as Json;
  if (o.itemListElement) return [...(typeof o.name === 'string' ? [`${o.name}:`] : []), ...stepTexts(o.itemListElement)];
  return stepTexts(o.text ?? o.name);
}

/** The schema.org Recipe most recipe sites embed in the page, as plain text; null when the page has none. */
export function structuredRecipe(html: string): string | null {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const r = findRecipe(data);
    if (!r) continue;
    const ings = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : []).map((x) => decodeEntities(String(x)).trim()).filter(Boolean);
    const steps = stepTexts(r.recipeInstructions);
    if (!ings.length && !steps.length) continue;
    const y = Array.isArray(r.recipeYield) ? r.recipeYield[0] : r.recipeYield;
    return [
      `Recipe: ${decodeEntities(String(r.name ?? '')).trim()}`,
      y ? `Yield: ${String(y)}` : '',
      r.totalTime ? `Total time: ${String(r.totalTime)}` : r.cookTime ? `Cook time: ${String(r.cookTime)}` : '',
      `Ingredients:\n${ings.map((i) => `- ${i}`).join('\n')}`,
      `Method:\n${steps.map((t, i) => `${i + 1}. ${t}`).join('\n')}`,
    ].filter(Boolean).join('\n\n').slice(0, MAX_PAGE_TEXT);
  }
  return null;
}

/** A page without structured data, as readable text: title, description, then the body without scripts and menus. */
export function pageText(html: string): string {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
  const desc = [...html.matchAll(/<meta[^>]+(?:name|property)=["'](?:description|og:description|og:title)["'][^>]*>/gi)]
    .map((m) => m[0].match(/content=["']([\s\S]*?)["']/i)?.[1] ?? '').filter(Boolean);
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/li|\/h\d|\/div|\/tr)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, ' ');
  const clean = (t: string) => decodeEntities(t).replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();
  return [clean(title), ...desc.map(clean), clean(body)].filter(Boolean).join('\n').slice(0, MAX_PAGE_TEXT);
}

/** Fetches a recipe link and returns the text to read (structured recipe data when the page has it). */
export async function fetchRecipePage(url: URL, fetcher: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try {
    res = await fetcher(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KusinaRecipeReader/1.0)', Accept: 'text/html,application/xhtml+xml' },
    });
  } catch {
    throw new ScanError(422, "Couldn't open that link. Check it opens in Safari, or add a screenshot instead.");
  }
  if (res.url) recipeUrl(res.url); // a redirect into Instagram etc. gets the same message
  if (!res.ok) throw new ScanError(422, `That site wouldn't share the page (error ${res.status}). Add a screenshot of the recipe instead.`);
  const type = res.headers.get('content-type') ?? '';
  if (type && !/html|xml|text/i.test(type)) throw new ScanError(422, "That link isn't a web page. Add a screenshot of the recipe instead.");
  const buf = await res.arrayBuffer();
  const html = new TextDecoder().decode(buf.byteLength > MAX_PAGE_BYTES ? buf.slice(0, MAX_PAGE_BYTES) : buf);
  const text = structuredRecipe(html) ?? pageText(html);
  if (text.length < 40) throw new ScanError(422, "That page has no text to read. Add a screenshot of the recipe instead.");
  return `Web page: ${url.hostname}\n\n${text}`;
}

// ---------------------------------------------------------------- Claude

type ImageInput = { media_type: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };

export class ScanError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function validateImages(images: unknown): ImageInput[] {
  if (!Array.isArray(images) || images.length === 0) throw new ScanError(400, 'No photo was sent.');
  if (images.length > MAX_IMAGES) throw new ScanError(400, `At most ${MAX_IMAGES} photos per scan.`);
  return images.map((img) => {
    const i = img as Partial<ImageInput>;
    if (!i || typeof i.data !== 'string' || !['image/jpeg', 'image/png', 'image/webp'].includes(i.media_type as string)) {
      throw new ScanError(400, 'Photos must be JPEG, PNG or WebP.');
    }
    return { media_type: i.media_type!, data: i.data.replace(/^data:[^,]+,/, '') };
  });
}

/** Minimal surface of the SDK we use, so tests can pass a fake. */
export interface ClaudeLike {
  beta: { messages: { parse: Anthropic['beta']['messages']['parse'] } };
}

export async function readImages<T>(
  client: ClaudeLike,
  mode: ImageMode,
  images: ImageInput[],
  items: string[] | undefined,
): Promise<T> {
  const schema = schemaFor(mode);
  const ask = askText(mode, images.length);
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          ...images.map((img) => ({ type: 'image' as const, source: { type: 'base64' as const, ...img } })),
          { type: 'text' as const, text: `${itemListText(items)}\n\n${ask}` },
        ],
      },
    ],
  });
  if (response.stop_reason === 'refusal') throw new ScanError(422, "Couldn't read that photo. Try another one.");
  if (response.stop_reason === 'max_tokens') throw new ScanError(422, 'That receipt is too long to read in one go. Try it in two scans.');
  if (!response.parsed_output) throw new ScanError(502, "Couldn't read that photo. Try again.");
  return response.parsed_output as T;
}

type ImageMode = 'receipt' | 'price_tag' | 'product' | 'products';

function schemaFor(mode: ImageMode) {
  return mode === 'receipt' ? ReceiptSchema : mode === 'price_tag' ? PriceTagSchema : mode === 'products' ? ProductsSchema : ProductSchema;
}

function askText(mode: ImageMode, photos: number) {
  if (mode === 'products') return 'List every different grocery or household product in this photo so they can be added to a home pantry: one entry per product, with how many of it there are. Skip things that are not groceries or household supplies (furniture, the bag, the counter). If the same product appears several times, give one entry with the total count.';
  if (mode === 'product') return 'Name the grocery or household product in this photo so it can be added to a home pantry. If several different products are shown, describe the main one.';
  return mode === 'receipt'
    ? `Read this receipt${photos > 1 ? ` (${photos} photos of the same receipt, top to bottom; don't count overlapping lines twice)` : ''}. Return every product line in printed order.`
    : 'Read this shelf price tag.';
}

// ---------------------------------------------------------------- Gemini

/** Minimal surface of @google/genai we use, so tests can pass a fake. */
export interface GeminiLike {
  models: { generateContent: GoogleGenAI['models']['generateContent'] };
}

export function geminiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

export async function readImagesGemini<T>(
  ai: GeminiLike,
  mode: ImageMode,
  images: ImageInput[],
  items: string[] | undefined,
  model = GEMINI_MODEL,
): Promise<T> {
  const schema = schemaFor(mode);
  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          ...images.map((img) => ({ inlineData: { mimeType: img.media_type, data: img.data } })),
          { text: `${itemListText(items)}\n\n${askText(mode, images.length)}` },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM,
      responseMimeType: 'application/json',
      responseJsonSchema: geminiSchema(schema),
    },
  });
  const finish = response.candidates?.[0]?.finishReason;
  if (finish === 'MAX_TOKENS') throw new ScanError(422, 'That receipt is too long to read in one go. Try it in two scans.');
  const text = response.text;
  if (!text) throw new ScanError(422, "Couldn't read that photo. Try another one.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ScanError(502, "Couldn't read that photo. Try again.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ScanError(502, "Couldn't read that photo. Try again.");
  return parsed.data as T;
}

// ---------------------------------------------------------------- meal ideas (text only)

export async function mealIdeasClaude(client: ClaudeLike, text: string): Promise<MealIdeas> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(MealIdeasSchema) },
    system: MEAL_SYSTEM,
    messages: [{ role: 'user', content: text }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new ScanError(502, "Couldn't come up with ideas. Try again.");
  return response.parsed_output as MealIdeas;
}

export async function mealIdeasGemini(ai: GeminiLike, text: string, model = GEMINI_MODEL): Promise<MealIdeas> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text }] }],
    config: { systemInstruction: MEAL_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: geminiSchema(MealIdeasSchema) },
  });
  let json: unknown;
  try {
    json = JSON.parse(response.text ?? '');
  } catch {
    throw new ScanError(502, "Couldn't come up with ideas. Try again.");
  }
  const parsed = MealIdeasSchema.safeParse(json);
  if (!parsed.success) throw new ScanError(502, "Couldn't come up with ideas. Try again.");
  return parsed.data;
}

/** Reads a recipe from page text, or from photos (text may be empty then). */
export async function readRecipeGemini(ai: GeminiLike, text: string, images: ImageInput[] = [], model = GEMINI_MODEL): Promise<ParsedRecipe> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [
      ...images.map((img) => ({ inlineData: { mimeType: img.media_type, data: img.data } })),
      { text: text || `Copy the recipe from ${images.length > 1 ? `these ${images.length} photos (they are parts of one recipe, in order)` : 'this photo'}.` },
    ] }],
    config: { systemInstruction: RECIPE_READ_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: geminiSchema(RecipeSchema) },
  });
  let json: unknown;
  try {
    json = JSON.parse(response.text ?? '');
  } catch {
    throw new ScanError(502, "Couldn't read the recipe. Try again.");
  }
  const parsed = RecipeSchema.safeParse(json);
  if (!parsed.success) throw new ScanError(502, "Couldn't read the recipe. Try again.");
  return parsed.data;
}

export async function readRecipeClaude(client: ClaudeLike, text: string, images: ImageInput[] = []): Promise<ParsedRecipe> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(RecipeSchema) },
    system: RECIPE_READ_SYSTEM,
    messages: [{ role: 'user', content: [
      ...images.map((img) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: img.media_type, data: img.data } })),
      { type: 'text' as const, text: text || 'Copy the recipe from these photos.' },
    ] }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new ScanError(502, "Couldn't read the recipe. Try again.");
  return response.parsed_output as ParsedRecipe;
}

export async function swapsGemini(ai: GeminiLike, text: string, model = GEMINI_MODEL): Promise<Swaps> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text }] }],
    config: { systemInstruction: SWAP_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: geminiSchema(SwapsSchema) },
  });
  let json: unknown;
  try {
    json = JSON.parse(response.text ?? '');
  } catch {
    throw new ScanError(502, "Couldn't look for swaps. Try again.");
  }
  const parsed = SwapsSchema.safeParse(json);
  if (!parsed.success) throw new ScanError(502, "Couldn't look for swaps. Try again.");
  return parsed.data;
}

export async function swapsClaude(client: ClaudeLike, text: string): Promise<Swaps> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(SwapsSchema) },
    system: SWAP_SYSTEM,
    messages: [{ role: 'user', content: text }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new ScanError(502, "Couldn't look for swaps. Try again.");
  return response.parsed_output as Swaps;
}

export async function recipeStepsClaude(client: ClaudeLike, text: string): Promise<RecipeSteps> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(RecipeStepsSchema) },
    system: RECIPE_SYSTEM,
    messages: [{ role: 'user', content: text }],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) throw new ScanError(502, "Couldn't write the steps. Try again.");
  return response.parsed_output as RecipeSteps;
}

export async function recipeStepsGemini(ai: GeminiLike, text: string, model = GEMINI_MODEL): Promise<RecipeSteps> {
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text }] }],
    config: { systemInstruction: RECIPE_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: geminiSchema(RecipeStepsSchema) },
  });
  let json: unknown;
  try {
    json = JSON.parse(response.text ?? '');
  } catch {
    throw new ScanError(502, "Couldn't write the steps. Try again.");
  }
  const parsed = RecipeStepsSchema.safeParse(json);
  if (!parsed.success || !parsed.data.steps.length) throw new ScanError(502, "Couldn't write the steps. Try again.");
  return parsed.data;
}

// ---------------------------------------------------------------- Open Food Facts

export async function lookupBarcode(code: string, fetchImpl: typeof fetch = fetch) {
  if (!/^\d{6,14}$/.test(code)) throw new ScanError(400, "That doesn't look like a barcode.");
  const url = `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_en,generic_name,brands,quantity`;
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'GroceryPantry/0.4 (household grocery app)' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return { found: false as const };
    const body = (await res.json()) as { status?: number | string; product?: Record<string, string | undefined> };
    const p = body.product;
    if (!p || body.status === 0 || body.status === 'failure') return { found: false as const };
    const name = (p.product_name_en || p.product_name || p.generic_name || '').trim();
    const brand = (p.brands || '').split(',')[0]?.trim() || null;
    if (!name && !brand) return { found: false as const };
    return { found: true as const, name: name || brand!, brand, quantity: p.quantity?.trim() || null };
  } catch {
    return { found: false as const };
  }
}

// ---------------------------------------------------------------- auth

async function requireMember(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new ScanError(500, 'The server is missing its Supabase settings.');
  if (!token) throw new ScanError(401, 'Please sign in again.');
  const sb = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: user, error } = await sb.auth.getUser(token);
  if (error || !user.user) throw new ScanError(401, 'Please sign in again.');
  const { data: rows } = await sb.from('household_members').select('household_id').limit(1);
  if (!rows?.length) throw new ScanError(403, 'Join a household first.');
}

// ---------------------------------------------------------------- handler

export const APP_ORIGIN = 'capacitor://localhost';

/** Lets the iPhone app (and only it) call this from another origin. Same-site web requests need nothing. */
export function corsHeaders(origin: string | null): Record<string, string> {
  if (origin !== APP_ORIGIN) return {};
  return {
    'Access-Control-Allow-Origin': APP_ORIGIN,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

export async function OPTIONS(request: Request): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get('Origin')) });
}

export async function POST(request: Request): Promise<Response> {
  const res = await handle(request);
  for (const [k, v] of Object.entries(corsHeaders(request.headers.get('Origin')))) res.headers.set(k, v);
  return res;
}

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function handle(request: Request): Promise<Response> {
  try {
    await requireMember(request);
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      throw new ScanError(400, 'Bad request.');
    }
    const mode = body.mode;
    if (mode === 'barcode') {
      return json(await lookupBarcode(String(body.code ?? '').trim()));
    }
    if (mode !== 'receipt' && mode !== 'price_tag' && mode !== 'product' && mode !== 'products' && mode !== 'meal_ideas' && mode !== 'recipe_steps' && mode !== 'recipe' && mode !== 'swaps') throw new ScanError(400, 'Unknown scan mode.');
    const geminiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    if (!geminiKey && !process.env.ANTHROPIC_API_KEY) {
      throw new ScanError(503, 'Receipt reading is not set up yet: add GEMINI_API_KEY in Vercel and redeploy.');
    }
    if (mode === 'swaps') {
      const missing = Array.isArray(body.missing) ? (body.missing as string[]) : [];
      const pantry = Array.isArray(body.pantry) ? (body.pantry as string[]) : [];
      if (!missing.length) return json({ mode, result: { swaps: [] } });
      const text = swapsText(typeof body.dish === 'string' ? body.dish : '', missing, pantry);
      const result = geminiKey
        ? await swapsGemini(new GoogleGenAI({ apiKey: geminiKey }), text, process.env.GEMINI_MODEL || GEMINI_MODEL)
        : await swapsClaude(new Anthropic(), text);
      // Keep only swaps that name real pantry items.
      const have = new Set(pantry.map((p) => p.trim().toLowerCase()));
      result.swaps = result.swaps
        .map((x) => ({ ...x, use: x.use.filter((u) => have.has(u.trim().toLowerCase())) }))
        .filter((x) => x.use.length);
      return json({ mode, result });
    }
    if (mode === 'recipe') {
      const fromLink = body.url != null;
      const text = fromLink ? await fetchRecipePage(recipeUrl(body.url)) : '';
      const images = fromLink ? [] : validateImages(body.images);
      const result = geminiKey
        ? await readRecipeGemini(new GoogleGenAI({ apiKey: geminiKey }), text, images, process.env.GEMINI_MODEL || GEMINI_MODEL)
        : await readRecipeClaude(new Anthropic(), text, images);
      if (!result.found || (!result.ingredients.length && !result.steps.length)) {
        throw new ScanError(422, fromLink ? "There's no recipe on that page. If it's in a video, screenshot the caption instead." : "Couldn't find a recipe in that. Try a clearer screenshot of the ingredients and steps.");
      }
      return json({ mode, result });
    }
    if (mode === 'recipe_steps') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) throw new ScanError(400, 'Which dish?');
      const ingredients = Array.isArray(body.ingredients) ? (body.ingredients as string[]) : [];
      const servings = typeof body.servings === 'number' ? body.servings : null;
      const text = recipeStepsText(title, ingredients, servings);
      const result = geminiKey
        ? await recipeStepsGemini(new GoogleGenAI({ apiKey: geminiKey }), text, process.env.GEMINI_MODEL || GEMINI_MODEL)
        : await recipeStepsClaude(new Anthropic(), text);
      return json({ mode, result });
    }
    if (mode === 'meal_ideas') {
      const pantry = Array.isArray(body.pantry) ? (body.pantry as PantryInput[]) : [];
      const recent = Array.isArray(body.recent) ? (body.recent as string[]) : [];
      const today = typeof body.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.today) ? body.today : undefined;
      const text = mealIdeasText(pantry, recent, typeof body.wish === 'string' ? body.wish : '', today);
      const result = geminiKey
        ? await mealIdeasGemini(new GoogleGenAI({ apiKey: geminiKey }), text, process.env.GEMINI_MODEL || GEMINI_MODEL)
        : await mealIdeasClaude(new Anthropic(), text);
      return json({ mode, result });
    }
    const images = validateImages(body.images);
    const items = Array.isArray(body.items) ? (body.items as string[]) : undefined;
    const result = geminiKey
      ? await readImagesGemini(new GoogleGenAI({ apiKey: geminiKey }), mode, images, items, process.env.GEMINI_MODEL || GEMINI_MODEL)
      : await readImages(new Anthropic(), mode, images, items);
    return json({ mode, result });
  } catch (e) {
    if (e instanceof ScanError) return json({ error: e.message }, e.status);
    if (e instanceof GeminiApiError) {
      console.error('gemini error', e.status, e.message);
      if (e.status === 400 && /api key/i.test(e.message)) return json({ error: 'The Gemini API key in Vercel is not valid.' }, 503);
      if (e.status === 401 || e.status === 403) return json({ error: 'The Gemini API key in Vercel is not valid or not allowed to use this model.' }, 503);
      if (e.status === 404) return json({ error: 'That Gemini model is not available. Check GEMINI_MODEL in Vercel.' }, 503);
      if (e.status === 429) return json({ error: 'Too many scans right now (Gemini quota). Wait a minute and try again.' }, 429);
      if (e.status === 400) return json({ error: "That photo couldn't be sent for reading. Try a smaller or clearer one." }, 400);
      return json({ error: 'The reading service is busy. Try again in a moment.' }, 502);
    }
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'The Anthropic API key in Vercel is not valid.' }, 503);
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Too many scans right now. Wait a minute and try again.' }, 429);
    if (e instanceof Anthropic.BadRequestError) {
      console.error('scan bad request', e.message);
      return json({ error: "That photo couldn't be sent for reading. Try a smaller or clearer one." }, 400);
    }
    if (e instanceof Anthropic.APIError) {
      console.error('scan api error', e.status, e.message);
      return json({ error: 'The reading service is busy. Try again in a moment.' }, 502);
    }
    console.error('scan failed', e);
    return json({ error: 'Something went wrong reading that photo.' }, 500);
  }
}
