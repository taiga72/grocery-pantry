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

/** Amounts offered as one-tap chips for a unit. */
export function quickAmounts(unit: string | null): number[] {
  const u = unit?.toLowerCase() ?? null;
  if (u === 'kg') return [0.25, 0.5, 1, 2, 5];
  if (u === 'g') return [100, 250, 500, 750];
  if (u === 'l') return [0.5, 1, 1.5, 2];
  if (u === 'ml') return [250, 500, 750, 1000];
  if (u === 'dozen') return [0.5, 1, 2];
  if (isCountUnit(u)) return [1, 2, 3, 4, 6, 12];
  return [1, 2, 3, 4];
}

/** "1 pc", "3 pcs", "½ kg", "250 g", "2 packs". */
export function amountText(qty: number, unit: string | null): string {
  const n = formatQty(qty);
  if (isCountUnit(unit)) return `${n} ${qty === 1 ? 'pc' : 'pcs'}`;
  const u = unit!;
  if (['kg', 'g', 'l', 'ml'].includes(u.toLowerCase())) return `${n} ${u}`;
  return `${n} ${qty === 1 || u.endsWith('s') ? u : `${u}s`}`;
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
 * Amount picker: − / + steps, unit chips and one-tap amounts, so nothing has to be typed.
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
}: {
  label: string;
  value: Qty;
  onChange: (q: Qty) => void;
  /** Hide the unit chips (e.g. "alert when below" follows the stock's unit). */
  lockUnit?: boolean;
  emptyText?: string;
  /** Adds a chip that clears the amount, e.g. "Off". */
  clearLabel?: string;
  /** Adds a chip for 0, e.g. "Out". */
  zeroLabel?: string;
  badge?: ReactNode;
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
  const amounts = quickAmounts(unit);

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
            <button type="button" className="qty-card__number" onClick={() => setTyping(value.qty != null ? `${formatQty(value.qty)}${unit && !isCountUnit(unit) ? ` ${unit}` : ''}` : '')}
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
      {!lockUnit && (
        <div className="chips qty-card__units" role="group" aria-label="Unit">
          {units.map((u) => {
            const on = sameUnit(u, unit);
            return (
              <button key={u} type="button" className="fchip small" aria-pressed={on} onClick={() => pickUnit(u)}>{u}</button>
            );
          })}
        </div>
      )}
      <div className="chips" role="group" aria-label="Quick amounts">
        {clearLabel && <button type="button" className="fchip small" aria-pressed={value.qty == null} onClick={() => set(null)}>{clearLabel}</button>}
        {zeroLabel && <button type="button" className="fchip small" aria-pressed={value.qty === 0} onClick={() => set(0)}>{zeroLabel}</button>}
        {amounts.map((n) => (
          <button key={n} type="button" className="fchip small" aria-pressed={value.qty === n} onClick={() => set(n)}>
            {isCountUnit(unit) ? formatQty(n) : amountText(n, unit)}
          </button>
        ))}
      </div>
    </div>
  );
}
