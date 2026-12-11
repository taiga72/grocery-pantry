/**
 * Retail barcodes (GTIN-8/12/13/14). The same product can show up as different digit strings:
 * the camera reads UPC-A as 12 digits, an EAN-13 reader adds a leading 0, and Marketplace receipts
 * print a 14-digit form with extra leading zeros. Leading zeros don't change the product.
 */

const digits = (s: string) => s.replace(/\D/g, '');

/** True when the last digit is a valid GTIN check digit. */
export function gtinValid(code: string): boolean {
  const d = digits(code);
  if (d.length < 8 || d.length > 14) return false;
  const nums = d.padStart(14, '0').split('').map(Number);
  const sum = nums.slice(0, 13).reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === nums[13];
}

/** The form we store: EAN-8 stays 8 digits, everything else is 13 (or 14 when it really has 14). */
export function canonicalBarcode(code: string): string | null {
  const d = digits(code);
  if (!gtinValid(d)) return null;
  const core = d.replace(/^0+/, '');
  if (!core) return null;
  if (core.length <= 8) return core.padStart(8, '0');
  if (core.length <= 13) return core.padStart(13, '0');
  return core;
}

/** Every spelling of a code worth looking up. */
export function barcodeVariants(code: string): string[] {
  const d = digits(code);
  if (!d) return [];
  const core = d.replace(/^0+/, '') || '0';
  const out = new Set([d, core]);
  for (const n of [8, 12, 13, 14]) if (n >= core.length) out.add(core.padStart(n, '0'));
  return [...out];
}

/** The product barcode on a receipt line: what was read into `barcode`, else a valid code inside the printed text. */
export function barcodeFromLine(barcode: string | null | undefined, rawText: string): string | null {
  if (barcode) {
    const c = canonicalBarcode(barcode);
    if (c) return c;
  }
  const found = rawText.match(/(?<![\d.])\d{8,14}(?![\d.])/g) ?? [];
  for (const f of found.reverse()) {
    const c = canonicalBarcode(f);
    if (c) return c;
  }
  return null;
}
