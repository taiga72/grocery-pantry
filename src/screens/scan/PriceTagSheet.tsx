import { useEffect, useMemo, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { findItem, newEstimate, referencePrice, type Per, type PricePoint } from '../../data/receipts';
import { useScanActions } from '../../data/scanActions';
import { LIST_LABELS, type Item } from '../../data/types';
import { peso } from '../../lib/format';
import { bestMatches } from '../../lib/match';
import type { ParsedPriceTag } from '../../lib/scanApi';

const PER_LABEL = { pc: 'pc', kg: 'kg', pack: 'pack' } as const;

/** A shelf price: compare it with what you paid before, save it, or put the item on the list. */
export function PriceTagSheet({ tag, onClose }: { tag: ParsedPriceTag; onClose: () => void }) {
  const snack = useSnackbar();
  const { items } = useReadyHousehold();
  const actions = useActions();
  const scan = useScanActions();
  const [history, setHistory] = useState<PricePoint[]>([]);
  const [name, setName] = useState(tag.name);
  const [price, setPrice] = useState(String(tag.price));
  const [itemId, setItemId] = useState<string | null>(() => findItem(items, tag.matched_item)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    scan.priceHistory().then(setHistory).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = useMemo(() => items.filter((i) => !i.archived), [items]);
  const item = live.find((i) => i.id === itemId) ?? null;
  const options = useMemo(() => {
    const found = bestMatches(name, live, (i) => i.name, 0.5).slice(0, 4);
    return item && !found.includes(item) ? [item, ...found.slice(0, 3)] : found;
  }, [name, live, item]);

  const value = parseFloat(price.replace(/[₱,\s]/g, ''));
  const per: Per = tag.per_unit === 'kg' ? 'kg' : 'pc';
  const ref = item ? referencePrice(item, per, history) : null;
  const lastPaid = item ? history.some((p) => p.item_id === item.id && (p.per_unit ?? 'pc') === per) : false;
  let compare = '';
  if (ref != null && Number.isFinite(value)) {
    const diff = Math.round((value - ref) * 100) / 100;
    const what = lastPaid ? 'last time' : 'your list estimate';
    compare =
      Math.abs(diff) < 0.5
        ? `Same as ${what} (${peso(ref)}/${PER_LABEL[tag.per_unit]}).`
        : `${peso(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${what} (${peso(ref)}/${PER_LABEL[tag.per_unit]}).`;
  }

  async function ensureItem(): Promise<Item> {
    if (item) return item;
    if (!name.trim()) throw new Error('Give it a name first.');
    return scan.newItem(name, { unit: per === 'kg' ? 'kg' : null });
  }

  async function savePrice(it: Item) {
    if (!Number.isFinite(value) || value <= 0) throw new Error('Check the price.');
    await scan.recordPrice(it.id, value, tag.per_unit === 'pack' ? 'pc' : per, 'price_tag', tag.store);
    const est = newEstimate(it, { perUnit: value, per });
    if (est != null && est !== it.est_price) await actions.updateItem(it, { est_price: est });
    if (tag.barcode && /^\d{6,14}$/.test(tag.barcode)) await scan.rememberBarcode(tag.barcode, it.name, it.id).catch(() => undefined);
  }

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      onClose();
      snack(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Price tag" onClose={onClose}>
      <div className="field-row">
        <label className="ofield" style={{ flex: 2 }}>
          <span>Item</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="ofield">
          <span>₱ per {PER_LABEL[tag.per_unit]}</span>
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      {tag.size && <p className="sheet-note">Size on the tag: {tag.size}</p>}
      {options.length > 0 && (
        <div className="pick-list" role="group" aria-label="Which item is it?">
          {options.map((i) => (
            <button key={i.id} type="button" aria-pressed={itemId === i.id} onClick={() => setItemId(itemId === i.id ? null : i.id)}>
              <span>{i.name}</span>
              <small>{itemId === i.id ? 'This one' : i.repeat_list ? LIST_LABELS[i.repeat_list] : ''}</small>
            </button>
          ))}
        </div>
      )}
      <p className="sheet-note" aria-live="polite">
        {compare || (item ? 'No earlier price to compare with yet.' : 'Pick the item above to compare prices, or save it as a new item.')}
      </p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Close</button>
        <button
          type="button"
          className="btn tonal"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const it = await ensureItem();
              await savePrice(it);
              const e = await actions.addItemToList({ ...it, est_price: newEstimate(it, { perUnit: value, per }) ?? it.est_price });
              return e ? `${it.name} added to the ${LIST_LABELS[e.list]} list.` : `${it.name} is already on your list. Price saved.`;
            })
          }
        >
          Add to list
        </button>
        <button type="button" className="btn filled" disabled={busy} onClick={() => void run(async () => { const it = await ensureItem(); await savePrice(it); return `Price saved for ${it.name}.`; })}>
          Save price
        </button>
      </div>
    </BottomSheet>
  );
}
