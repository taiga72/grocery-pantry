import type { ParsedReceipt } from '../../lib/scanApi';
import type { ReceiptDraft } from '../../data/receipts';

/** The last receipt read, kept for the tab session so a reload on Review doesn't lose it (or the API cost). */
export interface ReceiptRead {
  parsed: ParsedReceipt;
  tripId: string | null;
  draft?: ReceiptDraft;
}

const KEY = 'gp.receipt';

export function saveReceiptRead(r: ReceiptRead) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // storage full or blocked: the review still works until reload
  }
}

export function loadReceiptRead(): ReceiptRead | null {
  try {
    const s = sessionStorage.getItem(KEY);
    return s ? (JSON.parse(s) as ReceiptRead) : null;
  } catch {
    return null;
  }
}

export function clearReceiptRead() {
  sessionStorage.removeItem(KEY);
}
