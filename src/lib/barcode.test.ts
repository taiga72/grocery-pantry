import { describe, expect, it } from 'vitest';
import { barcodeFromLine, barcodeVariants, canonicalBarcode, gtinValid } from './barcode';

describe('barcodes', () => {
  it('checks GTIN check digits', () => {
    expect(gtinValid('4800016644207')).toBe(true);
    expect(gtinValid('04000007336368')).toBe(true);
    expect(gtinValid('00748485150079')).toBe(true);
    expect(gtinValid('4800016644208')).toBe(false);
    expect(gtinValid('241125')).toBe(false);
  });

  it('stores one form for receipt, EAN-13 and UPC-A readings', () => {
    expect(canonicalBarcode('04000007336368')).toBe('4000007336368');
    expect(canonicalBarcode('00748485150079')).toBe('0748485150079');
    expect(barcodeVariants('748485150079')).toContain('0748485150079');
    expect(barcodeVariants('0748485150079')).toContain('0748485150079');
    expect(barcodeVariants('4000007336368')).toContain('4000007336368');
  });

  it('finds the code in a receipt line, ignoring prices and junk', () => {
    expect(barcodeFromLine(null, 'COCO MAMA FRESH GATA 36.00 V 00748485150079')).toBe('0748485150079');
    expect(barcodeFromLine('00748485150079', 'x')).toBe('0748485150079');
    expect(barcodeFromLine(null, 'fs banana lacatan 1.172 x P190.00')).toBeNull();
    expect(barcodeFromLine('12345678901', 'x 12345678')).toBeNull();
  });
});
