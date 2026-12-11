/** Receipt review: turning what Claude read into list check-offs, pantry stock, tags and price flags. */
import { smartDefaults } from './aisles';
import { barcodeFromLine } from '../lib/barcode';
import { bestMatches, normalize } from '../lib/match';
import { addQty, type Qty } from '../lib/qty';
import type { ParsedReceipt, ParsedReceiptLine } from '../lib/scanApi';
import type { Category, Item, ListEntry, Location, Trip } from './types';

export const TAGS = ['Snack', 'Processed meat', 'Drinks', 'Household', 'Personal care', 'Other'] as const;

export type LineAction =
  /** A list entry gets checked off (and the trip finished on save). */
  | { kind: 'list'; entryId: string; itemId: string }
  /** A known item: its pantry stock goes up. */
  | { kind: 'item'; itemId: string }
  /** Not known yet: a new pantry item is created on save. */
  | { kind: 'new' }
  /** Spending only, e.g. a snack picked up on impulse. */
  | { kind: 'tag'; tag: string }
  | { kind: 'skip' };

export interface PricePoint {
  item_id: string;
  price: number;
  per_unit: string | null;
  observed_on: string;
}

export type Per = 'kg' | 'pc';

export interface PriceChange {
  direction: 'up' | 'down';
  perUnit: number;
  per: Per;
  previous: number;
}

export interface ReviewLine {
  key: string;
  raw_text: string;
  name: string;
  kind: ParsedReceiptLine['kind'];
  qty: number | null;
  unit_price: number | null;
  weight_kg: number | null;
  line_total: number;
  /** Product barcode printed on the line (canonical form), if any. */
  barcode?: string | null;
  /** What the reader thought it is (Snack, Household…), kept for spending even when it goes into the pantry. */
  tag?: string | null;
  /** Where it's usually kept, and its rough food group: used to place a new pantry item. */
  storage?: string | null;
  food_group?: string | null;
  action: LineAction;
}

export interface ReceiptDraft {
  store: string | null;
  branch: string | null;
  purchased_on: string | null;
  total: number | null;
  notes: string | null;
  lines: ReviewLine[];
  /** Attach to a trip that was already finished by hand (its stock was already added). */
  attachTrip: Trip | null;
  /** Past receipts only: also add the items to pantry stock (off unless switched on). */
  pastToPantry?: boolean;
}

const COUNT_UNITS = new Set([null, '', 'pc', 'pcs', 'piece', 'pieces', 'pack', 'packs', 'bottle', 'bottles', 'can', 'cans']);

function liveItems(items: Item[]) {
  return items.filter((i) => !i.archived);
}

export function findItem(items: Item[], name: string | null | undefined): Item | null {
  if (!name) return null;
  const live = liveItems(items);
  const exact = live.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());
  if (exact) return exact;
  // Claude was told to copy list names exactly; this only catches small spelling drift.
  return bestMatches(name, live, (i) => i.name, 0.8)[0] ?? null;
}

/**
 * The pantry item a saved receipt line is, if any: the same name, or an item whose every word is in the line
 * ("Hearty jasmine rice" → Jasmine rice, "Robinsons large eggs" → Eggs). The longest such name wins.
 */
export function matchSavedLine(name: string, items: Item[]): Item | null {
  const direct = findItem(items, name);
  if (direct) return direct;
  const words = new Set(normalize(name));
  let best: Item | null = null;
  let bestLen = 0;
  for (const i of liveItems(items)) {
    const w = normalize(i.name);
    if (w.length && w.every((x) => words.has(x)) && w.length > bestLen) {
      best = i;
      bestLen = w.length;
    }
  }
  return best;
}

export function pendingFor(entries: ListEntry[], itemId: string): ListEntry | undefined {
  return entries.find((e) => e.item_id === itemId && !e.checked_at) ?? entries.find((e) => e.item_id === itemId);
}

