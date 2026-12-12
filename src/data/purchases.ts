import { cached, remember } from '../lib/screenCache';
import { fetchAll } from '../lib/fetchAll';
import { useRefreshTick } from '../lib/refresh';
/** "What I buy": every item from scanned receipts with what you paid, where, how often, and whether the price moved. No stock counting. */
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { spendGroup } from './budget';
import { nameKey } from './aisles';
import { isScanned } from './history';
import { useReadyHousehold } from './HouseholdContext';
import type { Category, Item, Receipt, ReceiptLine } from './types';
import { errorText } from '../lib/errors';

export interface Purchase {
  lineId: string;
  receiptId: string;
  /** YYYY-MM-DD */
  on: string;
  store: string | null;
  total: number;
  /** Price per kg for weighed lines, else per piece. */
  per: number;
  basis: 'kg' | 'pc';
  qty: number | null;
  weightKg: number | null;
}

export interface StorePrice {
  store: string;
  last: Purchase;
  cheapest: boolean;
}

export interface Bought {
  key: string;
  itemId: string | null;
  name: string;
  groupKey: string;
  groupName: string;
  household: boolean;
  /** Newest first. */
  purchases: Purchase[];
  last: Purchase;
  /** Change in price per kg / per piece from the purchase before (same basis), or null. */
  change: number | null;
  /** Average days between buying days, or null when bought on one day only. */
  everyDays: number | null;
  stores: StorePrice[];
  monthSpend: number;
}

// Scanned receipts only: list snapshots carry list estimates, not what was paid.
export { isScanned };

