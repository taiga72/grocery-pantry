import { useRefreshTick } from '../lib/refresh';
import { fetchAll } from '../lib/fetchAll';
import { cached, remember } from '../lib/screenCache';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useReadyHousehold } from './HouseholdContext';
import type { Category, Receipt, ReceiptLine, Trip } from './types';

export interface TripView {
  trip: Trip;
  /** The scanned receipt if there is one, else the list snapshot taken when the trip was finished. */
  receipt: Receipt | null;
  lines: ReceiptLine[];
  fromReceipt: boolean;
}

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

async function linesFor(receiptIds: string[]): Promise<ReceiptLine[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < receiptIds.length; i += 50) chunks.push(receiptIds.slice(i, i + 50));
  const out = (await Promise.all(chunks.map((chunk) => fetchAll<ReceiptLine>((a, b) => db().from('receipt_lines').select('*').in('receipt_id', chunk).order('id').range(a, b))))).flat();
  return out.sort((a, b) => a.position - b.position);
}

export function isScanned(r: Pick<Receipt, 'raw'>) {
  return r.raw?.source !== 'list';
}

export async function loadTrips(sinceIso: string, onlyTrip?: string): Promise<TripView[]> {
  const q = db().from('trips').select('*');
  const trips = check(await (onlyTrip ? q.eq('id', onlyTrip) : q.gte('completed_at', sinceIso).order('completed_at', { ascending: false }).limit(200))) as Trip[];
  if (!trips.length) return [];
  const receipts: Receipt[] = [];
  for (let i = 0; i < trips.length; i += 50) {
    receipts.push(...(check(await db().from('receipts').select('*').in('trip_id', trips.slice(i, i + 50).map((t) => t.id))) as Receipt[]));
  }
  const lines = await linesFor(receipts.map((r) => r.id));
  return trips
    .filter((t) => t.completed_at)
    .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!))
    .map((trip) => {
      const mine = receipts.filter((r) => r.trip_id === trip.id);
      const scanned = mine.filter(isScanned);
      const shown = scanned.length ? scanned : mine.slice(0, 1);
      const ids = new Set(shown.map((r) => r.id));
      return { trip, receipt: shown[0] ?? null, lines: lines.filter((l) => ids.has(l.receipt_id)), fromReceipt: scanned.length > 0 };
    });
}

type Load<T> = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ready'; data: T };

export function useTrips(days: number | null = null) {
  const key = `trips:${days}`;
  const [state, setState] = useState<Load<TripView[]>>(() => {
    const data = cached<TripView[]>(key);
    return data ? { status: 'ready', data } : { status: 'loading' };
  });
  const tick = useRefreshTick();
  const reload = useCallback(async () => {
    try {
      const since = days == null ? '1970-01-01T00:00:00Z' : new Date(Date.now() - days * 86400_000).toISOString();
      setState({ status: 'ready', data: remember(key, await loadTrips(since)) });
    } catch (e) {
      setState((s) => (s.status === 'ready' ? s : { status: 'error', error: (e as Error).message }));
    }
  }, [days, key]);
  useEffect(() => void reload(), [reload, tick]);
  return { ...state, reload };
}

export function useTrip(id: string) {
  const [state, setState] = useState<Load<TripView | null>>(() => {
    const data = cached<TripView>(`trip:${id}`);
    return data ? { status: 'ready', data } : { status: 'loading' };
  });
  const [version, setVersion] = useState(0);
  const tick = useRefreshTick();
  useEffect(() => {
    let live = true;
    loadTrips('', id)
      .then((t) => live && setState({ status: 'ready', data: remember(`trip:${id}`, t[0] ?? null) }))
      .catch((e) => live && setState({ status: 'error', error: (e as Error).message }));
    return () => {
      live = false;
    };
  }, [id, version, tick]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

/**
 * Deletes a trip with its receipts (scanned and list snapshot) and the prices they recorded.
 * Pantry stock, list check-offs and remembered barcodes are left as they are.
 */
export async function deleteTrip(tripId: string) {
  const receipts = check(await db().from('receipts').select('id').eq('trip_id', tripId)) as { id: string }[];
  const receiptIds = receipts.map((r) => r.id);
  if (receiptIds.length) {
    const lines = await linesFor(receiptIds);
    const lineIds = lines.map((l) => l.id);
    for (let i = 0; i < lineIds.length; i += 50) {
      check(await db().from('price_history').delete().in('receipt_line_id', lineIds.slice(i, i + 50)));
    }
    check(await db().from('receipts').delete().in('id', receiptIds));
  }
  check(await db().from('trips').delete().eq('id', tripId));
}

/**
 * Fixes a trip's date when a receipt was read with the wrong one. The receipt and its prices move;
 * a trip made from the receipt alone (no list) moves too. A list trip keeps the day it was finished.
 */
export async function changeTripDate(t: TripView, day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Pick a date.');
  if (t.receipt) {
    check(await db().from('receipts').update({ purchased_on: day }).eq('id', t.receipt.id));
    const lineIds = t.lines.map((l) => l.id);
    if (lineIds.length) check(await db().from('price_history').update({ observed_on: day }).in('receipt_line_id', lineIds));
  }
  if (!t.trip.list) {
    const at = new Date(`${day}T12:00:00`).toISOString();
    check(await db().from('trips').update({ started_at: at, completed_at: at }).eq('id', t.trip.id));
  }
}

/** Household (cleaning, bathroom, personal care) spending this month, from scanned receipts. */
export function householdSpend(lines: ReceiptLine[], categories: Category[]): { total: number; names: string[] } {
  const household = new Set(categories.filter((c) => c.kind === 'household').map((c) => c.id));
  const mine = lines.filter((l) => (l.category_id && household.has(l.category_id)) || l.tag === 'Household' || l.tag === 'Personal care');
  const byName = new Map<string, number>();
  for (const l of mine) if (l.name) byName.set(l.name, (byName.get(l.name) ?? 0) + Number(l.line_total ?? 0));
  return {
    total: Math.round(mine.reduce((s, l) => s + Number(l.line_total ?? 0), 0) * 100) / 100,
    names: [...byName].sort((a, b) => b[1] - a[1]).map(([n]) => n),
  };
}

export function useMonthSpending() {
  const { categories } = useReadyHousehold();
  const tick = useRefreshTick();
  type MonthSpend = { household: number; names: string[]; receipts: number };
  const [state, setState] = useState<MonthSpend | null>(() => cached<MonthSpend>('month-spend') ?? null);
  useEffect(() => {
    let live = true;
    (async () => {
      const now = new Date();
      const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      const receipts = (check(await db().from('receipts').select('*').gte('purchased_on', first)) as Receipt[]).filter(isScanned);
      const lines = receipts.length ? await linesFor(receipts.map((r) => r.id)) : [];
      const spend = householdSpend(lines, categories);
      if (live) setState(remember('month-spend', { household: spend.total, names: spend.names, receipts: receipts.length }));
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [categories, tick]);
  return state;
}
