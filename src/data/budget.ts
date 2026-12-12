import { cached, remember } from '../lib/screenCache';
import { fetchAll } from '../lib/fetchAll';
import { useRefreshTick } from '../lib/refresh';
/** Budget: one combined monthly budget for food and household, planned from the lists, spent from receipts. */
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useReadyHousehold } from './HouseholdContext';
import { nameKey } from './aisles';
import { todayIso } from './pantry';
import { listEntries, listProgress, RUNS_PER_MONTH } from './selectors';
import type { Category, Household, Item, ListEntry, ListKind, Receipt, ReceiptLine } from './types';
import { errorText } from '../lib/errors';

export type Period = 'week' | 'month';

export const SNACK_TAGS = new Set(['Snack', 'Processed meat']);
/** Which store aisle a receipt tag belongs to when the line has no category of its own. */
const TAG_AISLE: Record<string, string> = { Snack: 'Snacks & Sweets', 'Processed meat': 'Meat & Seafood', Drinks: 'Beverages' };

/** The Budget row a purchase counts under: its category, else the aisle its receipt tag belongs to. Trip details uses the same groups. */
export function spendGroup(categoryId: string | null, tag: string | null, categories: Category[], hh = householdIds(categories)): [string, string] {
  if (categoryId && hh.has(categoryId)) return ['household', 'Household'];
  if (tag === 'Household' || tag === 'Personal care') return ['household', 'Household'];
  const c = categoryId ? categories.find((x) => x.id === categoryId) : undefined;
  if (c) return [c.id, c.name];
  // Tagged receipt lines join their store aisle, so Budget never shows "Snacks" next to "Snacks & Sweets".
  const aisle = tag ? TAG_AISLE[tag] : undefined;
  const home = aisle ? categories.find((x) => !x.archived && x.kind === 'food' && nameKey(x.name) === nameKey(aisle)) : undefined;
  if (home) return [home.id, home.name];
  if (tag && SNACK_TAGS.has(tag)) return ['snacks', 'Snacks'];
  return ['other', 'Other'];
}

export interface PeriodRange {
  from: string; // inclusive YYYY-MM-DD
  to: string; // inclusive
  label: string;
  /** Share of a month this period covers, for scaling the plan. */
  monthShare: number;
}

function iso(d: Date) {
  return todayIso(d);
}

