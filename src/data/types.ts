export type ListKind = 'weekly' | 'biweekly';
export type CategoryColor =
  | 'red' | 'green' | 'orange' | 'blue' | 'purple' | 'neutral'
  | 'pink' | 'teal' | 'yellow' | 'lime' | 'brown';

/** Every colour a category can have, in the order new categories take them. */
export const CATEGORY_COLORS: CategoryColor[] = ['red', 'green', 'orange', 'blue', 'purple', 'pink', 'teal', 'yellow', 'lime', 'brown', 'neutral'];
/** The colours the database accepted before the more-colours SQL. */
export const BASE_COLORS: CategoryColor[] = ['red', 'green', 'orange', 'blue', 'purple', 'neutral'];

export const LIST_LABELS: Record<ListKind, string> = {
  weekly: 'Shopping',
  biweekly: 'Shopping',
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

export interface Trip {
  id: string;
  household_id: string;
  list: ListKind | null;
  store: string | null;
  started_at: string;
  completed_at: string | null;
  total: number | null;
}

export interface Receipt {
  id: string;
  household_id: string;
  trip_id: string | null;
  store: string | null;
  branch: string | null;
  purchased_on: string | null;
  total: number | null;
  image_path: string | null;
  /** source 'scan' (read from a photo) or 'list' (snapshot of checked-off items at list prices). */
  raw: { source?: 'scan' | 'list'; list?: ListKind; notes?: string | null } | null;
  created_by: string | null;
  created_at: string;
}

export interface ReceiptLine {
  id: string;
  household_id: string;
  receipt_id: string;
  position: number;
  raw_text: string | null;
  name: string | null;
  qty: number | null;
  unit_price: number | null;
  weight_kg: number | null;
  line_total: number | null;
  tag: string | null;
  category_id: string | null;
  item_id: string | null;
  list_entry_id: string | null;
}

export interface Barcode {
  household_id: string;
  code: string;
  name: string;
  item_id: string | null;
}

export interface MealIngredient {
  name: string;
  item_id: string | null;
  /** How much, as the recipe says it ("500 g", "2 tbsp"). Only recipes read from a link or photo have it. */
  amount?: string | null;
  /** A swap you accepted: this pantry item stands in for the ingredient. */
  use?: { name: string; item_id: string | null; how: string | null } | null;
}

export interface Meal {
  id: string;
  household_id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  notes: string | null;
  servings: number | null;
  ingredients: MealIngredient[];
  /** 'saved' = a recipe kept in Your dishes, not on the calendar. */
  status: 'planned' | 'done' | 'skipped' | 'saved';
  created_at?: string;
}
