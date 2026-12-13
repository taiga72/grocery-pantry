import { describe, expect, it } from 'vitest';
import { formatQty, formatTime, initial, peso, qtyLabel } from './format';

describe('peso', () => {
  it('formats whole and fractional amounts', () => {
    expect(peso(1125)).toBe('₱1,125');
    expect(peso(222.68)).toBe('₱222.68');
    expect(peso(2027.9)).toBe('₱2,027.90');
    expect(peso(null)).toBe('');
  });
});

describe('formatQty', () => {
  it('uses fraction glyphs', () => {
    expect(formatQty(2.5)).toBe('2½');
    expect(formatQty(0.25)).toBe('¼');
    expect(formatQty(500)).toBe('500');
    expect(formatQty(1.172)).toBe('1.172');
  });
});

describe('qtyLabel', () => {
  it('falls back to the note when there is no quantity', () => {
    expect(qtyLabel({ qty: 2.5, unit: 'dozen', qty_note: null })).toBe('2½ dozen');
    expect(qtyLabel({ qty: null, unit: null, qty_note: 'Alternate weeks' })).toBe('Alternate weeks');
    expect(qtyLabel({ qty: 2, unit: null, qty_note: null })).toBe('2');
  });
});

describe('initial', () => {
  it('skips punctuation', () => {
    expect(initial('chicken')).toBe('C');
    expect(initial('(lakatan) bananas')).toBe('L');
  });
});

describe('shortDate year', () => {
  it('adds the year only for another year', async () => {
    const { shortDate } = await import('./format');
    const now = new Date('2026-12-11T12:00:00');
    expect(shortDate('2026-12-03', now)).toBe('Dec 3');
    expect(shortDate('2024-12-03', now)).toBe('Dec 3, 2024');
  });
});

describe('formatTime', () => {
  it('shows a 24-hour time the way people read it', () => {
    expect(formatTime('18:00')).toBe('6:00 PM');
    expect(formatTime('07:30')).toBe('7:30 AM');
    expect(formatTime('00:00')).toBe('12:00 AM');
  });
});
