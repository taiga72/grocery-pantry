import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Receipt, ReceiptLine, Trip } from './types';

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
  const out: ReceiptLine[] = [];
  for (let i = 0; i < receiptIds.length; i += 50) {
    const chunk = receiptIds.slice(i, i + 50);
    out.push(...(check(await db().from('receipt_lines').select('*').in('receipt_id', chunk)) as ReceiptLine[]));
  }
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
  const [state, setState] = useState<Load<TripView[]>>({ status: 'loading' });
  const reload = useCallback(async () => {
    try {
      const since = days == null ? '1970-01-01T00:00:00Z' : new Date(Date.now() - days * 86400_000).toISOString();
      setState({ status: 'ready', data: await loadTrips(since) });
    } catch (e) {
      setState({ status: 'error', error: (e as Error).message });
    }
  }, [days]);
  useEffect(() => void reload(), [reload]);
  return { ...state, reload };
}

export function useTrip(id: string) {
  const [state, setState] = useState<Load<TripView | null>>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    loadTrips('', id)
      .then((t) => live && setState({ status: 'ready', data: t[0] ?? null }))
      .catch((e) => live && setState({ status: 'error', error: (e as Error).message }));
    return () => {
      live = false;
    };
  }, [id, version]);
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
