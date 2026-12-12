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

export type ParsedReceipt = z.infer<typeof ReceiptSchema>;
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

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request): Promise<Response> {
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
    if (mode !== 'receipt' && mode !== 'price_tag' && mode !== 'product' && mode !== 'products' && mode !== 'meal_ideas' && mode !== 'recipe_steps') throw new ScanError(400, 'Unknown scan mode.');
    const geminiKey = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
    if (!geminiKey && !process.env.ANTHROPIC_API_KEY) {
      throw new ScanError(503, 'Receipt reading is not set up yet: add GEMINI_API_KEY in Vercel and redeploy.');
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
