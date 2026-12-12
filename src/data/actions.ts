import { useMemo } from 'react';
import { qtyLabel } from '../lib/format';
import { supabase } from '../lib/supabase';
import { addQty, type Qty } from '../lib/qty';
import { useReadyHousehold } from './HouseholdContext';
import { isLow, listFor, pendingEntry, type NotificationSettings } from './pantry';
import { locationFor, smartDefaults } from './aisles';
import { BASE_COLORS, CATEGORY_COLORS, type Category, type CategoryColor, type Household, type Item, type ListEntry, type ListKind, type Location } from './types';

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
  /** Where a new item will be kept once bought (smart default from its name). */
  locationId?: string | null;
}


function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

/** Throws the PostgREST error so callers can show it and roll back. */
function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

/** The database still has the old colour list (category-colors SQL not run yet). */
export function isColorCheckError(e: unknown): boolean {
  return (e as { code?: string })?.code === '23514' || /categories_color_check/.test(String((e as Error)?.message));
}

/** The colour used by the fewest categories (first in palette order on a tie). */
function nextColor(categories: Category[], palette: CategoryColor[]): CategoryColor {
  const count = (c: CategoryColor) => categories.filter((x) => !x.archived && x.color === c).length;
  const options = palette.filter((c) => c !== 'neutral');
  return options.reduce((best, c) => (count(c) < count(best) ? c : best), options[0]);
}

