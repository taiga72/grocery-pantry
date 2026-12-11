import { describe, expect, it } from 'vitest';
import { addQty, parseQty, qtyText } from './qty';

describe('parseQty', () => {
  it('reads common shapes', () => {
    expect(parseQty('1 kg')).toEqual({ qty: 1, unit: 'kg' });
    expect(parseQty('500g')).toEqual({ qty: 500, unit: 'g' });
    expect(parseQty('2½ dozen')).toEqual({ qty: 2.5, unit: 'dozen' });
    expect(parseQty('1 1/2 kilos')).toEqual({ qty: 1.5, unit: 'kg' });
    expect(parseQty('3')).toEqual({ qty: 3, unit: null });
    expect(parseQty('2 bundles')).toEqual({ qty: 2, unit: 'bundles' });
    expect(parseQty('')).toEqual({ qty: null, unit: null });
    expect(parseQty('a few')).toEqual({ qty: null, unit: 'a few' });
  });
});

describe('addQty', () => {
  it('adds compatible units', () => {
    expect(addQty({ qty: 1, unit: 'kg' }, { qty: 1, unit: 'kg' })).toEqual({ qty: 2, unit: 'kg' });
    expect(addQty({ qty: 1, unit: 'kg' }, { qty: 500, unit: 'g' })).toEqual({ qty: 1.5, unit: 'kg' });
    expect(addQty({ qty: 2, unit: 'bundles' }, { qty: 1, unit: 'bundle' })).toEqual({ qty: 3, unit: 'bundles' });
    expect(addQty({ qty: 10, unit: null }, { qty: 2.5, unit: 'dozen' })).toEqual({ qty: 40, unit: null }); // 10 eggs + 2½ dozen
    expect(addQty({ qty: 3, unit: 'pcs' }, { qty: 2, unit: null })).toEqual({ qty: 5, unit: 'pcs' });
  });
  it('refuses incompatible units', () => {
    expect(addQty({ qty: 2, unit: 'blocks' }, { qty: 1, unit: 'kg' })).toBeNull();
    expect(addQty({ qty: null, unit: null }, { qty: 1, unit: 'kg' })).toBeNull();
  });
});

describe('qtyText', () => {
  it('formats', () => {
    expect(qtyText({ qty: 2.5, unit: 'dozen' })).toBe('2½ dozen');
    expect(qtyText({ qty: 1, unit: null })).toBe('1');
  });
});
