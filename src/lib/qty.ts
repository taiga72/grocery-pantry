import { formatQty } from './format';

export interface Qty {
  qty: number | null;
  unit: string | null;
}

const GLYPHS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };

const UNIT_ALIASES: Record<string, string> = {
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  g: 'g', gr: 'g', gram: 'g', grams: 'g',
  l: 'L', liter: 'L', liters: 'L', litre: 'L', litres: 'L',
  ml: 'ml',
  pc: 'pcs', pcs: 'pcs', piece: 'pcs', pieces: 'pcs',
  dozen: 'dozen', doz: 'dozen',
};

/** "1 kg" → {1,'kg'}, "2½ dozen" → {2.5,'dozen'}, "500g" → {500,'g'}, "3" → {3,null}, "" → nulls */
export function parseQty(text: string): Qty {
  const t = text.trim();
  if (!t) return { qty: null, unit: null };
  const m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([¼½¾])?\s*(?:(\d+)\s*\/\s*(\d+))?\s*(.*)$/u);
  if (!m || (!m[1] && !m[2] && !m[3])) return { qty: null, unit: t };
  let n = m[1] ? parseFloat(m[1].replace(',', '.')) : 0;
  if (m[2]) n += GLYPHS[m[2]];
  if (m[3] && m[4] && Number(m[4]) !== 0) n += Number(m[3]) / Number(m[4]);
  const rawUnit = m[5].trim();
  const unit = rawUnit ? UNIT_ALIASES[rawUnit.toLowerCase()] ?? rawUnit : null;
  return { qty: Math.round(n * 1000) / 1000, unit };
}

/** Convert b into a's unit when possible (g ↔ kg, ml ↔ L, same unit, both unitless). */
function convert(b: Qty, toUnit: string | null): number | null {
  if (b.qty == null) return null;
  const from = b.unit?.toLowerCase() ?? null;
  const to = toUnit?.toLowerCase() ?? null;
  if (from === to) return b.qty;
  const count = (u: string | null) => u == null || u === 'pcs' || u === 'pc';
  if (count(from) && count(to)) return b.qty;
  if (from === 'dozen' && count(to)) return b.qty * 12;
  if (count(from) && to === 'dozen') return b.qty / 12;
  if (from === 'g' && to === 'kg') return b.qty / 1000;
  if (from === 'kg' && to === 'g') return b.qty * 1000;
  if (from === 'ml' && to === 'l') return b.qty / 1000;
  if (from === 'l' && to === 'ml') return b.qty * 1000;
  // singular/plural of the same word ("bundle" vs "bundles")
  if (from && to && from.replace(/s$/, '') === to.replace(/s$/, '')) return b.qty;
  return null;
}

/** Adds `extra` into `base`. Returns null when the units can't be combined. */
export function addQty(base: Qty, extra: Qty): Qty | null {
  if (base.qty == null || extra.qty == null) return null;
  const add = convert(extra, base.unit);
  if (add == null) return null;
  return { qty: Math.round((base.qty + add) * 1000) / 1000, unit: base.unit };
}

export function qtyText(q: Qty): string {
  if (q.qty == null) return q.unit ?? '';
  return q.unit ? `${formatQty(q.qty)} ${q.unit}` : formatQty(q.qty);
}