function perUnit(l: ReceiptLine, total: number): { per: number; basis: 'kg' | 'pc' } {
  const kg = Number(l.weight_kg ?? 0);
  if (kg > 0) return { per: total / kg, basis: 'kg' };
  const qty = Number(l.qty ?? 0);
  return { per: qty > 0 ? total / qty : total, basis: 'pc' };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Groups receipt lines into things you buy: by linked item, else by name (an unlinked line joins an item with the same name). */
export function buildBought(receipts: Receipt[], lines: ReceiptLine[], items: Item[], categories: Category[], monthFrom: string): Bought[] {
  const byReceipt = new Map(receipts.filter((r) => isScanned(r) && r.purchased_on).map((r) => [r.id, r]));
  const itemByName = new Map(items.filter((i) => !i.archived).map((i) => [nameKey(i.name), i]));
  const groups = new Map<string, { item: Item | null; rows: { l: ReceiptLine; p: Purchase }[] }>();

  for (const l of lines) {
    const r = byReceipt.get(l.receipt_id);
    const total = Number(l.line_total ?? 0);
    if (!r || total <= 0 || l.tag === 'Discount' || !(l.name ?? '').trim()) continue;
    const item = (l.item_id ? items.find((i) => i.id === l.item_id) : undefined) ?? itemByName.get(nameKey(l.name!)) ?? null;
    const key = item ? `i-${item.id}` : `n-${nameKey(l.name!)}`;
    const { per, basis } = perUnit(l, total);
    const p: Purchase = {
      lineId: l.id, receiptId: r.id, on: r.purchased_on!, store: r.store?.trim() || null, total,
      per: round2(per), basis, qty: l.qty, weightKg: l.weight_kg,
    };
    const g = groups.get(key) ?? { item, rows: [] };
    g.rows.push({ l, p });
    groups.set(key, g);
  }

  const out: Bought[] = [];
  for (const [key, g] of groups) {
    const rows = g.rows.sort((a, b) => b.p.on.localeCompare(a.p.on) || a.p.lineId.localeCompare(b.p.lineId));
    const purchases = rows.map((x) => x.p);
    const last = purchases[0];
    const latestLine = rows[0].l;
    const [groupKey, groupName] = spendGroup(g.item?.category_id ?? latestLine.category_id, latestLine.tag, categories);

    // Price move: the newest purchase against the newest one on an earlier day with the same basis.
    const prev = purchases.find((p) => p.on < last.on && p.basis === last.basis);
    const change = prev && Math.abs(last.per - prev.per) >= Math.max(1, prev.per * 0.02) ? round2(last.per - prev.per) : null;

    const days = [...new Set(purchases.map((p) => p.on))].sort();
    const everyDays = days.length >= 2 ? (dayNum(days[days.length - 1]) - dayNum(days[0])) / (days.length - 1) : null;

    const storeMap = new Map<string, Purchase>();
    for (const p of purchases) if (p.store && !storeMap.has(p.store)) storeMap.set(p.store, p);
    const comparable = [...storeMap.values()].filter((p) => p.basis === last.basis);
    const low = comparable.length >= 2 ? Math.min(...comparable.map((p) => p.per)) : null;
    const stores = [...storeMap.entries()].map(([store, p]) => ({
      store, last: p, cheapest: low != null && p.basis === last.basis && p.per === low && comparable.some((o) => o.per > low),
    }));

    out.push({
      key, itemId: g.item?.id ?? null, name: g.item?.name ?? latestLine.name!.trim(), groupKey, groupName,
      household: groupKey === 'household', purchases, last, change, everyDays, stores,
      monthSpend: round2(purchases.filter((p) => p.on >= monthFrom).reduce((s, p) => s + p.total, 0)),
    });
  }
  return out.sort((a, b) => b.last.on.localeCompare(a.last.on) || a.name.localeCompare(b.name));
}

function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** "Every few days", "Every ~10 days", "Every ~2 weeks", "About monthly", or "Bought once". */
export function howOften(everyDays: number | null): string {
  if (everyDays == null) return 'Bought once';
  if (everyDays < 1) return 'Bought twice in a day';
  if (everyDays <= 4) return 'Every few days';
  if (everyDays <= 10) return `Every ~${Math.round(everyDays)} days`;
  if (everyDays <= 17) return 'Every ~2 weeks';
  if (everyDays <= 24) return 'Every ~3 weeks';
  if (everyDays <= 45) return 'About monthly';
  return `Every ~${Math.round(everyDays / 30)} months`;
}

/** "/kg" for weighed things, "each" for counted ones bought more than one at a time, else "". */
export function perLabel(p: Purchase): string {
  if (p.basis === 'kg') return '/kg';
  return p.qty != null && p.qty > 1 ? ' each' : '';
}

/** Section order: the household's categories in their order, then Household, Snacks, Other. */
export function groupOrder(categories: Category[]): (groupKey: string) => number {
  const idx = new Map(categories.filter((c) => c.kind === 'food').map((c, i) => [c.id, i]));
  return (k) => idx.get(k) ?? (k === 'household' ? 900 : k === 'snacks' ? 901 : 999);
}

export interface PurchaseData {
  receipts: Receipt[];
  lines: ReceiptLine[];
}

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

/** Every receipt from the last 12 months with its lines (a busy household has a few thousand lines a year, so every read pages past Supabase's 1000-row cap). */
export function usePurchaseData(): { data: PurchaseData | null; error: string | null } {
  const { household } = useReadyHousehold();
  const tick = useRefreshTick();
  const [state, setState] = useState<{ data: PurchaseData | null; error: string | null }>(() => ({ data: cached<PurchaseData>(`purchases:${household.id}`) ?? null, error: null }));
  useEffect(() => {
    let live = true;
    (async () => {
      const since = new Date();
      since.setFullYear(since.getFullYear() - 1);
      const from = since.toISOString().slice(0, 10);
      const receipts = await fetchAll<Receipt>((a, b) => db().from('receipts').select('*').gte('purchased_on', from).order('purchased_on', { ascending: false }).order('id').range(a, b));
      // Lines in chunks of 50 receipts (keeps the URL short), all chunks at once.
      const chunks: string[][] = [];
      for (let i = 0; i < receipts.length; i += 50) chunks.push(receipts.slice(i, i + 50).map((r) => r.id));
      const lines = (await Promise.all(chunks.map((ids) => fetchAll<ReceiptLine>((a, b) => db().from('receipt_lines').select('*').in('receipt_id', ids).order('id').range(a, b))))).flat();
      const data = remember(`purchases:${household.id}`, { receipts, lines });
      if (live) setState({ data, error: null });
    })().catch((e) => live && setState((s) => (s.data ? s : { data: null, error: errorText(e) })));
    return () => {
      live = false;
    };
  }, [household.id, tick]);
  return state;
}
