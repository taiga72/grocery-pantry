import type { Category, Household, ListEntry, ListKind } from './types';

/** Trips per month used for planning: 4 weekly runs and 2 bigger runs (matches the Budget mockup). */
export const RUNS_PER_MONTH: Record<ListKind, number> = { weekly: 4, biweekly: 2 };

export function listEntries(entries: ListEntry[], list: ListKind) {
  return entries.filter((e) => e.list === list);
}

export function listProgress(entries: ListEntry[]) {
  const checked = entries.filter((e) => e.checked_at);
  const sum = (xs: ListEntry[]) => xs.reduce((s, e) => s + (e.est_price ?? 0), 0);
  return {
    total: entries.length,
    checked: checked.length,
    estimate: sum(entries),
    inCart: sum(checked),
    // Progress follows money in the cart vs the estimate (matches the mockups: ₱725 of ₱2,095 = 35%).
    percent: sum(entries) > 0 ? Math.min(100, Math.round((sum(checked) / sum(entries)) * 100)) : 0,
  };
}

export interface CategoryGroup {
  category: Category | null;
  entries: ListEntry[];
  subtotal: number;
}

/** Groups entries by category in category sort order; uncategorised last. */
export function groupByCategory(entries: ListEntry[], categories: Category[]): CategoryGroup[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, CategoryGroup>();
  for (const e of entries) {
    const key = e.category_id && byId.has(e.category_id) ? e.category_id : '';
    let g = groups.get(key);
    if (!g) {
      g = { category: key ? byId.get(key)! : null, entries: [], subtotal: 0 };
      groups.set(key, g);
    }
    g.entries.push(e);
    g.subtotal += e.est_price ?? 0;
  }
  return [...groups.values()].sort((a, b) => (a.category?.sort ?? 999) - (b.category?.sort ?? 999));
}

/** Planned monthly spend: lists × runs per month + the household supplies estimate. */
export function plannedMonthly(entries: ListEntry[], household: Household) {
  const lists = (Object.keys(RUNS_PER_MONTH) as ListKind[]).reduce(
    (s, l) => s + listProgress(listEntries(entries, l)).estimate * RUNS_PER_MONTH[l],
    0,
  );
  const householdEstimate = Number(household.settings?.household_monthly_estimate ?? 0);
  const planned = lists + householdEstimate;
  const budget = Number(household.monthly_budget);
  return { planned, budget, over: planned - budget };
}
