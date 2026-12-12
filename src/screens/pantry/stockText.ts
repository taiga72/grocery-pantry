import type { Item } from '../../data/types';
import { formatQty } from '../../lib/format';
import { levelText, snapLevel } from '../../data/pantry';

/** "8 left", "1 tub", "¼ bottle", or "Not counted yet". */
export function stockText(i: Item): string {
  if (i.stock_note) return i.stock_note;
  if (i.stock_qty == null) return 'Not set yet';
  if (i.stock_unit === '%') return levelText(snapLevel(i.stock_qty));
  if (i.stock_qty <= 0) return 'Used up';
  const unit = i.stock_unit;
  return unit ? `${formatQty(i.stock_qty)} ${unit}` : `${formatQty(i.stock_qty)} left`;
}
