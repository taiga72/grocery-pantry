import type { Category, CategoryColor, Item, Location } from './types';

/** Where something is usually kept at home. Matches the default location names. */
export type Storage = 'fridge' | 'freezer' | 'cupboard' | 'counter';

export interface Aisle {
  name: string;
  short: string;
  color: CategoryColor;
  /** Used while the database only knows the first five colours. */
  baseColor: CategoryColor;
  storage: Storage;
  /** Lower-case words or phrases; a name matches when it contains one as a whole word. */
  words: string[];
}

/** The store-aisle categories, in display order. */
export const AISLES: Aisle[] = [
  { name: 'Dairy & Eggs', short: 'Dairy', color: 'yellow', baseColor: 'orange', storage: 'fridge',
    words: ['milk', 'fresh milk', 'cheese', 'kesong puti', 'quickmelt', 'yogurt', 'yoghurt', 'butter', 'egg', 'eggs', 'itlog', 'cream', 'all-purpose cream', 'cream cheese', 'evap', 'evaporated', 'condensed', 'parmesan', 'mozzarella', 'cheddar'] },
  { name: 'Produce', short: 'Produce', color: 'green', baseColor: 'green', storage: 'fridge',
    words: ['vegetable', 'vegetables', 'veggies', 'fruit', 'fruits', 'banana', 'bananas', 'lakatan', 'saba', 'latundan', 'mango', 'mangga', 'papaya', 'pineapple', 'apple', 'apples', 'orange', 'oranges', 'grapes', 'watermelon', 'melon', 'avocado', 'calamansi', 'kalamansi', 'lemon', 'lime', 'tomato', 'tomatoes', 'kamatis', 'onion', 'onions', 'sibuyas', 'garlic', 'bawang', 'ginger', 'luya', 'potato', 'potatoes', 'patatas', 'kamote', 'sweet potato', 'carrot', 'carrots', 'cabbage', 'repolyo', 'pechay', 'bok choy', 'kangkong', 'sitaw', 'baguio beans', 'green beans', 'ampalaya', 'bitter gourd', 'sayote', 'chayote', 'talong', 'eggplant', 'okra', 'kalabasa', 'squash', 'malunggay', 'gabi', 'labanos', 'radish', 'upo', 'patola', 'broccoli', 'cauliflower', 'bell pepper', 'sili', 'siling', 'chili', 'cucumber', 'pipino', 'lettuce', 'spinach', 'kale', 'herbs', 'basil', 'cilantro', 'wansoy', 'spring onion', 'leeks', 'celery', 'tanglad', 'lemongrass', 'mushroom', 'mushrooms', 'corn', 'mais', 'bean sprouts', 'togue', 'seasonal fruit'] },
  { name: 'Meat & Seafood', short: 'Meat', color: 'red', baseColor: 'red', storage: 'freezer',
    words: ['chicken', 'manok', 'pork', 'baboy', 'liempo', 'kasim', 'pigue', 'beef', 'baka', 'giniling', 'ground pork', 'ground beef', 'ground meat', 'fish', 'isda', 'tilapia', 'bangus', 'galunggong', 'tuna steak', 'salmon', 'lapu-lapu', 'maya-maya', 'tamban', 'shrimp', 'hipon', 'prawn', 'prawns', 'squid', 'pusit', 'tahong', 'mussels', 'clams', 'halaan', 'crab', 'alimango', 'longganisa', 'tocino', 'tapa', 'hotdog', 'hot dog', 'ham', 'bacon', 'sausage', 'deli', 'chorizo', 'meat', 'thighs', 'wings', 'drumstick', 'fillet', 'lamb', 'tofu', 'tokwa'] },
  { name: 'Pantry Staples', short: 'Staples', color: 'brown', baseColor: 'orange', storage: 'cupboard',
    words: ['rice', 'bigas', 'jasmine', 'dinorado', 'pasta', 'spaghetti', 'macaroni', 'penne', 'noodles', 'pancit', 'bihon', 'canton', 'sotanghon', 'miki', 'misua', 'flour', 'harina', 'sugar', 'asukal', 'brown sugar', 'oats', 'oatmeal', 'cereal', 'monggo', 'mung beans', 'dried beans', 'lentils', 'cornstarch', 'gawgaw', 'breadcrumbs', 'panko', 'cornflakes', 'tapioca', 'sago', 'gulaman', 'honey', 'pancake mix'] },
  { name: 'Canned & Jarred', short: 'Canned', color: 'blue', baseColor: 'blue', storage: 'cupboard',
    words: ['canned', 'can', 'tinned', 'sardines', 'sardinas', 'corned beef', 'luncheon meat', 'spam', 'meat loaf', 'vienna sausage', 'canned tuna', 'tuna', 'century tuna', 'tomato sauce', 'tomato paste', 'coconut milk', 'gata', 'coconut cream', 'peanut butter', 'jam', 'jelly', 'pickles', 'atchara', 'liver spread', 'reno', 'pork and beans', 'baked beans', 'fruit cocktail', 'olives', 'kimchi', 'nata de coco', 'kaong', 'mushrooms in can'] },
  { name: 'Oils, Vinegars & Fats', short: 'Oils', color: 'lime', baseColor: 'green', storage: 'cupboard',
    words: ['oil', 'cooking oil', 'olive oil', 'canola', 'coconut oil', 'sesame oil', 'vinegar', 'suka', 'cane vinegar', 'shortening', 'lard', 'ghee', 'margarine', 'cooking spray'] },
  { name: 'Condiments & Sauces', short: 'Condiments', color: 'pink', baseColor: 'red', storage: 'cupboard',
    words: ['soy sauce', 'toyo', 'fish sauce', 'patis', 'oyster sauce', 'ketchup', 'banana ketchup', 'catsup', 'mayo', 'mayonnaise', 'mustard', 'hot sauce', 'sriracha', 'bagoong', 'shrimp paste', 'dressing', 'salad dressing', 'barbecue sauce', 'bbq sauce', 'gravy', 'sauce', 'sweet chili', 'hoisin', 'lechon sauce', 'sarsa', 'pesto', 'salsa'] },
  { name: 'Spices & Seasonings', short: 'Spices', color: 'teal', baseColor: 'blue', storage: 'cupboard',
    words: ['salt', 'asin', 'pepper', 'paminta', 'peppercorn', 'garlic powder', 'onion powder', 'paprika', 'cumin', 'curry', 'curry powder', 'turmeric', 'cinnamon', 'oregano', 'thyme', 'rosemary', 'bay leaf', 'bay leaves', 'laurel', 'msg', 'vetsin', 'seasoning', 'magic sarap', 'bouillon', 'broth cube', 'cubes', 'cube', 'knorr', 'sinigang mix', 'mix', 'atsuete', 'annatto', 'achuete', 'chili flakes', 'baking powder', 'baking soda', 'yeast', 'vanilla', 'spice', 'spices', 'star anise'] },
  { name: 'Bakery & Bread', short: 'Bakery', color: 'orange', baseColor: 'orange', storage: 'counter',
    words: ['bread', 'tinapay', 'pandesal', 'pan de sal', 'loaf', 'tasty', 'wheat bread', 'buns', 'bun', 'tortilla', 'tortillas', 'wraps', 'bagel', 'bagels', 'croissant', 'ensaymada', 'pastry', 'pastries', 'muffin', 'cake', 'monay', 'pan de coco', 'spanish bread', 'pita'] },
  { name: 'Frozen Foods', short: 'Frozen', color: 'blue', baseColor: 'blue', storage: 'freezer',
    words: ['frozen', 'ice cream', 'sorbetes', 'ice', 'nuggets', 'fries', 'french fries', 'dumplings', 'siomai', 'siopao', 'lumpia', 'frozen meals'] },
  { name: 'Snacks & Sweets', short: 'Snacks', color: 'purple', baseColor: 'purple', storage: 'cupboard',
    words: ['chips', 'crisps', 'crackers', 'skyflakes', 'biscuits', 'biscuit', 'cookies', 'cookie', 'chocolate', 'choco', 'candy', 'candies', 'nuts', 'peanuts', 'mani', 'cashew', 'almonds', 'dried mango', 'dried fruit', 'raisins', 'chicharon', 'chicharron', 'popcorn', 'pretzels', 'wafer', 'wafers', 'snack', 'snacks', 'cheezy', 'piattos', 'nova', 'oishi', 'polvoron', 'yema', 'pastillas', 'gummies', 'yan yan'] },
  { name: 'Beverages', short: 'Drinks', color: 'teal', baseColor: 'blue', storage: 'cupboard',
    words: ['water', 'mineral water', 'juice', 'soda', 'softdrinks', 'soft drinks', 'coke', 'cola', 'sprite', 'royal', 'coffee', 'kape', '3-in-1', '3 in 1', 'tea', 'milk tea', 'milo', 'ovaltine', 'chocolate drink', 'beer', 'wine', 'gin', 'rum', 'alcohol', 'soy milk', 'almond milk', 'oat milk', 'yakult', 'gatorade', 'energy drink', 'drink', 'drinks', 'iced tea', 'powdered juice', 'tang'] },
];