export function periodRange(period: Period, now = new Date()): PeriodRange {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (period === 'month') {
    return {
      from: iso(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: iso(new Date(now.getFullYear(), now.getMonth(), daysInMonth)),
      label: now.toLocaleDateString('en-US', { month: 'long' }),
      monthShare: 1,
    };
  }
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { from: iso(mon), to: iso(sun), label: 'This week', monthShare: 7 / daysInMonth };
}

export function previousMonth(now = new Date()): PeriodRange {
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { ...periodRange('month', first), monthShare: 1 };
}

/** How many runs of each list fall in the period. */
function runs(period: Period): Record<ListKind, number> {
  return period === 'month' ? RUNS_PER_MONTH : { weekly: 1, biweekly: 0.5 };
}

export interface CategoryRow {
  key: string;
  name: string;
  planned: number;
  spent: number;
  /** Household row: what the spending was on. */
  names: string[];
  /** Receipt lines in this category, newest first. */
  bought: BoughtLine[];
  /** List items (and the household estimate) behind the planned amount, biggest first. */
  plannedItems: PlannedItem[];
}

export interface BoughtLine {
  name: string;
  amount: number;
  on: string | null;
  qty: number | null;
  weight_kg: number | null;
}

export interface PlannedItem {
  name: string;
  each: number;
  times: number;
  amount: number;
}

function householdIds(categories: Category[]) {
  return new Set(categories.filter((c) => c.kind === 'household').map((c) => c.id));
}

/** Planned (lists × runs, plus the household supplies estimate) and spent, by category; household categories share one row. */
export function categoryRows(
  period: Period,
  range: PeriodRange,
  entries: ListEntry[],
  categories: Category[],
  household: Household,
  lines: ReceiptLine[],
  items: Item[],
  receiptDates: Map<string, string | null> = new Map(),
): CategoryRow[] {
  const hh = householdIds(categories);
  const rows = new Map<string, CategoryRow>();
  const row = (key: string, name: string) => {
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { key, name, planned: 0, spent: 0, names: [], bought: [], plannedItems: [] }));
    return r;
  };
  const keyFor = (categoryId: string | null, tag: string | null = null) => spendGroup(categoryId, tag, categories, hh);

  const r = runs(period);
  for (const list of Object.keys(r) as ListKind[]) {
    for (const e of listEntries(entries, list)) {
      const [k, n] = keyFor(e.category_id);
      const each = e.est_price ?? 0;
      const target = row(k, n);
      target.planned += each * r[list];
      if (each > 0 && r[list] > 0) target.plannedItems.push({ name: e.name, each, times: r[list], amount: Math.round(each * r[list]) });
    }
  }
  const supplies = Number(household.settings?.household_monthly_estimate ?? 0);
  if (supplies) {
    const hhRow = row('household', 'Household');
    hhRow.planned += supplies * range.monthShare;
    hhRow.plannedItems.push({ name: 'Supplies estimate', each: Math.round(supplies * range.monthShare), times: 1, amount: Math.round(supplies * range.monthShare) });
  }

  const byName = new Map<string, number>();
  for (const l of lines) {
    const categoryId = l.category_id ?? items.find((i) => i.id === l.item_id)?.category_id ?? null;
    const [k, n] = keyFor(categoryId, l.tag);
    const amount = Number(l.line_total ?? 0);
    if (l.tag === 'Discount') continue; // discounts lower the total but belong to no category
    const target = row(k, n);
    target.spent += amount;
    target.bought.push({ name: l.name || l.raw_text || 'Item', amount, on: receiptDates.get(l.receipt_id) ?? null, qty: l.qty, weight_kg: l.weight_kg });
    if (k === 'household' && l.name) byName.set(l.name, (byName.get(l.name) ?? 0) + amount);
  }
  const hhRow = rows.get('household');
  if (hhRow) hhRow.names = [...byName].sort((a, b) => b[1] - a[1]).map(([name]) => name);

  const order = (k: string) => {
    if (k === 'household') return 900;
    if (k === 'snacks') return 950;
    if (k === 'other') return 999;
    return categories.find((c) => c.id === k)?.sort ?? 500;
  };
  return [...rows.values()]
    .filter((x) => Math.round(x.planned) > 0 || Math.round(x.spent) > 0)
    .map((x) => ({
      ...x,
      planned: Math.round(x.planned),
      spent: Math.round(x.spent * 100) / 100,
      bought: [...x.bought].sort((a, b) => (b.on ?? '').localeCompare(a.on ?? '') || b.amount - a.amount),
      plannedItems: [...x.plannedItems].sort((a, b) => b.amount - a.amount),
    }))
    .sort((a, b) => order(a.key) - order(b.key));
}

export function plannedFor(period: Period, range: PeriodRange, entries: ListEntry[], household: Household) {
  const r = runs(period);
  const lists = (Object.keys(r) as ListKind[]).reduce((s, l) => s + listProgress(listEntries(entries, l)).estimate * r[l], 0);
  const supplies = Number(household.settings?.household_monthly_estimate ?? 0) * range.monthShare;
  const budget = Math.round(Number(household.monthly_budget) * range.monthShare);
  const planned = Math.round(lists + supplies);
  return { planned, budget, over: planned - budget };
}

export interface SnackSpend {
  total: number;
  trips: number;
  label: string;
}

export function snackSpend(receipts: Receipt[], lines: ReceiptLine[], range: PeriodRange): SnackSpend {
  const inRange = new Set(receipts.filter((r) => r.purchased_on && r.purchased_on >= range.from && r.purchased_on <= range.to).map((r) => r.id));
  const mine = lines.filter((l) => inRange.has(l.receipt_id) && l.tag && SNACK_TAGS.has(l.tag));
  const trips = new Set(mine.map((l) => receipts.find((r) => r.id === l.receipt_id)?.trip_id ?? l.receipt_id));
  return { total: Math.round(mine.reduce((s, l) => s + Number(l.line_total ?? 0), 0)), trips: trips.size, label: range.label };
}

