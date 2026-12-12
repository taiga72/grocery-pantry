import type { Category, Household, Item, ListEntry, ListKind } from './types';

export interface NotificationSettings {
  expiry: boolean;
  expiryDaysBefore: number;
  lowStock: boolean;
  dailySummary: boolean;
  dailySummaryTime: string; // "09:00"
  shoppingDay: boolean;
  shoppingWeekday: number; // 0 = Sunday … 6 = Saturday
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  expiry: true,
  expiryDaysBefore: 2,
  lowStock: true,
  dailySummary: true,
  dailySummaryTime: '09:00',
  shoppingDay: false,
  shoppingWeekday: 6,
};

export function notificationSettings(h: Household): NotificationSettings {
  return { ...DEFAULT_NOTIFICATIONS, ...((h.settings?.notifications as Partial<NotificationSettings>) ?? {}) };
}

/** Local-midnight day difference: 0 = today, 1 = tomorrow, -1 = yesterday. */
export function daysUntil(isoDate: string, today = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - t.getTime()) / 86_400_000);
}

export function todayIso(today = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
}

/** Items that live in the pantry: tracked, or with a stock count. */
export function inPantry(i: Item): boolean {
  return !i.archived && !!i.location_id && (i.track_stock || i.stock_qty != null);
}

/** The minimum below which an item counts as low (notify-only items default to "out"). */
export function effectiveMin(i: Item): number | null {
  if (i.min_qty != null) return i.min_qty;
  return i.notify_low || i.auto_add_when_low ? 1 : null;
}

/** Pantry amounts are levels now: 100, 75, 50, 25 or 0 (low), stored as stock_unit '%'. */
export const LEVELS = [100, 75, 50, 25, 0] as const;
export const FULL: Pick<Item, 'stock_qty' | 'stock_unit'> = { stock_qty: 100, stock_unit: '%' };

export function snapLevel(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n / 25) * 25));
}

/**
 * How full an item is. Older counted amounts read as 100 (has some), 25 (below its alert) or 0 (none)
 * until the level is changed. Null when it was never set.
 */
export function levelOf(i: Pick<Item, 'stock_qty' | 'stock_unit' | 'min_qty' | 'notify_low' | 'auto_add_when_low'>): number | null {
  if (i.stock_qty == null) return null;
  if (i.stock_unit === '%') return snapLevel(i.stock_qty);
  if (i.stock_qty <= 0) return 0;
  const min = i.min_qty != null ? i.min_qty : null;
  return min != null && i.stock_qty < min ? 25 : 100;
}

/** "75%", "0% · low". */
export function levelText(level: number): string {
  return level <= 0 ? '0% · low' : `${level}%`;
}

export function isLow(i: Item): boolean {
  if (!inPantry(i) || i.stock_qty == null) return false;
  if (i.stock_qty <= 0) return true;
  if (i.stock_unit === '%') return false;
  const min = effectiveMin(i);
  return min != null && i.stock_qty < min;
}

export interface Expiring {
  item: Item;
  days: number;
}

export function expiringSoon(items: Item[], defaultDaysBefore: number, today = new Date()): Expiring[] {
  return items
    .filter((i) => inPantry(i) && i.best_before && (i.stock_qty == null || i.stock_qty > 0))
    .map((item) => ({ item, days: daysUntil(item.best_before!, today) }))
    .filter(({ item, days }) => days <= (item.remind_days_before ?? defaultDaysBefore))
    .sort((a, b) => a.days - b.days);
}

export function runningLow(items: Item[]): Item[] {
  return items.filter(isLow).sort((a, b) => a.name.localeCompare(b.name));
}

/** An unchecked list entry for this item, if it's already waiting to be bought. */
export function pendingEntry(entries: ListEntry[], itemId: string): ListEntry | undefined {
  return entries.find((e) => e.item_id === itemId && !e.checked_at);
}

export function listFor(i: Item): ListKind {
  return i.repeat_list ?? 'weekly';
}

/** Stepper increment that suits the unit. */
export function stockStep(unit: string | null): number {
  const u = unit?.toLowerCase();
  if (u === 'g' || u === 'ml') return 100;
  if (u === 'kg' || u === 'l') return 0.5;
  return 1;
}

/** How much one cooked dinner for two takes from stock: a piece or pack, ¼ kg, 250 g, ¼ L, 3 eggs from a dozen. */
export function cookUse(unit: string | null): number {
  const u = unit?.toLowerCase();
  if (u === 'kg' || u === 'l') return 0.25;
  if (u === 'g' || u === 'ml') return 250;
  if (u === 'dozen') return 0.25;
  return 1;
}

/**
 * Stock changes for cooking (dir -1) or un-cooking (dir +1) a meal: one portion of each linked
 * pantry item that has a counted amount. Never goes below zero.
 */
export function cookChanges(itemIds: (string | null)[], items: Item[], dir: 1 | -1): { item: Item; qty: number; used: number }[] {
  const ids = [...new Set(itemIds.filter((x): x is string => !!x))];
  const out: { item: Item; qty: number; used: number }[] = [];
  for (const id of ids) {
    const item = items.find((i) => i.id === id);
    // Levels (%) aren't guessed from cooking; Kim sets them by eye.
    if (!item || item.archived || item.stock_qty == null || item.stock_note || item.stock_unit === '%') continue;
    const use = cookUse(item.stock_unit);
    const qty = Math.max(0, Math.round((item.stock_qty + dir * use) * 1000) / 1000);
    if (qty === item.stock_qty) continue;
    out.push({ item, qty, used: Math.abs(qty - item.stock_qty) });
  }
  return out;
}

export function kindLabel(i: Item, categories: Category[]): 'Food' | 'Household' {
  return categories.find((c) => c.id === i.category_id)?.kind === 'household' ? 'Household' : 'Food';
}

/** "Today", "Tomorrow", "Expired", or "Sat 12". */
export function dueLabel(isoDate: string, days: number): string {
  if (days < 0) return 'Expired';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${d}`;
}

/** Items with no category (or one that was removed), so Budget can't place them. */
export function needsCategory(items: Item[], categories: Category[]): Item[] {
  const live = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  return items
    .filter((i) => !i.archived && !(i.category_id && live.has(i.category_id)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