/** Phrases checked before the aisles above, because a later word would win otherwise ("peanut butter" is not dairy). */
const FIRST: [string, string][] = [
  ['peanut butter', 'Canned & Jarred'], ['coconut milk', 'Canned & Jarred'], ['coconut cream', 'Canned & Jarred'],
  ['canned tuna', 'Canned & Jarred'], ['corned beef', 'Canned & Jarred'], ['luncheon meat', 'Canned & Jarred'], ['vienna sausage', 'Canned & Jarred'],
  ['tomato sauce', 'Canned & Jarred'], ['tomato paste', 'Canned & Jarred'], ['pork and beans', 'Canned & Jarred'], ['liver spread', 'Canned & Jarred'],
  ['fish sauce', 'Condiments & Sauces'], ['oyster sauce', 'Condiments & Sauces'], ['banana ketchup', 'Condiments & Sauces'], ['shrimp paste', 'Condiments & Sauces'],
  ['garlic powder', 'Spices & Seasonings'], ['onion powder', 'Spices & Seasonings'], ['chicken cube', 'Spices & Seasonings'], ['beef cube', 'Spices & Seasonings'],
  ['broth cube', 'Spices & Seasonings'], ['sinigang mix', 'Spices & Seasonings'], ['chili flakes', 'Spices & Seasonings'], ['curry powder', 'Spices & Seasonings'],
  ['ice cream', 'Frozen Foods'], ['milk tea', 'Beverages'], ['soy milk', 'Beverages'], ['almond milk', 'Beverages'], ['oat milk', 'Beverages'],
  ['chocolate drink', 'Beverages'], ['iced tea', 'Beverages'], ['coconut oil', 'Oils, Vinegars & Fats'], ['rice vinegar', 'Oils, Vinegars & Fats'],
  ['dried mango', 'Snacks & Sweets'], ['dried fruit', 'Snacks & Sweets'], ['fruit cocktail', 'Canned & Jarred'], ['pancake mix', 'Pantry Staples'],
  ['baking powder', 'Spices & Seasonings'], ['baking soda', 'Spices & Seasonings'], ['cream cheese', 'Dairy & Eggs'], ['all-purpose cream', 'Dairy & Eggs'],
  ['bell pepper', 'Produce'], ['spring onion', 'Produce'], ['sweet potato', 'Produce'], ['seasonal fruit', 'Produce'], ['ground pork', 'Meat & Seafood'],
];

