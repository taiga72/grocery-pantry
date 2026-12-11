/**
 * POST /api/scan — reads receipts and price tags with Claude, and looks up barcodes.
 *
 * The Anthropic API key lives only here, in the Vercel environment (ANTHROPIC_API_KEY).
 * Callers must send their Supabase session token and belong to a household, so the
 * endpoint can't be used by strangers to spend the household's API credit.
 *
 * Body (JSON):
 *   { mode: 'receipt',   images: [{ media_type, data }], items?: string[] }
 *   { mode: 'price_tag', images: [{ media_type, data }], items?: string[] }
 *   { mode: 'barcode',   code: string }
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const MODEL = 'claude-opus-5-5';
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
});

export const ReceiptSchema = z.object({
  store: z.string().nullable().describe('Store name, e.g. "The Marketplace", "S&R"'),
  branch: z.string().nullable().describe('Branch or mall, e.g. "Robinsons Galleria Cebu"'),
  purchased_on: z.string().nullable().describe('Purchase date as YYYY-MM-DD'),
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

export type ParsedReceipt = z.infer<typeof ReceiptSchema>;
export type ParsedPriceTag = z.infer<typeof PriceTagSchema>;

// ---------------------------------------------------------------- prompts

const SYSTEM = `You read grocery receipts and shelf price tags for a two-person household in Cebu, Philippines.
Prices are in Philippine pesos (₱, often printed as P or PHP). They usually shop at The Marketplace and S&R.

Receipt conventions:
- Product names are abbreviated and often upper-case ("CARMEL SUN GRATED PA", "fs banana lacatan").
- Items sold by weight have a second line like "1.172 x P190.00": that is 1.172 kg at ₱190.00/kg. Join it into the same line.
- Multi-buys look like "2 x P54.50": qty 2, unit_price 54.50.
- Ignore subtotal, VAT, VATable sales, tendered cash, change, points, card numbers and other non-product lines.
- Keep discounts as their own lines with kind "discount" and a negative line_total.
- Copy amounts exactly as printed. If a number is unreadable, give your best reading and mention it in notes.

Matching: you are given the household's item list. Set matched_item to the exact list name when the product is clearly that item
(e.g. "bf fresh egg premium" is "Eggs"; "fs banana lacatan" is "Bananas"). Different products in the same family do not match
(chocolate milk is not "Milk" unless the list says so). When nothing fits, leave matched_item null and pick a tag.`;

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
  mode: 'receipt' | 'price_tag',
  images: ImageInput[],
  items: string[] | undefined,
): Promise<T> {
  const schema = mode === 'receipt' ? ReceiptSchema : PriceTagSchema;
  const ask =
    mode === 'receipt'
      ? `Read this receipt${images.length > 1 ? ` (${images.length} photos of the same receipt, top to bottom; don't count overlapping lines twice)` : ''}. Return every product line in printed order.`
      : 'Read this shelf price tag.';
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
    if (mode !== 'receipt' && mode !== 'price_tag') throw new ScanError(400, 'Unknown scan mode.');
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new ScanError(503, 'Receipt reading is not set up yet: add ANTHROPIC_API_KEY in Vercel.');
    }
    const images = validateImages(body.images);
    const items = Array.isArray(body.items) ? (body.items as string[]) : undefined;
    const client = new Anthropic();
    const result = await readImages(client, mode, images, items);
    return json({ mode, result });
  } catch (e) {
    if (e instanceof ScanError) return json({ error: e.message }, e.status);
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