export function defaultAction(line: Pick<ReviewLine, 'kind'> & { matched_item?: string | null; tag?: string | null }, items: Item[], entries: ListEntry[], alreadyFinished: boolean): LineAction {
  if (line.kind === 'discount') return { kind: 'tag', tag: 'Discount' };
  if (line.kind === 'fee') return { kind: 'tag', tag: 'Other' };
  const item = findItem(items, line.matched_item);
  if (item) {
    const entry = alreadyFinished ? undefined : pendingFor(entries, item.id);
    return entry ? { kind: 'list', entryId: entry.id, itemId: item.id } : { kind: 'item', itemId: item.id };
  }
  // Everything bought goes into the pantry unless the person says otherwise; the tag still counts for spending.
  return { kind: 'new' };
}

/** The tag a line counts under for spending: its own tag action, or the reader's guess for pantry lines. */
export function spendingTag(line: Pick<ReviewLine, 'action' | 'tag'>): string | null {
  if (line.action.kind === 'tag') return line.action.tag;
  if (line.action.kind === 'skip') return null;
  return line.tag && (TAGS as readonly string[]).includes(line.tag) ? line.tag : null;
}

const GROUP_TO_CATEGORY: Record<string, string[]> = {
  protein: ['meat & seafood', 'protein', 'meat'],
  vegetables: ['produce', 'vegetables', 'veg'],
  fruit: ['produce', 'fruit', 'fruits'],
  staples: ['pantry staples', 'staples'],
  dairy: ['dairy & eggs', 'milk', 'dairy'],
  condiments: ['condiments & sauces', 'staples', 'condiments'],
  snacks: ['snacks & sweets', 'snacks'],
  drinks: ['beverages', 'drinks'],
};

/** Location and category for a new pantry item made from a receipt line. */
export function placeForNew(
  line: Pick<ReviewLine, 'storage' | 'food_group' | 'tag' | 'weight_kg'> & { name?: string },
  categories: Category[],
  locations: Location[],
): { location_id: string | null; category_id: string | null } {
  const liveLoc = locations.filter((l) => !l.archived);
  const liveCat = categories.filter((c) => !c.archived);
  const household = line.storage === 'household' || line.food_group === 'Household' || line.tag === 'Household' || line.tag === 'Personal care';
  const byName = (name: string) => liveLoc.find((l) => l.name.toLowerCase() === name);
  const group = (line.food_group ?? '').toLowerCase();
  const guess = ['protein', 'vegetables', 'dairy', 'milk'].includes(group) || line.tag === 'Processed meat' || line.weight_kg ? 'fridge' : group === 'fruit' ? 'counter' : 'cupboard';
  let loc = household
    ? liveLoc.find((l) => l.kind === 'household')
    : (line.storage ? byName(line.storage) : undefined) ?? byName(guess) ?? byName('cupboard');
  loc ??= liveLoc.find((l) => l.kind === (household ? 'household' : 'food'));
  let cat: Category | undefined;
  // The product name decides first when it is clear ("Eden cheese" → Dairy & Eggs, kept in the fridge).
  const smart = !household && line.name ? smartDefaults(line.name, categories, locations) : null;
  // The reader's Snack tag beats the name ("Potato Kingdom" is chips, not potatoes).
  if (smart && line.tag === 'Snack') smart.category = liveCat.find((c) => c.name === 'Snacks & Sweets') ?? smart.category;
  if (smart?.location && !line.storage) loc = smart.location;
  if (household) cat = liveCat.find((c) => c.kind === 'household');
  else if (smart?.category) cat = smart.category;
  else {
    const names = GROUP_TO_CATEGORY[(line.food_group ?? '').toLowerCase()] ?? [];
    cat = names.map((n) => liveCat.find((c) => c.kind === 'food' && c.name.toLowerCase() === n)).find(Boolean);
  }
  return { location_id: loc?.id ?? null, category_id: cat?.id ?? null };
}