/** Produce that lives on the counter rather than in the fridge. */
const COUNTER_PRODUCE = ['banana', 'bananas', 'lakatan', 'saba', 'latundan', 'mango', 'mangga', 'papaya', 'pineapple', 'watermelon', 'melon', 'avocado',
  'tomato', 'tomatoes', 'kamatis', 'onion', 'onions', 'sibuyas', 'garlic', 'bawang', 'potato', 'potatoes', 'patatas', 'kamote', 'sweet potato', 'kalabasa', 'squash', 'gabi', 'seasonal fruit'];

/** Old category names and the aisle they become. */
const OLD_NAMES: Record<string, string> = {
  protein: 'Meat & Seafood', meat: 'Meat & Seafood', 'meat & fish': 'Meat & Seafood', seafood: 'Meat & Seafood',
  vegetables: 'Produce', veg: 'Produce', veggies: 'Produce', fruit: 'Produce', fruits: 'Produce', produce: 'Produce',
  staples: 'Pantry Staples', 'dry goods': 'Pantry Staples', grains: 'Pantry Staples',
  dairy: 'Dairy & Eggs', milk: 'Dairy & Eggs', eggs: 'Dairy & Eggs',
  canned: 'Canned & Jarred', 'canned goods': 'Canned & Jarred',
  oils: 'Oils, Vinegars & Fats', oil: 'Oils, Vinegars & Fats',
  condiments: 'Condiments & Sauces', sauces: 'Condiments & Sauces',
  spices: 'Spices & Seasonings', seasonings: 'Spices & Seasonings', seasoning: 'Spices & Seasonings',
  bread: 'Bakery & Bread', bakery: 'Bakery & Bread',
  frozen: 'Frozen Foods', snacks: 'Snacks & Sweets', snack: 'Snacks & Sweets', sweets: 'Snacks & Sweets',
  drinks: 'Beverages', beverages: 'Beverages',
};