export function useActions() {
  const h = useReadyHousehold();
  const { household, me, setEntries, setItems, setCategories, setLocations, setHousehold } = h;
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
              location_id: input.locationId ?? null,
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

    /** Empties the shopping list (Clear list). Returns what was removed, for Undo. */
    async function clearList(list: ListEntry[]): Promise<ListEntry[]> {
      if (!list.length) return [];
      const ids = new Set(list.map((e) => e.id));
      setEntries((es) => es.filter((e) => !ids.has(e.id)));
      try {
        check(await db().from('list_entries').delete().in('id', [...ids]));
      } catch (e) {
        setEntries((es) => [...es.filter((x) => !ids.has(x.id)), ...list]);
        throw e;
      }
      return list;
    }

    /** Puts cleared entries back with their original ids. */
    async function restoreEntries(list: ListEntry[]) {
      if (!list.length) return;
      const ids = new Set(list.map((e) => e.id));
      setEntries((es) => [...es.filter((e) => !ids.has(e.id)), ...list]);
      check(await db().from('list_entries').insert(list.map(({ id, household_id, list: l, item_id, name, category_id, qty, unit, qty_note, est_price, checked_at, checked_by, sort }) =>
        ({ id, household_id, list: l, item_id, name, category_id, qty, unit, qty_note, est_price, checked_at, checked_by, sort }))));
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
    /**
     * Ends a shopping run for one list: checked repeating entries reset, one-offs go, bought
     * items get stock. Saves the trip, plus a snapshot of what was checked off so Past trips
     * can show it even without a scanned receipt. Receipt saving passes its own entries/items.
     */
    async function finishTrip(
      list: ListKind,
      opts: {
        entries?: ListEntry[]; items?: Item[]; store?: string | null; total?: number | null; at?: string;
        /** The scanned receipt for this trip (no list snapshot is saved then). */
        receiptId?: string | null;
        /** Fold into a trip already saved for the same receipt (a receipt covering both lists). */
        tripId?: string | null;
      } = {},
    ) {
      const allEntries = opts.entries ?? h.entries;
      const allItems = opts.items ?? h.items;
      const checked = allEntries.filter((e) => e.list === list && e.checked_at);
      if (!checked.length) return { removed: 0, repeating: 0, stocked: 0, tripId: null as string | null };
      const repeatIds = new Set(allItems.filter((i) => i.repeat_list === list).map((i) => i.id));
      const repeating = checked.filter((e) => e.item_id && repeatIds.has(e.item_id));
      const oneOff = checked.filter((e) => !repeating.includes(e));
      const estimate = checked.reduce((s, e) => s + (e.est_price ?? 0), 0);
      const now = opts.at ?? new Date().toISOString();

      const trip = opts.tripId
        ? { id: opts.tripId }
        : (check(
            await db()
              .from('trips')
              .insert({ household_id: hid, list, store: opts.store ?? null, started_at: now, completed_at: now, total: opts.total ?? estimate })
              .select('id')
              .single(),
          ) as { id: string });
      if (opts.tripId) {
        // Already linked to its receipt.
      } else if (opts.receiptId) {
        check(await db().from('receipts').update({ trip_id: trip.id }).eq('id', opts.receiptId));
      } else {
        await saveListSnapshot(trip.id, list, checked, estimate, now).catch((e) => console.warn('trip snapshot not saved', e));
      }
      // Repeating items go back on unchecked, reset to their usual quantity and price
      // (so a one-off "Merge +1 kg" doesn't stick for every future trip).
      const itemById = new Map(allItems.map((i) => [i.id, i]));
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
      // Bought items land in the pantry: add the bought amount to the stock count.
      // Items that never had a spot get one from their name (or their category), else the cupboard.
      const placeFor = (it: Item): string | null => {
        const cat = h.categories.find((c) => c.id === it.category_id);
        if (cat?.kind === 'household') return h.locations.find((l) => !l.archived && l.kind === 'household')?.id ?? null;
        return (smartDefaults(it.name, h.categories, h.locations).location ?? locationFor('cupboard', h.locations) ?? h.locations.find((l) => !l.archived && l.kind === 'food'))?.id ?? null;
      };
      const itemPatches = new Map<string, Partial<Item>>();
      for (const e of checked) {
        const it = e.item_id ? itemById.get(e.item_id) : undefined;
        if (!it) continue;
        const prev = itemPatches.get(it.id);
        const counted = prev ?? (it.stock_qty != null && it.stock_qty > 0 ? it : null);
        const base = counted
          ? { qty: counted.stock_qty ?? 0, unit: counted.stock_unit ?? null }
          : { qty: 0, unit: e.unit };
        const bought = e.qty != null ? { qty: e.qty, unit: e.unit } : { qty: 1, unit: base.unit };
        const sum = base.qty === 0 ? { qty: bought.qty, unit: bought.unit ?? base.unit } : addQty(base, bought);
        itemPatches.set(it.id, {
          ...(it.location_id ? {} : { location_id: placeFor(it) }),
          track_stock: true,
          stock_qty: sum ? sum.qty : base.qty,
          stock_unit: sum ? sum.unit : base.unit,
          last_bought_at: now,
          ...(e.est_price != null && !opts.receiptId ? { last_price: e.est_price } : {}),
        });
      }
      await Promise.all(
        [...itemPatches].map(async ([id, patch]) => check(await db().from('items').update(patch).eq('id', id))),
      );
      setItems((xs) => xs.map((x) => (itemPatches.has(x.id) ? { ...x, ...itemPatches.get(x.id) } : x)));
      const oneOffSet = new Set(oneOff.map((e) => e.id));
      setEntries((es) =>
        es.filter((e) => !oneOffSet.has(e.id)).map((e) => (resets.has(e.id) ? { ...e, ...resets.get(e.id) } : e)),
      );
      return { removed: oneOff.length, repeating: repeating.length, stocked: itemPatches.size, tripId: trip.id };
    }

    /** What was checked off, at list prices. Replaced if a real receipt is scanned for the trip later. */
    async function saveListSnapshot(tripId: string, list: ListKind, checked: ListEntry[], estimate: number, at: string) {
      const receipt = check(
        await db()
          .from('receipts')
          .insert({
            household_id: hid,
            trip_id: tripId,
            purchased_on: at.slice(0, 10),
            total: estimate,
            raw: { source: 'list', list },
            created_by: me.user_id,
          })
          .select('id')
          .single(),
      ) as { id: string };
      check(
        await db()
          .from('receipt_lines')
          .insert(
            checked.map((e, i) => ({
              household_id: hid,
              receipt_id: receipt.id,
              position: i,
              raw_text: qtyLabel(e) || null,
              name: e.name,
              qty: e.qty,
              line_total: e.est_price,
              category_id: e.category_id,
              item_id: e.item_id,
            })),
          ),
      );
    }

    async function addCategory(name: string): Promise<Category> {
      const sort = Math.max(0, ...h.categories.map((c) => c.sort)) + 1;
      const insert = async (color: CategoryColor) =>
        check(
          await db().from('categories').insert({ household_id: hid, name: name.trim(), short_name: name.trim(), color, sort }).select().single(),
        ) as Category;
      let cat: Category;
      try {
        cat = await insert(nextColor(h.categories, CATEGORY_COLORS));
      } catch (e) {
        // Older databases only allow the first five colours.
        if (!isColorCheckError(e)) throw e;
        cat = await insert(nextColor(h.categories, BASE_COLORS));
      }
      setCategories((cs) => [...cs, cat]);
      return cat;
    }

    /** Deletes a category. Its items, list entries and receipt lines keep existing without a category. */
    async function deleteCategory(cat: Category) {
      check(await db().from('categories').delete().eq('id', cat.id));
      setCategories((cs) => cs.filter((c) => c.id !== cat.id));
      setItems((is) => is.map((i) => (i.category_id === cat.id ? { ...i, category_id: null } : i)));
      setEntries((es) => es.map((e) => (e.category_id === cat.id ? { ...e, category_id: null } : e)));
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

    /** Puts an item on its list (its repeat list, else Weekly). Returns null if it's already waiting there. */
    async function addItemToList(item: Item, list: ListKind = listFor(item)): Promise<ListEntry | null> {
      if (pendingEntry(h.entries, item.id)) return null;
      return addEntry({
        list,
        name: item.name,
        categoryId: item.category_id,
        qty: { qty: item.default_qty, unit: item.default_qty == null ? item.qty_note : item.unit },
        estPrice: item.est_price,
        repeat: false,
        remindLow: false,
        itemId: item.id,
      });
    }

    /**
     * Saves item changes. If the item just became low and "add to list automatically" is on,
     * it goes on its list. Returns the entry that was auto-added, if any.
     */
    async function updateItem(item: Item, patch: Partial<Item>): Promise<ListEntry | null> {
      const next = { ...item, ...patch };
      setItems((xs) => xs.map((x) => (x.id === item.id ? next : x)));
      try {
        check(await db().from('items').update(patch).eq('id', item.id));
      } catch (e) {
        setItems((xs) => xs.map((x) => (x.id === item.id ? item : x)));
        throw e;
      }
      if (next.auto_add_when_low && isLow(next) && !isLow(item)) {
        return addItemToList(next);
      }
      return null;
    }

    /** Applies one change to several items at once (batch edit). Waiting list entries follow a new category. */
    async function updateItems(list: Item[], patch: Partial<Item>) {
      if (!list.length) return;
      const ids = new Set(list.map((i) => i.id));
      const before = new Map(list.map((i) => [i.id, i]));
      setItems((xs) => xs.map((x) => (ids.has(x.id) ? { ...x, ...patch } : x)));
      try {
        check(await db().from('items').update(patch).in('id', [...ids]));
      } catch (e) {
        setItems((xs) => xs.map((x) => before.get(x.id) ?? x));
        throw e;
      }
      if ('category_id' in patch) {
        const waiting = h.entries.filter((e) => e.item_id && ids.has(e.item_id) && !e.checked_at && e.category_id !== patch.category_id);
        if (waiting.length) {
          const wid = new Set(waiting.map((e) => e.id));
          setEntries((es) => es.map((e) => (wid.has(e.id) ? { ...e, category_id: patch.category_id ?? null } : e)));
          await db().from('list_entries').update({ category_id: patch.category_id ?? null }).in('id', [...wid]);
        }
      }
    }

    /** Puts items back the way they were (undo for a batch edit). */
    async function restoreItems(list: Item[], keys: (keyof Item)[]) {
      for (const i of list) {
        const patch = Object.fromEntries(keys.map((k) => [k, i[k]])) as Partial<Item>;
        setItems((xs) => xs.map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
        check(await db().from('items').update(patch).eq('id', i.id));
      }
    }

    async function addPantryItem(input: {
      name: string; locationId: string; categoryId: string | null; section: string | null;
      stockQty: number | null; stockUnit: string | null; minQty: number | null; bestBefore: string | null;
    }): Promise<Item> {
      const item = check(
        await db()
          .from('items')
          .insert({
            household_id: hid,
            name: input.name,
            location_id: input.locationId,
            category_id: input.categoryId,
            section: input.section,
            track_stock: true,
            stock_qty: input.stockQty,
            stock_unit: input.stockUnit,
            unit: input.stockUnit,
            min_qty: input.minQty,
            notify_low: input.minQty != null,
            best_before: input.bestBefore,
          })
          .select()
          .single(),
      ) as Item;
      setItems((xs) => [...xs, item]);
      return item;
    }

    async function updateNotifications(patch: Partial<NotificationSettings>) {
      const settings = { ...household.settings, notifications: { ...((household.settings?.notifications as object) ?? {}), ...patch } };
      setHousehold((cur) => (cur ? { ...cur, settings } : cur));
      try {
        check(await db().from('households').update({ settings }).eq('id', hid));
      } catch (e) {
        setHousehold((cur) => (cur ? ({ ...cur, settings: household.settings } as Household) : cur));
        throw e;
      }
    }

    /** Merges keys into households.settings (e.g. snack_limit). */
    async function updateSettings(patch: Record<string, unknown>) {
      const settings = { ...household.settings, ...patch };
      setHousehold((cur) => (cur ? { ...cur, settings } : cur));
      try {
        check(await db().from('households').update({ settings }).eq('id', hid));
      } catch (e) {
        setHousehold((cur) => (cur ? ({ ...cur, settings: household.settings } as Household) : cur));
        throw e;
      }
    }

    async function updateBudget(monthly: number, settingsPatch: Record<string, unknown> = {}) {
      const before = household;
      const next = { ...household, monthly_budget: monthly, settings: { ...household.settings, ...settingsPatch } } as Household;
      setHousehold((cur) => (cur ? next : cur));
      try {
        check(await db().from('households').update({ monthly_budget: monthly, settings: next.settings }).eq('id', hid));
      } catch (e) {
        setHousehold((cur) => (cur ? before : cur));
        throw e;
      }
    }

    async function addLocation(name: string): Promise<Location> {
      const sort = Math.max(0, ...h.locations.map((l) => l.sort)) + 1;
      const loc = check(await db().from('locations').insert({ household_id: hid, name: name.trim(), sort }).select().single()) as Location;
      setLocations((ls) => [...ls, loc]);
      return loc;
    }

    async function updateLocation(loc: Location, patch: Partial<Location>) {
      setLocations((ls) => ls.map((l) => (l.id === loc.id ? { ...l, ...patch } : l)));
      try {
        check(await db().from('locations').update(patch).eq('id', loc.id));
      } catch (e) {
        setLocations((ls) => ls.map((l) => (l.id === loc.id ? loc : l)));
        throw e;
      }
    }

    return {
      setChecked, addEntry, mergeInto, updateEntry, removeEntry, restoreEntry, clearList, restoreEntries, finishTrip, addCategory, updateCategory, deleteCategory,
      addItemToList, updateItem, updateItems, restoreItems, addPantryItem, updateNotifications, updateSettings, updateBudget, addLocation, updateLocation,
    };
  }, [h, hid, household, me.user_id, setEntries, setItems, setCategories, setLocations, setHousehold]);
}