export interface PriceMove {
  itemId: string;
  name: string;
  per: string;
  now: number;
  before: number;
  beforeIsPlan: boolean;
  on: string;
}

interface HistoryRow {
  item_id: string;
  price: number;
  per_unit: string | null;
  source: string;
  observed_on: string;
}

/** Latest receipt price vs the one before it (or the plan it replaced), for items whose price moved. */
export function priceMoves(history: HistoryRow[], items: Item[], limit = 6): PriceMove[] {
  const groups = new Map<string, HistoryRow[]>();
  for (const h of history) {
    const k = `${h.item_id}|${h.per_unit ?? 'pc'}`;
    groups.set(k, [...(groups.get(k) ?? []), h]);
  }
  const out: PriceMove[] = [];
  for (const rows of groups.values()) {
    const sorted = [...rows].sort((a, b) => b.observed_on.localeCompare(a.observed_on) || (a.source === 'manual' ? 1 : -1));
    const latest = sorted.find((r) => r.source !== 'manual');
    if (!latest) continue;
    const prev = sorted.slice(sorted.indexOf(latest) + 1)[0];
    if (!prev) continue;
    const now = Number(latest.price);
    const before = Number(prev.price);
    if (Math.abs(now - before) < Math.max(1, before * 0.02)) continue;
    const item = items.find((i) => i.id === latest.item_id);
    if (!item || item.archived) continue;
    out.push({ itemId: item.id, name: item.name, per: latest.per_unit ?? 'pc', now, before, beforeIsPlan: prev.source === 'manual', on: latest.observed_on });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on)).slice(0, limit);
}

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

export interface SpendingData {
  receipts: Receipt[];
  lines: ReceiptLine[];
  history: HistoryRow[];
}

/** Receipts (scanned, and list snapshots for trips without one) from the start of last month, with their lines and price history. */
export function useSpendingData(): { data: SpendingData | null; error: string | null } {
  const { household } = useReadyHousehold();
  const tick = useRefreshTick();
  const [state, setState] = useState<{ data: SpendingData | null; error: string | null }>(() => ({ data: cached<SpendingData>(`spending:${household.id}`) ?? null, error: null }));
  useEffect(() => {
    let live = true;
    (async () => {
      const from = previousMonth().from;
      // Price moves need each item's latest and previous price: a year of history covers items bought rarely.
      // It doesn't depend on the receipts, so it loads alongside them (each wait is a round trip on a phone).
      const yearAgo = new Date(Date.now() - 366 * 86400_000).toISOString().slice(0, 10);
      const historyP = fetchAll<HistoryRow>((a, b) => db().from('price_history').select('item_id, price, per_unit, source, observed_on')
        .gte('observed_on', yearAgo).order('observed_on', { ascending: false }).order('id').range(a, b), 20_000);
      const receipts = await fetchAll<Receipt>((a, b) => db().from('receipts').select('*').gte('purchased_on', from).order('purchased_on', { ascending: false }).order('id').range(a, b));
      const chunks: string[][] = [];
      for (let i = 0; i < receipts.length; i += 50) chunks.push(receipts.slice(i, i + 50).map((r) => r.id));
      const lines = (await Promise.all(chunks.map((ids) => fetchAll<ReceiptLine>((a, b) => db().from('receipt_lines').select('*').in('receipt_id', ids).order('id').range(a, b))))).flat();
      const history = await historyP;
      const data = { receipts, lines, history };
      remember(`spending:${household.id}`, data);
      if (live) setState({ data, error: null });
    })().catch((e) => live && setState((s) => (s.data ? s : { data: null, error: errorText(e) })));
    return () => {
      live = false;
    };
  }, [household.id, tick]);
  return state;
}

/** Lines from receipts dated inside the range. */
export function linesIn(data: SpendingData, range: PeriodRange): { receipts: Receipt[]; lines: ReceiptLine[] } {
  const receipts = data.receipts.filter((r) => r.purchased_on && r.purchased_on >= range.from && r.purchased_on <= range.to);
  const ids = new Set(receipts.map((r) => r.id));
  return { receipts, lines: data.lines.filter((l) => ids.has(l.receipt_id)) };
}