function norm(s: string) {
  return ` ${s.toLowerCase().replace(/[^a-z0-9ñ&'\- ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}
const has = (n: string, w: string) => n.includes(` ${w} `);

export function aisleByName(name: string): Aisle | undefined {
  return AISLES.find((a) => a.name === name);
}

/** The aisle and usual storage spot for a product name, or null when nothing matches. */
export function classify(name: string): { aisle: Aisle; storage: Storage } | null {
  const n = norm(name);
  if (n.trim().length < 2) return null;
  let aisle: Aisle | undefined;
  const first = FIRST.find(([w]) => has(n, w));
  if (first) aisle = aisleByName(first[1]);
  // The aisle whose matching word appears earliest in the name wins, so "Chicken breast" beats "breast"…
  // and among equal positions, the earlier aisle in the list.
  if (!aisle) {
    let best: { a: Aisle; at: number; len: number } | null = null;
    for (const a of AISLES) {
      for (const w of a.words) {
        const at = n.indexOf(` ${w} `);
        if (at < 0) continue;
        if (!best || at < best.at || (at === best.at && w.length > best.len)) best = { a, at, len: w.length };
      }
    }
    aisle = best?.a;
  }
  if (!aisle) return null;
  let storage = aisle.storage;
  if (aisle.name === 'Produce' && COUNTER_PRODUCE.some((w) => has(n, w))) storage = 'counter';
  if (aisle.name === 'Dairy & Eggs' && ['evap', 'evaporated', 'condensed'].some((w) => has(n, w))) storage = 'cupboard';
  if (aisle.name === 'Meat & Seafood' && ['ham', 'bacon', 'deli', 'hotdog', 'hot dog', 'sausage', 'tofu', 'tokwa'].some((w) => has(n, w))) storage = 'fridge';
  return { aisle, storage };
}

/** The aisle an old category name turns into, if any. */
export function aisleForOldName(name: string): Aisle | undefined {
  const a = AISLES.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  return a ?? aisleByName(OLD_NAMES[name.trim().toLowerCase()] ?? '');
}

/** A household location for a storage spot ("cupboard" also finds "Pantry"). */
export function locationFor(storage: Storage, locations: Location[]): Location | undefined {
  const live = locations.filter((l) => !l.archived && l.kind === 'food');
  const names: Record<Storage, string[]> = {
    fridge: ['fridge', 'refrigerator', 'ref'], freezer: ['freezer'], cupboard: ['cupboard', 'pantry', 'cabinet', 'shelf'], counter: ['counter', 'countertop'],
  };
  return names[storage].map((n) => live.find((l) => l.name.toLowerCase() === n)).find(Boolean);
}

/** Smart defaults for a new item: the category (if the household has that aisle) and the storage spot. */
export function smartDefaults(name: string, categories: Category[], locations: Location[]): { category: Category | null; location: Location | null } {
  const c = classify(name);
  if (!c) return { category: null, location: null };
  const category = categories.find((x) => !x.archived && x.kind === 'food' && nameKey(x.name) === nameKey(c.aisle.name)) ?? null;
  return { category, location: locationFor(c.storage, locations) ?? null };
}

// ---------------------------------------------------------------------------
// Switching a household's food categories to the aisles

export interface AislePlan {
  /** Categories that already are an aisle (maybe spelled differently: "Meat and Seafood"). */
  keeps: { category: Category; aisle: Aisle }[];
  /** Existing category kept under a new name (keeps its id and history). */
  renames: { category: Category; aisle: Aisle }[];
  /** Aisles with no category yet. */
  creates: Aisle[];
  /** Old or duplicate categories merged into an aisle and then deleted. */
  merges: { category: Category; aisle: Aisle }[];
  /** Item moves. */
  itemMoves: { item: Item; aisle: Aisle }[];
  /** Counts per aisle after the switch (items in the catalog/pantry). */
  counts: Record<string, number>;
  /** Food items that still have no category afterwards. */
  unsure: Item[];
}

/** Comparable form of a category name: case, "and"/"&" and punctuation don't matter. */
export function nameKey(name: string): string {
  return name.toLowerCase().replace(/\band\b/g, '&').replace(/[^a-z0-9&]+/g, '');
}

/** The aisle a category is, or turns into (by its name, spelled loosely, or an old name like Protein). */
export function aisleOfCategory(c: Pick<Category, 'name'>): Aisle | undefined {
  return AISLES.find((a) => nameKey(a.name) === nameKey(c.name)) ?? aisleForOldName(c.name);
}

/** True when there is nothing left to switch or merge. */
export function hasAisles(categories: Category[]): boolean {
  const p = planAisles(categories, []);
  return !p.renames.length && !p.merges.length && !p.creates.length && p.keeps.every((k) => k.category.name === k.aisle.name && !k.category.archived);
}

/** What switching to the aisles would do, without changing anything. */
export function planAisles(categories: Category[], items: Item[]): AislePlan {
  const food = categories.filter((c) => c.kind === 'food').sort((a, b) => Number(a.archived) - Number(b.archived) || a.sort - b.sort);
  const keeps: AislePlan['keeps'] = [];
  const renames: AislePlan['renames'] = [];
  const merges: AislePlan['merges'] = [];
  const owner = new Map<string, Category>(); // aisle name -> the category that will be it
  // 1. Categories that already are an aisle keep it (the first one; later duplicates merge in).
  for (const c of food) {
    const a = AISLES.find((x) => nameKey(x.name) === nameKey(c.name));
    if (!a) continue;
    if (owner.has(a.name)) merges.push({ category: c, aisle: a });
    else {
      owner.set(a.name, c);
      keeps.push({ category: c, aisle: a });
    }
  }
  // 2. Old groups (Protein, Vegetables…) become the aisle, or merge into it when it already exists.
  for (const c of food) {
    if (AISLES.some((x) => nameKey(x.name) === nameKey(c.name))) continue;
    const a = aisleForOldName(c.name);
    if (!a) continue; // a category of the person's own that is not an aisle: left alone
    if (owner.has(a.name)) merges.push({ category: c, aisle: a });
    else {
      owner.set(a.name, c);
      renames.push({ category: c, aisle: a });
    }
  }
  const creates = AISLES.filter((a) => !owner.has(a.name));

  const catAisle = new Map<string, Aisle>();
  for (const c of food) {
    const a = aisleOfCategory(c);
    if (a) catAisle.set(c.id, a);
  }
  const householdIds = new Set(categories.filter((c) => c.kind === 'household').map((c) => c.id));
  const custom = new Set(food.filter((c) => !catAisle.has(c.id)).map((c) => c.id));
  const itemMoves: AislePlan['itemMoves'] = [];
  const counts: Record<string, number> = Object.fromEntries(AISLES.map((a) => [a.name, 0]));
  const unsure: Item[] = [];
  for (const i of items) {
    if (i.archived) continue;
    if (i.category_id && (householdIds.has(i.category_id) || custom.has(i.category_id))) continue;
    const target = classify(i.name)?.aisle ?? (i.category_id ? catAisle.get(i.category_id) : undefined);
    if (!target) {
      unsure.push(i);
      continue;
    }
    counts[target.name] += 1;
    const ownerId = owner.get(target.name)?.id;
    if (!ownerId || i.category_id !== ownerId) itemMoves.push({ item: i, aisle: target });
  }
  return { keeps, renames, creates, merges, itemMoves, counts, unsure };
}

/** The aisle for a list entry or receipt line after the switch (by its item, its name, then its old category). */
export function aisleForRow(
  row: { name: string; item_id?: string | null; category_id: string | null },
  itemAisle: Map<string, Aisle>,
  oldCatAisle: Map<string, Aisle>,
): Aisle | undefined {
  if (row.item_id && itemAisle.has(row.item_id)) return itemAisle.get(row.item_id);
  return classify(row.name)?.aisle ?? (row.category_id ? oldCatAisle.get(row.category_id) : undefined);
}

