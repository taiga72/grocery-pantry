import { useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { useActions } from './actions';
import { useReadyHousehold } from './HouseholdContext';
import { barcodeVariants } from '../lib/barcode';
import {
  boughtQty,
  isPastReceipt,
  itemIdOf,
  linePerUnit,
  matchSavedLine,
  estimateFor,
  newEstimate,
  placeForNew,
  priceChange,
  spendingCategory,
  spendingTag,
  stockAfter,
  summarize,
  type Per,
  type PricePoint,
  type ReceiptDraft,
} from './receipts';
import { barcodeFromLine } from '../lib/barcode';
import type { Barcode, Item, ListEntry, ListKind, Receipt, ReceiptLine, Trip } from './types';

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

const ATTACH_WINDOW_HOURS = 18;

export interface LastPaid {
  price: number;
  per: string | null;
  store: string | null;
  on: string;
}

export function useScanActions() {
  const h = useReadyHousehold();
  const actions = useActions();
  const { household, me, setItems, setEntries } = h;
  const hid = household.id;

  return useMemo(() => {
    async function priceHistory(): Promise<PricePoint[]> {
      return check(
        await db().from('price_history').select('item_id, price, per_unit, observed_on').order('observed_on', { ascending: false }).limit(1000),
      ) as PricePoint[];
    }

    async function trip(id: string): Promise<Trip | null> {
      const rows = check(await db().from('trips').select('*').eq('id', id)) as Trip[];
      return rows[0] ?? null;
    }

    /** A trip finished in the last few hours that has no scanned receipt yet. */
    async function recentTripWithoutReceipt(): Promise<Trip | null> {
      const since = new Date(Date.now() - ATTACH_WINDOW_HOURS * 3600_000).toISOString();
      const trips = check(
        await db().from('trips').select('*').gte('completed_at', since).order('completed_at', { ascending: false }).limit(5),
      ) as Trip[];
      if (!trips.length) return null;
      const receipts = check(await db().from('receipts').select('id, trip_id, raw').in('trip_id', trips.map((t) => t.id))) as Pick<Receipt, 'id' | 'trip_id' | 'raw'>[];
      return trips.find((t) => !receipts.some((r) => r.trip_id === t.id && r.raw?.source !== 'list')) ?? null;
    }

    async function recordPrice(itemId: string, price: number, per: Per | 'pack', source: 'receipt' | 'price_tag' | 'manual', store: string | null, receiptLineId: string | null = null, observedOn: string | null = null) {
      check(
        await db().from('price_history').insert({
          household_id: hid,
          item_id: itemId,
          price,
          per_unit: per,
          store,
          source,
          receipt_line_id: receiptLineId,
          ...(observedOn ? { observed_on: observedOn } : {}),
        }),
      );
    }

    async function saveReceipt(draft: ReceiptDraft, history: PricePoint[]) {
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      let items: Item[] = [...h.items];
      const lines = draft.lines.map((l) => ({ ...l }));
      const store = draft.store?.trim() || null;
      // An old receipt: a past trip on its own date. The list is left as it is; stock is added only if switched on.
      const past = !draft.attachTrip && isPastReceipt(draft.purchased_on);
      const pastStock = past && draft.pastToPantry === true;
      if (past) {
        for (const l of lines) {
          if (l.action.kind === 'list') l.action = { kind: 'item', itemId: l.action.itemId };
          // Pantry switched off: products not in the pantry yet are only counted in spending.
          if (l.action.kind === 'new' && !pastStock) l.action = { kind: 'tag', tag: spendingTag({ ...l, action: { kind: 'new' } }) ?? 'Other' };
        }
      }

      // 1. New pantry items for lines going into the pantry for the first time.
      for (const l of lines) {
        if (l.action.kind !== 'new') continue;
        const existing = items.find((i) => !i.archived && i.name.toLowerCase() === l.name.trim().toLowerCase());
        const place = placeForNew(l, h.categories, h.locations);
        const item =
          existing ??
          (check(
            await db()
              .from('items')
              .insert({ household_id: hid, name: l.name.trim(), ...place, track_stock: true, unit: l.weight_kg ? 'kg' : null })
              .select()
              .single(),
          ) as Item);
        if (!existing) items.push(item);
        l.action = { kind: 'item', itemId: item.id };
      }

      // 2. The receipt and its lines.
      const summary = summarize({ ...draft, lines }, items, history);
      const total = draft.total ?? summary.linesTotal;
      const receipt = check(
        await db()
          .from('receipts')
          .insert({
            household_id: hid,
            trip_id: draft.attachTrip?.id ?? null,
            store,
            branch: draft.branch?.trim() || null,
            purchased_on: draft.purchased_on || today,
            total,
            raw: { source: 'scan', notes: draft.notes },
            created_by: me.user_id,
          })
          .select()
          .single(),
      ) as Receipt;
      const kept = lines.filter((l) => l.action.kind !== 'skip');
      const inserted = kept.length
        ? (check(
            await db()
              .from('receipt_lines')
              .insert(
                kept.map((l, i) => ({
                  household_id: hid,
                  receipt_id: receipt.id,
                  position: i,
                  raw_text: l.raw_text,
                  name: l.name,
                  qty: l.qty,
                  unit_price: l.unit_price,
                  weight_kg: l.weight_kg,
                  line_total: l.line_total,
                  tag: spendingTag(l),
                  category_id: spendingCategory(l, items, h.categories),
                  item_id: itemIdOf(l.action),
                  list_entry_id: l.action.kind === 'list' ? l.action.entryId : null,
                })),
              )
              .select('id, position'),
          ) as { id: string; position: number }[])
        : [];
      const lineId = (i: number) => inserted.find((r) => r.position === i)?.id ?? null;

      // 3. Prices and pantry stock.
      const attach = draft.attachTrip;
      const alreadyStocked = (item: Item) =>
        !!attach?.completed_at && !!item.last_bought_at && new Date(item.last_bought_at).getTime() >= new Date(attach.completed_at).getTime() - 10 * 60_000;
      const patches = new Map<string, Partial<Item>>();
      const prices: Promise<void>[] = [];
      const repriced = new Map<string, { perUnit: number; per: Per }>();
      kept.forEach((l, i) => {
        const id = itemIdOf(l.action);
        if (!id || l.kind !== 'item') return;
        const base = items.find((x) => x.id === id);
        if (!base) return;
        const item = { ...base, ...patches.get(id) } as Item;
        const patch: Partial<Item> = { ...patches.get(id), last_price: l.line_total };
        const per = linePerUnit(l);
        const change = priceChange(l, items, history);
        // The plan follows the latest price paid (a past receipt leaves newer plans alone).
        if (per && !past) {
          const est = newEstimate(item, { perUnit: per.price, per: per.per });
          if (est != null && est !== Number(item.est_price)) patch.est_price = est;
          repriced.set(id, { perUnit: per.price, per: per.per });
        }
        if (per) prices.push(recordPrice(id, per.price, per.per, 'receipt', store, lineId(i), draft.purchased_on || null));
        // First real price for an item: keep the old plan as a starting point, so Budget can show "planned ₱90/kg → ₱190/kg".
        if (change && !past && !history.some((p) => p.item_id === id && (p.per_unit ?? 'pc') === change.per)) {
          const day = draft.purchased_on || today;
          const [y, m, d] = day.split('-').map(Number);
          const before = new Date(y, m - 1, d - 1);
          const prev = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}-${String(before.getDate()).padStart(2, '0')}`;
          prices.push(recordPrice(id, change.previous, change.per, 'manual', null, null, prev));
        }
        if (past) {
          // Newer prices stay as they are; stock goes in only if asked.
          if (pastStock && l.action.kind === 'item') {
            const boughtAt = new Date(`${draft.purchased_on}T12:00:00`).toISOString();
            const keep: Partial<Item> = { ...patches.get(id), track_stock: true, ...stockAfter(item, boughtQty(l, item)) };
            if (!base.last_bought_at || base.last_bought_at < boughtAt) keep.last_bought_at = boughtAt;
            patches.set(id, keep);
          }
          return;
        }
        if (l.action.kind === 'item' && !alreadyStocked(base)) {
          Object.assign(patch, { track_stock: true, last_bought_at: now, ...stockAfter(item, boughtQty(l, item)) });
        }
        patches.set(id, patch);
      });
      await Promise.all(prices);
      await Promise.all([...patches].map(async ([id, p]) => check(await db().from('items').update(p).eq('id', id))));
      items = items.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x));
      setItems(items);

      // 3b. Waiting list entries for those items get the new price, scaled to their own amount.
      const byEst = new Map<number, string[]>();
      for (const e of h.entries) {
        const change = !e.checked_at && e.item_id ? repriced.get(e.item_id) : undefined;
        if (!change) continue;
        const item = items.find((x) => x.id === e.item_id);
        const est = estimateFor(e.qty != null ? { qty: e.qty, unit: e.unit } : { qty: item?.default_qty ?? null, unit: item?.unit ?? null }, change);
        if (est == null || est === e.est_price) continue;
        byEst.set(est, [...(byEst.get(est) ?? []), e.id]);
      }
      for (const [est, ids] of byEst) check(await db().from('list_entries').update({ est_price: est }).in('id', ids));
      if (byEst.size) {
        const newEst = new Map([...byEst].flatMap(([est, ids]) => ids.map((id) => [id, est] as const)));
        setEntries((es) => es.map((e) => (newEst.has(e.id) ? { ...e, est_price: newEst.get(e.id)! } : e)));
      }

      // 4. Barcodes printed on the receipt, so scanning the product later finds it.
      await rememberReceiptBarcodes(kept, items).catch(() => undefined);

      // 5. Trip: attach to the one already finished, record a past one, or check off and finish now.
      let tripId: string | null = attach?.id ?? null;
      const finished: ListKind[] = [];
      if (past) {
        const at = new Date(`${draft.purchased_on}T12:00:00`).toISOString();
        const t = check(
          await db().from('trips').insert({ household_id: hid, list: null, store, started_at: at, completed_at: at, total }).select('id').single(),
        ) as { id: string };
        check(await db().from('receipts').update({ trip_id: t.id }).eq('id', receipt.id));
        tripId = t.id;
      } else if (attach) {
        check(await db().from('trips').update({ total, store }).eq('id', attach.id));
        const old = check(await db().from('receipts').select('id, raw').eq('trip_id', attach.id)) as Pick<Receipt, 'id' | 'raw'>[];
        const snapshots = old.filter((r) => r.id !== receipt.id && r.raw?.source === 'list').map((r) => r.id);
        if (snapshots.length) check(await db().from('receipts').delete().in('id', snapshots));
      } else {
        const listLines = kept.filter((l) => l.action.kind === 'list');
        const checkIds = new Set(listLines.map((l) => (l.action as { entryId: string }).entryId));
        let entries: ListEntry[] = h.entries.map((e) => {
          if (!checkIds.has(e.id)) return e;
          const line = listLines.find((l) => (l.action as { entryId: string }).entryId === e.id)!;
          // Weighed items: stock gets the weight on the receipt, not the planned amount.
          const unit = e.unit?.toLowerCase();
          const weighed = line.weight_kg != null && (unit === 'kg' || unit === 'g')
            ? { qty: unit === 'kg' ? line.weight_kg : Math.round(line.weight_kg * 1000), unit: e.unit }
            : {};
          return { ...e, ...weighed, checked_at: e.checked_at ?? now, checked_by: e.checked_by ?? me.user_id };
        });
        if (checkIds.size) {
          check(await db().from('list_entries').update({ checked_at: now, checked_by: me.user_id }).in('id', [...checkIds]).is('checked_at', null));
          setEntries((es) => es.map((e) => (checkIds.has(e.id) && !e.checked_at ? { ...e, checked_at: now, checked_by: me.user_id } : e)));
        }
        const counts = new Map<ListKind, number>();
        for (const e of entries) if (checkIds.has(e.id)) counts.set(e.list, (counts.get(e.list) ?? 0) + 1);
        const order = [...counts].sort((a, b) => b[1] - a[1]).map(([k]) => k);
        for (const list of order) {
          const primary = list === order[0];
          const r = await actions.finishTrip(list, { entries, items, store, at: now, total, receiptId: receipt.id, tripId: primary ? null : tripId });
          if (primary) tripId = r.tripId;
          finished.push(list);
          entries = entries.filter((e) => e.list !== list || !e.checked_at);
        }
        if (!tripId) {
          // Nothing from the list: still record the shop so it shows in Past trips.
          const t = check(
            await db().from('trips').insert({ household_id: hid, list: null, store, started_at: now, completed_at: now, total }).select('id').single(),
          ) as { id: string };
          check(await db().from('receipts').update({ trip_id: t.id }).eq('id', receipt.id));
          tripId = t.id;
        }
      }
      return { receiptId: receipt.id, tripId, finished, summary, past };
    }

    /** New codes are added; a code saved earlier without an item gets linked. Links the person made are kept. */
    async function rememberReceiptBarcodes(lines: ReceiptDraft['lines'], items: Item[]) {
      const found = new Map<string, { name: string; itemId: string | null }>();
      for (const l of lines) {
        if (!l.barcode || l.kind !== 'item' || l.action.kind === 'skip') continue;
        const itemId = itemIdOf(l.action);
        const item = itemId ? items.find((i) => i.id === itemId) : undefined;
        const prev = found.get(l.barcode);
        if (!prev || (!prev.itemId && itemId)) found.set(l.barcode, { name: item?.name ?? l.name.trim(), itemId: item?.id ?? null });
      }
      if (!found.size) return;
      const lookups = [...found.keys()].flatMap(barcodeVariants);
      const existing = check(await db().from('barcodes').select('*').in('code', lookups)) as Barcode[];
      const fresh: Barcode[] = [];
      for (const [code, v] of found) {
        const variants = barcodeVariants(code);
        const rows = existing.filter((r) => variants.includes(r.code));
        if (!rows.length) fresh.push({ household_id: hid, code, name: v.name, item_id: v.itemId });
        else if (v.itemId && rows.every((r) => !r.item_id)) {
          check(await db().from('barcodes').update({ item_id: v.itemId, name: v.name }).eq('code', rows[0].code));
        }
      }
      if (fresh.length) check(await db().from('barcodes').insert(fresh));
    }

    async function findBarcode(code: string): Promise<Barcode | null> {
      const variants = barcodeVariants(code);
      const rows = check(await db().from('barcodes').select('*').in('code', variants)) as Barcode[];
      const best = rows.find((r) => r.code === code) ?? rows.find((r) => r.item_id) ?? rows[0];
      if (best) return best;
      const item = h.items.find((i) => !i.archived && i.barcode != null && variants.includes(i.barcode));
      return item ? { household_id: hid, code, name: item.name, item_id: item.id } : null;
    }

    /** What was last paid for a product: from its item's price history, or a receipt line that printed this barcode. */
    async function lastPaid(code: string | null, itemId: string | null): Promise<LastPaid | null> {
      const options: LastPaid[] = [];
      if (itemId) {
        const rows = check(
          await db().from('price_history').select('price, per_unit, store, observed_on').eq('item_id', itemId).order('observed_on', { ascending: false }).limit(1),
        ) as { price: number; per_unit: string | null; store: string | null; observed_on: string }[];
        if (rows[0]) options.push({ price: Number(rows[0].price), per: rows[0].per_unit, store: rows[0].store, on: rows[0].observed_on });
      }
      const core = code?.replace(/\D/g, '').replace(/^0+/, '');
      if (core && core.length >= 7) {
        const lines = check(
          await db().from('receipt_lines').select('receipt_id, qty, unit_price, weight_kg, line_total').ilike('raw_text', `%${core}%`).limit(20),
        ) as { receipt_id: string; qty: number | null; unit_price: number | null; weight_kg: number | null; line_total: number }[];
        if (lines.length) {
          const receipts = check(
            await db().from('receipts').select('id, store, purchased_on').in('id', [...new Set(lines.map((l) => l.receipt_id))]),
          ) as { id: string; store: string | null; purchased_on: string | null }[];
          for (const l of lines) {
            const r = receipts.find((x) => x.id === l.receipt_id);
            if (!r?.purchased_on) continue;
            const weighed = l.weight_kg != null && l.weight_kg > 0;
            const price = weighed ? (l.unit_price ?? Number(l.line_total) / l.weight_kg!) : (l.unit_price ?? Number(l.line_total) / (l.qty || 1));
            options.push({ price: Number(price), per: weighed ? 'kg' : 'pc', store: r.store, on: r.purchased_on });
          }
        }
      }
      return options.sort((a, b) => b.on.localeCompare(a.on))[0] ?? null;
    }

    /** Remembers what a barcode is, so the next scan of it is instant. */
    async function rememberBarcode(code: string, name: string, itemId: string | null) {
      check(await db().from('barcodes').upsert({ household_id: hid, code, name, item_id: itemId }, { onConflict: 'household_id,code' }));
      if (itemId) {
        const item = h.items.find((i) => i.id === itemId);
        if (item && item.barcode !== code) await actions.updateItem(item, { barcode: code });
      }
    }

    async function newItem(name: string, opts: { categoryId?: string | null; locationId?: string | null; barcode?: string | null; unit?: string | null } = {}) {
      const location = opts.locationId ?? h.locations.find((l) => l.kind === 'food' && !l.archived)?.id ?? null;
      const item = check(
        await db()
          .from('items')
          .insert({ household_id: hid, name: name.trim(), category_id: opts.categoryId ?? null, location_id: location, barcode: opts.barcode ?? null, unit: opts.unit ?? null, track_stock: true })
          .select()
          .single(),
      ) as Item;
      setItems((xs) => [...xs, item]);
      return item;
    }

    /**
     * Puts lines of a saved receipt that never reached the pantry (e.g. snacks saved as spending only) into it:
     * finds or creates each item, adds the amount bought, links the line, and records its price.
     */
    async function addLinesToPantry(lines: ReceiptLine[], purchasedOn: string | null, store: string | null) {
      let items: Item[] = [...h.items];
      const boughtAt = purchasedOn ? new Date(`${purchasedOn}T12:00:00`).toISOString() : new Date().toISOString();
      const patches = new Map<string, Partial<Item>>();
      const linked: ReceiptDraft['lines'] = [];
      for (const l of lines) {
        const name = (l.name ?? l.raw_text ?? '').trim();
        if (!name) continue;
        const weight = l.weight_kg != null ? Number(l.weight_kg) : null;
        let item = matchSavedLine(name, items) ?? undefined;
        if (!item) {
          const group = h.categories.find((c) => c.id === l.category_id)?.name ?? null;
          const place = placeForNew({ storage: null, food_group: group, tag: l.tag, weight_kg: weight, name: l.name ?? undefined }, h.categories, h.locations);
          if (l.category_id && !place.category_id) place.category_id = l.category_id;
          item = check(
            await db().from('items').insert({ household_id: hid, name, ...place, track_stock: true, unit: weight ? 'kg' : null }).select().single(),
          ) as Item;
          items.push(item);
        }
        const current = { ...item, ...patches.get(item.id) } as Item;
        const bought = boughtQty({ qty: l.qty != null ? Number(l.qty) : null, weight_kg: weight }, current);
        const patch: Partial<Item> = { ...patches.get(item.id), track_stock: true, ...stockAfter(current, bought) };
        if (!item.last_bought_at || item.last_bought_at < boughtAt) patch.last_bought_at = boughtAt;
        if (l.line_total != null) patch.last_price = Number(l.line_total);
        patches.set(item.id, patch);
        check(await db().from('receipt_lines').update({ item_id: item.id }).eq('id', l.id));
        const per = linePerUnit({ qty: l.qty != null ? Number(l.qty) : null, unit_price: l.unit_price != null ? Number(l.unit_price) : null, weight_kg: weight, line_total: Number(l.line_total ?? 0) });
        if (per) await recordPrice(item.id, per.price, per.per, 'receipt', store, l.id, purchasedOn);
        const barcode = barcodeFromLine(null, l.raw_text ?? '');
        if (barcode) {
          linked.push({ key: l.id, raw_text: l.raw_text ?? '', name, kind: 'item', qty: null, unit_price: null, weight_kg: null, line_total: 0, barcode, action: { kind: 'item', itemId: item.id } });
        }
      }
      await Promise.all([...patches].map(async ([id, p]) => check(await db().from('items').update(p).eq('id', id))));
      items = items.map((x) => (patches.has(x.id) ? { ...x, ...patches.get(x.id) } : x));
      setItems(items);
      await rememberReceiptBarcodes(linked, items).catch(() => undefined);
      return patches.size;
    }

    /** +n in the pantry (count-style stock). */
    async function addStock(item: Item, n = 1) {
      const next = stockAfter(item, { qty: n, unit: item.stock_unit });
      await actions.updateItem(item, { track_stock: true, ...next });
      return next;
    }

    return { priceHistory, trip, recentTripWithoutReceipt, recordPrice, saveReceipt, addLinesToPantry, findBarcode, lastPaid, rememberBarcode, newItem, addStock };
  }, [h, hid, me.user_id, actions, setItems, setEntries]);
}
