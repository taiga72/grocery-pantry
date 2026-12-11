export type ListKind = 'weekly' | 'biweekly';
export type CategoryColor = 'red' | 'green' | 'orange' | 'blue' | 'purple' | 'neutral';

export const LIST_LABELS: Record<ListKind, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
};

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  monthly_budget: number;
  currency: string;
  timezone: string;
  settings: Record<string, unknown>;
}

export interface Member {
  household_id: string;
  user_id: string;
  display_name: string;
}

export interface Category {
  id: string;
  household_id: string;
  name: string;
  short_name: string | null;
  kind: 'food' | 'household';
  color: CategoryColor;
  sort: number;
  archived: boolean;
}

export interface Location {
  id: string;
  household_id: string;
  name: string;
  kind: 'food' | 'household';
  sort: number;
  archived: boolean;
}

export interface Item {
  id: string;
  household_id: string;
  name: string;
  category_id: string | null;
  location_id: string | null;
  section: string | null;
  default_qty: number | null;
  unit: string | null;
  qty_note: string | null;
  est_price: number | null;
  repeat_list: ListKind | null;
  track_stock: boolean;
  stock_qty: number | null;
  stock_unit: string | null;
  stock_note: string | null;
  min_qty: number | null;
  notify_low: boolean;
  auto_add_when_low: boolean;
  best_before: string | null;
  remind_days_before: number | null;
  last_price: number | null;
  last_bought_at: string | null;
  barcode: string | null;
  archived: boolean;
}

export interface ListEntry {
  id: string;
  household_id: string;
  list: ListKind;
  item_id: string | null;
  name: string;
  category_id: string | null;
  qty: number | null;
  unit: string | null;
  qty_note: string | null;
  est_price: number | null;
  checked_at: string | null;
  checked_by: string | null;
  sort: number;
}
