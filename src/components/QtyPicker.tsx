import { useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { stockStep } from '../data/pantry';
import { formatQty } from '../lib/format';
import { parseQty, type Qty } from '../lib/qty';

const UNIT_CHOICES = ['pcs', 'pack', 'kg', 'g', 'L', 'ml'] as const;
const COUNT = new Set(['', 'pc', 'pcs', 'piece', 'pieces']);

export function isCountUnit(unit: string | null | undefined): boolean {
  return unit == null || COUNT.has(unit.toLowerCase());
}

/**
 * Bigger amounts for the "More amounts" dropdown; − / + already covers small steps.
 * Counts get dozens and an egg tray (30); weights and volumes get common pack sizes.
 */
/** `name` lets eggs get dozen/tray amounts; other counted things get plain counts. */
export function moreAmounts(unit: string | null, name?: string): { qty: number; label: string }[] {
  const u = unit?.toLowerCase() ?? null;
  const plain = (ns: number[]) => ns.map((qty) => ({ qty, label: amountText(qty, unit) }));
  if (u === 'kg') return plain([0.5, 1, 2, 5]);
  if (u === 'g') return plain([100, 250, 500]);
  if (u === 'l') return plain([1, 1.5, 2]);
  if (u === 'ml') return plain([250, 500, 1000]);
  if (u === 'dozen') return plain([0.5, 1, 2.5]).map((a) => (a.qty === 2.5 ? { ...a, label: `${a.label} (1 tray)` } : a));
  if (isCountUnit(u)) {
    if (name != null && !/\begg|itlog/i.test(name)) return plain([5, 10, 20]);
    return [
      { qty: 6, label: '6 pcs (half dozen)' },
      { qty: 12, label: '12 pcs (1 dozen)' },
      { qty: 30, label: '30 pcs (1 tray)' },
    ];
  }
  return plain([6, 12, 24]);
}

/** "1 pc", "3 pcs", "½ kg", "250 g", "2 packs". */
export function amountText(qty: number, unit: string | null): string {
  const n = formatQty(qty);
  if (isCountUnit(unit)) return `${n} ${qty === 1 ? 'pc' : 'pcs'}`;
  const u = unit!;
  if (['kg', 'g', 'l', 'ml'].includes(u.toLowerCase())) return `${n} ${u}`;
  return `${n} ${qty <= 1 || u.endsWith('s') ? u : `${u}s`}`;
}

/** Converts an amount when switching units (kg ↔ g, L ↔ ml); otherwise keeps the number. */
export function convertAmount(qty: number | null, from: string | null, to: string | null): number | null {
  if (qty == null) return null;
  const f = from?.toLowerCase() ?? null;
  const t = to?.toLowerCase() ?? null;
  if (f === 'kg' && t === 'g') return Math.round(qty * 1000);
  if (f === 'g' && t === 'kg') return Math.round(qty) / 1000;
  if (f === 'l' && t === 'ml') return Math.round(qty * 1000);
  if (f === 'ml' && t === 'l') return Math.round(qty) / 1000;
  return qty;
}

function sameUnit(a: string | null, b: string | null) {
  if (isCountUnit(a) && isCountUnit(b)) return true;
  return (a ?? '').toLowerCase().replace(/s$/, '') === (b ?? '').toLowerCase().replace(/s$/, '');
}

/**
 * Amount picker: − / + for small steps, a unit dropdown, and a "More amounts" dropdown for
 * bigger numbers like a dozen, so nothing has to be typed.
 * Tapping the number still lets you type something unusual like "2 tubs".
 */
export function QtyPicker({
  label,
  value,
  onChange,
  lockUnit = false,
  emptyText = 'Not counted',
  clearLabel,
  zeroLabel,
  badge,
  name,
}: {
  label: string;
  value: Qty;
  onChange: (q: Qty) => void;
  /** Hide the unit dropdown (e.g. "alert when below" follows the stock's unit). */
  lockUnit?: boolean;
  emptyText?: string;
  /** Adds an option that clears the amount, e.g. "Off". */
  clearLabel?: string;
  /** Adds an option for 0, e.g. "Out". */
  zeroLabel?: string;
  badge?: ReactNode;
  /** The item's name, so only eggs offer dozens and trays. */
  name?: string;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const unit = value.unit;
  const step = stockStep(unit);
  const id = `qp-${label.replace(/\W+/g, '-').toLowerCase()}`;

  function set(qty: number | null, u: string | null = unit) {
    onChange({ qty: qty == null ? null : Math.max(0, Math.round(qty * 1000) / 1000), unit: u });
  }
  function bump(dir: 1 | -1) {
    set((value.qty ?? 0) + dir * step);
  }
  function pickUnit(u: string) {
    const next = u === 'pcs' && isCountUnit(unit) ? unit : u;
    set(convertAmount(value.qty, unit, next), next);
  }
  function pickAmount(v: string) {
    if (v === 'clear') return set(null);
    if (v === 'zero') return set(0);
    if (v) set(Number(v));
  }
  function startTyping() {
    setTyping(value.qty != null ? `${formatQty(value.qty)}${unit && !isCountUnit(unit) ? ` ${unit}` : ''}` : '');
  }
  function finishTyping() {
    if (typing == null) return;
    const q = parseQty(typing);
    setTyping(null);
    if (!typing.trim()) return set(null);
    if (q.qty == null) return;
    onChange({ qty: q.qty, unit: q.unit && !/^left$/i.test(q.unit) ? q.unit : unit });
  }

  const units: string[] = [...UNIT_CHOICES];
  if (unit && !units.some((u) => sameUnit(u, unit))) units.unshift(unit);
  const unitValue = units.find((u) => sameUnit(u, unit)) ?? 'pcs';
  const amounts = moreAmounts(unit, name);
  const amountValue =
    value.qty == null ? (clearLabel ? 'clear' : '')
    : value.qty === 0 && zeroLabel ? 'zero'
    : amounts.some((a) => a.qty === value.qty) ? String(value.qty) : '';

  return (
    <div className="qty-card" role="group" aria-labelledby={id}>
      <div className="qty-card__top">
        <div className="qty-card__value">
          <span id={id} className="muted" style={{ fontSize: 14 }}>{label} {badge}</span>
          {typing != null ? (
            <input autoFocus value={typing} onChange={(e) => setTyping(e.target.value)} onBlur={finishTyping}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); finishTyping(); } }}
              placeholder="e.g. 2 tubs or 300 g" aria-label={`${label}, type an amount`} />
          ) : (
            <button type="button" className="qty-card__number" onClick={startTyping}
              aria-label={`${label}: ${value.qty != null ? amountText(value.qty, unit) : emptyText}. Tap to type`}>
              {value.qty != null ? amountText(value.qty, unit) : <span className="muted">{emptyText}</span>}
            </button>
          )}
        </div>
        <span style={{ display: 'flex', gap: 12 }}>
          <button type="button" className="step-btn" aria-label={`Decrease by ${formatQty(step)}`} onClick={() => bump(-1)} disabled={!value.qty}><Icon name="minus" size={20} /></button>
          <button type="button" className="step-btn" aria-label={`Increase by ${formatQty(step)}`} onClick={() => bump(1)}><Icon name="plus" size={20} /></button>
        </span>
      </div>
      <div className="qty-card__selects">
        {!lockUnit && (
          <label className="qty-select qty-select--unit">
            <span>Unit</span>
            <select value={unitValue} onChange={(e) => pickUnit(e.target.value)} aria-label={`${label} unit`}>
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        )}
        <label className="qty-select">
          <span>More amounts</span>
          <select value={amountValue} onChange={(e) => pickAmount(e.target.value)} aria-label={`${label}, more amounts`}>
            {!amountValue && <option value="">{value.qty != null ? amountText(value.qty, unit) : 'Choose…'}</option>}
            {clearLabel && <option value="clear">{clearLabel}</option>}
            {zeroLabel && <option value="zero">{zeroLabel}</option>}
            {amounts.map((a) => <option key={a.qty} value={String(a.qty)}>{a.label}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
