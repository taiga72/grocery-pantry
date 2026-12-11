import { useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { AISLES, aisleForOldName, aisleForRow, classify, planAisles, type Aisle } from './aisles';
import { isColorCheckError } from './actions';
import { useReadyHousehold } from './HouseholdContext';
import type { Category } from './types';

function db() {
  if (!supabase) throw new Error('Not connected');
  return supabase;
}

function check<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

/** Groups ids by the category they move to, so each group is one update. */
function byTarget(moves: { id: string; to: string }[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const { id, to } of moves) m.set(to, [...(m.get(to) ?? []), id]);
  return m;
}

/** Switches the household's food categories to the store aisles: renames, creates, moves and merges. */
export function useSwitchToAisles() {
  const { household, categories, items, entries, reload } = useReadyHousehold();
  const hid = household.id;

  return useCallback(async (): Promise<{ moved: number }> => {
    const plan = planAisles(categories, items);
    let base = false; // true once the database refuses the newer colours
    const color = (a: Aisle) => (base ? a.baseColor : a.color);
    const withColor = async <T,>(run: () => Promise<T>): Promise<T> => {
      try {
        return await run();
      } catch (e) {
        if (base || !isColorCheckError(e)) throw e;
        base = true;
        return run();
      }
    };
    const sortOf = (a: Aisle) => AISLES.indexOf(a) + 1;

    // 1. Categories: keep exact ones, rename old ones, add the missing aisles.
    const aisleCat = new Map<string, string>(); // aisle name -> category id
    for (const a of AISLES) {
      const exact = categories.find((c) => c.kind === 'food' && c.name === a.name);
      if (!exact) continue;
      aisleCat.set(a.name, exact.id);
      await withColor(async () => check(await db().from('categories').update({ archived: false, sort: sortOf(a), short_name: a.short }).eq('id', exact.id)));
    }
    for (const { category, aisle } of plan.renames) {
      await withColor(async () =>
        check(await db().from('categories').update({ name: aisle.name, short_name: aisle.short, color: color(aisle), sort: sortOf(aisle), archived: false }).eq('id', category.id)),
      );
      aisleCat.set(aisle.name, category.id);
    }
    for (const a of plan.creates) {
      const c = await withColor(async () =>
        check(await db().from('categories').insert({ household_id: hid, name: a.name, short_name: a.short, kind: 'food', color: color(a), sort: sortOf(a) }).select().single()) as Category,
      );
      aisleCat.set(a.name, c.id);
    }
    // Household and the person's own categories go after the aisles.
    const rest = categories.filter((c) => c.kind === 'household' || (!aisleForOldName(c.name) && !AISLES.some((a) => a.name === c.name)));
    await Promise.all(rest.map(async (c, i) => check(await db().from('categories').update({ sort: AISLES.length + 1 + i }).eq('id', c.id))));

    const idOf = (a: Aisle) => aisleCat.get(a.name)!;
    const oldCatAisle = new Map<string, Aisle>();
    for (const c of categories) {
      if (c.kind !== 'food') continue;
      const a = AISLES.find((x) => x.name === c.name) ?? aisleForOldName(c.name);
      if (a) oldCatAisle.set(c.id, a);
    }
    const movable = (categoryId: string | null) => categoryId == null || oldCatAisle.has(categoryId);

    // 2. Items.
    const itemAisle = new Map<string, Aisle>();
    for (const i of items) {
      if (!movable(i.category_id)) continue;
      const a = classify(i.name)?.aisle ?? (i.category_id ? oldCatAisle.get(i.category_id) : undefined);
      if (a) itemAisle.set(i.id, a);
    }
    const itemMoves = [...itemAisle].map(([id, a]) => ({ id, to: idOf(a) })).filter(({ id, to }) => items.find((i) => i.id === id)?.category_id !== to);
    for (const [to, ids] of byTarget(itemMoves)) check(await db().from('items').update({ category_id: to }).in('id', ids));

    // 3. List entries follow their item, else their name, else their old category.
    const entryMoves = entries
      .filter((e) => movable(e.category_id))
      .map((e) => ({ e, a: aisleForRow(e, itemAisle, oldCatAisle) }))
      .filter((x): x is { e: typeof x.e; a: Aisle } => !!x.a && x.e.category_id !== idOf(x.a))
      .map(({ e, a }) => ({ id: e.id, to: idOf(a) }));
    for (const [to, ids] of byTarget(entryMoves)) check(await db().from('list_entries').update({ category_id: to }).in('id', ids));

    // 4. Receipt lines that had a food category (lines filed only by tag stay as they are).
    const oldIds = [...oldCatAisle.keys()];
    if (oldIds.length) {
      const lines = check(await db().from('receipt_lines').select('id, name, item_id, category_id').eq('household_id', hid).in('category_id', oldIds)) as
        { id: string; name: string | null; item_id: string | null; category_id: string | null }[];
      const lineMoves = lines
        .map((l) => ({ l, a: aisleForRow({ ...l, name: l.name ?? '' }, itemAisle, oldCatAisle) }))
        .filter((x): x is { l: typeof x.l; a: Aisle } => !!x.a && x.l.category_id !== idOf(x.a))
        .map(({ l, a }) => ({ id: l.id, to: idOf(a) }));
      for (const [to, ids] of byTarget(lineMoves)) check(await db().from('receipt_lines').update({ category_id: to }).in('id', ids));
    }

    // 5. Old categories that were folded into another aisle.
    const mergeIds = plan.merges.map((m) => m.category.id);
    if (mergeIds.length) check(await db().from('categories').delete().in('id', mergeIds));

    await reload();
    return { moved: itemMoves.length };
  }, [categories, items, entries, hid, reload]);
}
