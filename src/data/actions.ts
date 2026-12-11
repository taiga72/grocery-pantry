import { useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { addQty, type Qty } from '../lib/qty';
import { useReadyHousehold } from './HouseholdContext';
import type { Category, CategoryColor, Item, ListEntry, ListKind } from './types';

export interface NewEntryInput {
  list: ListKind;
  name: string;
  categoryId: string | null;
  qty: Qty;
  estPrice: number | null;
  repeat: boolean;
  remindLow: boolean;
  /** Reuse an existing catalog item (same name) instead of creating a new one. */
  itemId?: string | null;
}

const COLORS: CategoryColor[] = ['red', 'green', 'orange', 'blue', 'purple', 'neutral'];

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

/** Throws the PostgREST error so callers can show it and roll back. */
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export function useActions() {
  const h = useReadyHousehold();
  const { household, me, setEntries, setItems, setCategories } = h;
  const hid = household.id;

  return useMemo(() => {
    function patchLocal(id: string, patch: Partial<ListEntry>) {
      setEntries((es) => es.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    }

    async function setChecked(entry: ListEntry, checked: boolean) {
      const patch = { checked_at: checked ? new Date().toISOString() : null, checked_by: checked ? me.user_id : null };
      const before = { checked_at: entry.checked_at, checked_by: entry.checked_by };
      patchLocal(entry.id, patch);
      try {
        check(await db().from('list_entries').update(patch).eq('id', entry.id));
      } catch (e) {
        patchLocal(entry.id, before);
        throw e;
      }
    }

    async function addEntry(input: NewEntryInput): Promise<ListEntry> {
      let itemId = input.itemId ?? null;
      if (itemId && (input.repeat || input.remindLow)) {
        const patch: Partial<Item> = {};
        if (input.repeat) patch.repeat_list = input.list;
        if (input.remindLow) Object.assign(patch, { notify_low: true, track_stock: true });
        const updated = check(await db().from('items').update(patch).eq('id', itemId).select().single()) as Item;
        setItems((xs) => xs.map((x) => (x.id === itemId ? updated : x)));
      }
      if (!itemId) {
        const item = check(
          await db()
            .from('items')
            .insert({
              household_id: hid,
              name: input.name,
              category_id: input.categoryId,
              default_qty: input.qty.qty,
              unit: input.qty.unit,
              est_price: input.estPrice,
              repeat_list: input.repeat ? input.list : null,
              notify_low: input.remindLow,
              track_stock: input.remindLow,
            })
            .select()
            .single(),
        ) as Item;
        setItems((xs) => [...xs, item]);
        itemId = item.id;
      }
      const sort = Math.max(0, ...h.entries.filter((e) => e.list === input.list).map((e) => e.sort)) + 1;
      const entry = check(
        await db()
          .from('list_entries')
          .insert({
            household_id: hid,
            list: input.list,
            item_id: itemId,
            name: input.name,
            category_id: input.categoryId,
            qty: input.qty.qty,
            unit: input.qty.qty == null ? null : input.qty.unit,
            qty_note: input.qty.qty == null ? input.qty.unit : null,
            est_price: input.estPrice,
            sort,
            created_by: me.user_id,
          })
          .select()
          .single(),
      ) as ListEntry;
      setEntries((es) => [...es, entry]);
      return entry;
    }

    /** Adds the typed quantity into an existing entry and puts it back on the list (unchecked). */
    async function mergeInto(entry: ListEntry, extra: Qty, extraPrice: number | null) {
      const merged = addQty({ qty: entry.qty, unit: entry.unit }, extra);
      const patch: Partial<ListEntry> = { checked_at: null, checked_by: null };
      if (merged) {
        patch.qty = merged.qty;
        // Scale the estimate by unit price when we know it, else add the typed price.
        if (extraPrice != null) patch.est_price = (entry.est_price ?? 0) + extraPrice;
        else if (entry.est_price != null && entry.qty && merged.qty != null) patch.est_price = Math.round((entry.est_price / entry.qty) * merged.qty * 100) / 100;
      } else if (extra.qty != null || extra.unit) {
        const added = `+ ${[extra.qty, extra.unit].filter((x) => x != null).join(' ')}`;
        patch.qty_note = entry.qty_note ? `${entry.qty_note} ${added}` : added;
        if (extraPrice != null) patch.est_price = (entry.est_price ?? 0) + extraPrice;
      }
      const before: Partial<ListEntry> = {};
      for (const k of Object.keys(patch) as (keyof ListEntry)[]) (before as Record<string, unknown>)[k] = entry[k];
      patchLocal(entry.id, patch);
      try {
        check(await db().from('list_entries').update(patch).eq('id', entry.id));
      } catch (e) {
        patchLocal(entry.id, before);
        throw e;
      }
      return before;
    }

    async function updateEntry(entry: ListEntry, patch: Partial<ListEntry>) {
      patchLocal(entry.id, patch);
      try {
        check(await db().from('list_entries').update(patch).eq('id', entry.id));
      } catch (e) {
        patchLocal(entry.id, entry);
        throw e;
      }
    }

    async function removeEntry(entry: ListEntry) {
      setEntries((es) => es.filter((e) => e.id !== entry.id));
      try {
        check(await db().from('list_entries').delete().eq('id', entry.id));
      } catch (e) {
        setEntries((es) => [...es, entry]);
        throw e;
      }
    }

    /** Re-inserts a removed entry with its original id (used by Undo). */
    async function restoreEntry(entry: ListEntry) {
      setEntries((es) => [...es.filter((e) => e.id !== entry.id), entry]);
      const { id, household_id, list, item_id, name, category_id, qty, unit, qty_note, est_price, checked_at, checked_by, sort } = entry;
      check(await db().from('list_entries').insert({ id, household_id, list, item_id, name, category_id, qty, unit, qty_note, est_price, checked_at, checked_by, sort }));
    }

    /**
     * Completes a trip: records it, takes checked items off the list, and puts repeating
     * items (repeat_list = this list) back on unchecked for next time.
     */
    async function finishTrip(list: ListKind) {
      const checked = h.entries.filter((e) => e.list === list && e.checked_at);
      if (!checked.length) return { removed: 0, repeating: 0 };
      const repeatIds = new Set(h.items.filter((i) => i.repeat_list === list).map((i) => i.id));
      const repeating = checked.filter((e) => e.item_id && repeatIds.has(e.item_id));
      const oneOff = checked.filter((e) => !repeating.includes(e));
      const total = checked.reduce((s, e) => s + (e.est_price ?? 0), 0);
      const now = new Date().toISOString();

      check(await db().from('trips').insert({ household_id: hid, list, started_at: now, completed_at: now, total }));
      // Repeating items go back on unchecked, reset to their usual quantity and price
      // (so a one-off "Merge +1 kg" doesn't stick for every future trip).
      const itemById = new Map(h.items.map((i) => [i.id, i]));
      const resets = new Map<string, Partial<ListEntry>>();
      for (const e of repeating) {
        const it = itemById.get(e.item_id!)!;
        resets.set(e.id, {
          checked_at: null,
          checked_by: null,
          qty: it.default_qty,
          unit: it.unit,
          qty_note: it.qty_note,
          est_price: it.est_price,
        });
      }
      await Promise.all(
        [...resets].map(async ([id, patch]) => check(await db().from('list_entries').update(patch).eq('id', id))),
      );
      if (oneOff.length) {
        check(await db().from('list_entries').delete().in('id', oneOff.map((e) => e.id)));
      }
      const boughtItemIds = checked.map((e) => e.item_id).filter((x): x is string => !!x);
      if (boughtItemIds.length) {
        check(await db().from('items').update({ last_bought_at: now }).in('id', boughtItemIds));
      }
      const oneOffSet = new Set(oneOff.map((e) => e.id));
      setEntries((es) =>
        es.filter((e) => !oneOffSet.has(e.id)).map((e) => (resets.has(e.id) ? { ...e, ...resets.get(e.id) } : e)),
      );
      return { removed: oneOff.length, repeating: repeating.length };
    }

    async function addCategory(name: string): Promise<Category> {
      const used = new Set(h.categories.map((c) => c.color));
      const color = COLORS.find((c) => !used.has(c)) ?? 'neutral';
      const sort = Math.max(0, ...h.categories.map((c) => c.sort)) + 1;
      const cat = check(
        await db().from('categories').insert({ household_id: hid, name: name.trim(), short_name: name.trim(), color, sort }).select().single(),
      ) as Category;
      setCategories((cs) => [...cs, cat]);
      return cat;
    }

    async function updateCategory(cat: Category, patch: Partial<Category>) {
      setCategories((cs) => cs.map((c) => (c.id === cat.id ? { ...c, ...patch } : c)));
      try {
        check(await db().from('categories').update(patch).eq('id', cat.id));
      } catch (e) {
        setCategories((cs) => cs.map((c) => (c.id === cat.id ? cat : c)));
        throw e;
      }
    }

    return { setChecked, addEntry, mergeInto, updateEntry, removeEntry, restoreEntry, finishTrip, addCategory, updateCategory };
  }, [h, hid, me.user_id, setEntries, setItems, setCategories]);
}
