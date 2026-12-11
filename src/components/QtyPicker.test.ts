import { describe, expect, it } from 'vitest';
import { amountText, convertAmount, isCountUnit, quickAmounts } from './QtyPicker';

describe('amount picker helpers', () => {
  it('writes amounts the way people say them', () => {
    expect(amountText(1, null)).toBe('1 pc');
    expect(amountText(3, 'pcs')).toBe('3 pcs');
    expect(amountText(0.5, 'kg')).toBe('½ kg');
    expect(amountText(250, 'g')).toBe('250 g');
    expect(amountText(2, 'pack')).toBe('2 packs');
    expect(amountText(1, 'pack')).toBe('1 pack');
  });
  it('converts when the unit changes', () => {
    expect(convertAmount(1.5, 'kg', 'g')).toBe(1500);
    expect(convertAmount(500, 'g', 'kg')).toBe(0.5);
    expect(convertAmount(750, 'ml', 'L')).toBe(0.75);
    expect(convertAmount(2, 'pcs', 'pack')).toBe(2);
    expect(convertAmount(null, 'kg', 'g')).toBeNull();
  });
  it('offers sensible one-tap amounts', () => {
    expect(quickAmounts('kg')).toEqual([0.25, 0.5, 1, 2, 5]);
    expect(quickAmounts(null)).toEqual([1, 2, 3, 4, 6, 12]);
    expect(isCountUnit('pcs')).toBe(true);
    expect(isCountUnit('kg')).toBe(false);
  });
});
