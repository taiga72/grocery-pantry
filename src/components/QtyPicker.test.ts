import { describe, expect, it } from 'vitest';
import { amountText, convertAmount, isCountUnit, moreAmounts } from './QtyPicker';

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
  it('offers bigger amounts in the dropdown', () => {
    expect(moreAmounts('kg').map((a) => a.qty)).toEqual([0.25, 0.5, 1, 2, 3, 5, 10, 25]);
    expect(moreAmounts('kg')[1].label).toBe('½ kg');
    expect(moreAmounts(null).map((a) => a.qty)).toEqual([6, 12, 24, 30]);
    expect(moreAmounts('pcs').find((a) => a.qty === 30)?.label).toBe('30 pcs (1 tray)');
    expect(moreAmounts('dozen').map((a) => a.label)).toEqual(['½ dozen', '1 dozen', '2 dozens', '2½ dozens (1 tray)']);
    expect(moreAmounts('pack').map((a) => a.label)[0]).toBe('5 packs');
    expect(isCountUnit('pcs')).toBe(true);
    expect(isCountUnit('kg')).toBe(false);
  });
});
