const pesoFmt = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 });

/** ₱1,125 — whole pesos drop the decimals, otherwise two places (₱222.68). */
export function peso(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return '';
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded)
    ? pesoFmt.format(rounded)
    : rounded.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₱${text}`;
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };

/** 2.5 → "2½", 0.25 → "¼", 500 → "500", 1.172 → "1.172" */
export function formatQty(qty: number): string {
  const whole = Math.trunc(qty);
  const frac = Math.round((qty - whole) * 1000) / 1000;
  if (frac === 0) return String(whole);
  const glyph = FRACTIONS[String(frac)];
  if (glyph) return whole === 0 ? glyph : `${whole}${glyph}`;
  return String(Math.round(qty * 1000) / 1000);
}

/** "1 kg", "2½ dozen", or the note ("Alternate weeks") when there's no quantity. */
export function qtyLabel(e: { qty: number | null; unit: string | null; qty_note: string | null }): string {
  if (e.qty == null) return e.qty_note ?? '';
  const q = formatQty(e.qty);
  return e.unit ? `${q} ${e.unit}` : q;
}

/** Uppercase first letter for list avatars. */
export function initial(name: string): string {
  const m = name.trim().match(/\p{L}|\p{N}/u);
  return m ? m[0].toUpperCase() : '?';
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function longDate(date = new Date()): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

/** ₱266.00 — always two places, like a receipt. Negative amounts read −₱20.00. */
export function pesoExact(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return '';
  const text = Math.abs(amount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${amount < 0 ? '−' : ''}₱${text}`;
}

/** "Nov 27" from 2026-11-27 (no timezone shift); the year is added when it isn't this year. */
export function shortDate(iso: string, now = new Date()): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** "18:00" -> "6:00 PM", for the reminder hour. */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