/** YYYY-MM-DD in the phone's time zone. */
export function localDay(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function dayNumber(day: string): number {
  return Math.round(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 86_400_000);
}

/** Older than yesterday: saved as a past trip on its own date, without touching the list or pantry stock. */
export function isPastReceipt(purchasedOn: string | null | undefined, now = new Date()): boolean {
  if (!purchasedOn || !/^\d{4}-\d{2}-\d{2}$/.test(purchasedOn)) return false;
  return dayNumber(localDay(now)) - dayNumber(purchasedOn) > 1;
}

/** Something to double-check about the date the receipt was read with, or null. */
export function dateWarning(purchasedOn: string | null | undefined, now = new Date()): string | null {
  if (!purchasedOn || !/^\d{4}-\d{2}-\d{2}$/.test(purchasedOn)) return null;
  const age = dayNumber(localDay(now)) - dayNumber(purchasedOn);
  if (age < 0) return 'The date read from the receipt is in the future. Check the receipt date above.';
  if (age > 120) return 'The date read from the receipt is months ago. Check the receipt date above if that looks wrong.';
  return null;
}

/** A finished trip a receipt can be attached to: same day (or a day apart, for shops around midnight). */
export function tripMatchesReceipt(trip: Trip, purchasedOn: string | null | undefined): boolean {
  if (!trip.completed_at) return false;
  if (!purchasedOn || !/^\d{4}-\d{2}-\d{2}$/.test(purchasedOn)) return true;
  return Math.abs(dayNumber(localDay(trip.completed_at)) - dayNumber(purchasedOn)) <= 1;
}

export function buildDraft(parsed: ParsedReceipt, items: Item[], entries: ListEntry[], attachTrip: Trip | null = null, now = new Date()): ReceiptDraft {
  const noList = attachTrip != null || isPastReceipt(parsed.purchased_on, now);
  return {
    store: parsed.store,
    branch: parsed.branch,
    purchased_on: parsed.purchased_on,
    total: parsed.total,
    notes: parsed.notes,
    attachTrip,
    lines: parsed.lines.map((l, i) => ({
      key: `l${i}`,
      raw_text: l.raw_text,
      name: l.name,
      kind: l.kind,
      qty: l.qty,
      unit_price: l.unit_price,
      weight_kg: l.weight_kg,
      line_total: l.line_total,
      barcode: barcodeFromLine(l.barcode, l.raw_text),
      tag: l.tag,
      storage: l.storage ?? null,
      food_group: l.food_group ?? null,
      action: defaultAction(l, items, entries, noList),
    })),
  };
}

export function itemIdOf(a: LineAction): string | null {
  return a.kind === 'list' || a.kind === 'item' ? a.itemId : null;
}

/** Price per kg for weighed lines, else per piece. */
export function linePerUnit(l: Pick<ReviewLine, 'qty' | 'unit_price' | 'weight_kg' | 'line_total'>): { price: number; per: Per } | null {
  if (l.weight_kg != null && l.weight_kg > 0) {
    return { price: round2(l.unit_price ?? l.line_total / l.weight_kg), per: 'kg' };
  }
  const q = l.qty && l.qty > 0 ? l.qty : 1;
  const price = l.unit_price ?? l.line_total / q;
  return price > 0 ? { price: round2(price), per: 'pc' } : null;
}

/** What we expected to pay per kg / per piece: last recorded price, else the list estimate. */
export function referencePrice(item: Item, per: Per, history: PricePoint[]): number | null {
  const last = history
    .filter((p) => p.item_id === item.id && (p.per_unit ?? 'pc') === per)
    .sort((a, b) => (b.observed_on ?? '').localeCompare(a.observed_on ?? ''))[0];
  if (last) return Number(last.price);
  if (item.est_price == null) return null;
  const unit = item.unit?.toLowerCase() ?? null;
  const qty = item.default_qty ?? 1;
  if (per === 'kg') {
    if (unit === 'kg') return item.est_price / qty;
    if (unit === 'g') return item.est_price / (qty / 1000);
    return null;
  }
  return COUNT_UNITS.has(unit) && item.default_qty != null ? item.est_price / qty : null;
}

export function priceChange(line: ReviewLine, items: Item[], history: PricePoint[]): PriceChange | null {
  const id = itemIdOf(line.action);
  const item = id ? items.find((i) => i.id === id) : undefined;
  const now = linePerUnit(line);
  if (!item || !now || line.kind !== 'item') return null;
  const ref = referencePrice(item, now.per, history);
  if (ref == null) return null;
  const diff = now.price - ref;
  if (Math.abs(diff) < Math.max(1, ref * 0.02)) return null;
  return { direction: diff > 0 ? 'up' : 'down', perUnit: now.price, per: now.per, previous: round2(ref) };
}

/** New planning estimate for an item after a price change, in its own unit; null if units don't line up. */
export function newEstimate(item: Item, change: { perUnit: number; per: Per }): number | null {
  const unit = item.unit?.toLowerCase() ?? null;
  const qty = item.default_qty ?? 1;
  if (change.per === 'kg') {
    if (unit === 'kg') return Math.round(change.perUnit * qty);
    if (unit === 'g') return Math.round((change.perUnit * qty) / 1000);
    return null;
  }
  return COUNT_UNITS.has(unit) ? Math.round(change.perUnit * qty) : null;
}

/** The amount a receipt line adds to an item's pantry stock. */
export function boughtQty(line: Pick<ReviewLine, 'qty' | 'weight_kg'>, item: Item): Qty {
  if (line.weight_kg != null && line.weight_kg > 0) return { qty: line.weight_kg, unit: 'kg' };
  const n = line.qty && line.qty > 0 ? line.qty : 1;
  const unit = item.unit?.toLowerCase() ?? null;
  if (!COUNT_UNITS.has(unit) && item.default_qty != null) return { qty: round3(item.default_qty * n), unit: item.unit };
  return { qty: n, unit: item.stock_unit ?? (COUNT_UNITS.has(unit) ? item.unit : null) };
}

/** Adds bought stock onto an item, keeping the pantry's own unit when it can. */
export function stockAfter(item: Item, bought: Qty): { stock_qty: number; stock_unit: string | null } {
  const base: Qty = { qty: item.stock_qty ?? 0, unit: item.stock_unit ?? null };
  if (!base.qty) return { stock_qty: bought.qty ?? 1, stock_unit: bought.unit };
  const sum = addQty(base, bought);
  return sum ? { stock_qty: sum.qty!, stock_unit: sum.unit } : { stock_qty: base.qty, stock_unit: base.unit };
}

export interface DraftSummary {
  itemCount: number;
  checkedOff: number;
  priceChanges: number;
  tagTotals: { tag: string; total: number }[];
  linesTotal: number;
}

export function summarize(draft: ReceiptDraft, items: Item[], history: PricePoint[]): DraftSummary {
  const tagTotals = new Map<string, number>();
  let checkedOff = 0;
  let priceChanges = 0;
  for (const l of draft.lines) {
    if (l.action.kind === 'list') checkedOff++;
    const tag = spendingTag(l);
    if (tag && tag !== 'Discount') tagTotals.set(tag, (tagTotals.get(tag) ?? 0) + l.line_total);
    if (priceChange(l, items, history)) priceChanges++;
  }
  return {
    itemCount: draft.lines.filter((l) => l.kind === 'item').length,
    checkedOff,
    priceChanges,
    tagTotals: [...tagTotals].map(([tag, total]) => ({ tag, total: round2(total) })).sort((a, b) => b.total - a.total),
    linesTotal: round2(draft.lines.filter((l) => l.action.kind !== 'skip').reduce((s, l) => s + l.line_total, 0)),
  };
}

/** Category for spending: the item's own category, or Household for household tags. */
export function spendingCategory(line: ReviewLine, items: Item[], categories: Category[]): string | null {
  const id = itemIdOf(line.action);
  if (id) return items.find((i) => i.id === id)?.category_id ?? null;
  if (line.action.kind === 'tag' && (line.action.tag === 'Household' || line.action.tag === 'Personal care')) {
    return categories.find((c) => c.kind === 'household' && !c.archived)?.id ?? null;
  }
  return null;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
