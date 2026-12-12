import { useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { locationFor, smartDefaults } from '../../data/aisles';
import { FULL } from '../../data/pantry';
import type { Item } from '../../data/types';
import type { ParsedProduct } from '../../lib/scanApi';
import { errorText } from '../../lib/errors';

type Row = { key: number; on: boolean; name: string; known: Item | null; locationId: string | null; categoryId: string | null; bestBefore: string | null; count: number | null };

/**
 * Several products read from one photo: tick the ones to add. Ones you already have are marked
 * Have it; new ones are added with a guessed spot and aisle.
 */
export function PhotoItems({ products, fallbackLocationId, onBack, onDone }: {
  products: ParsedProduct[]; fallbackLocationId: string; onBack: () => void; onDone: () => void;
}) {
  const { items, categories, locations } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const live = useMemo(() => items.filter((i) => !i.archived), [items]);
  const householdLoc = locations.find((l) => l.kind === 'household' && !l.archived);
  const householdCat = categories.find((c) => c.kind === 'household' && !c.archived);

  const [rows, setRows] = useState<Row[]>(() => {
    const seen = new Set<string>();
    return products.flatMap((p, key) => {
      const known = live.find((i) => i.name.toLowerCase() === (p.matched_item ?? p.name).toLowerCase()) ?? null;
      const id = known?.id ?? p.name.toLowerCase();
      if (seen.has(id)) return [];
      seen.add(id);
      const guess = smartDefaults(p.name, categories, locations);
      const isHousehold = p.storage === 'household';
      const loc = p.storage === 'household' ? householdLoc : locationFor(p.storage, locations) ?? guess.location;
      return [{
        key, on: true, name: known?.name ?? p.name, known,
        locationId: loc?.id ?? fallbackLocationId,
        categoryId: isHousehold ? householdCat?.id ?? null : guess.category?.id ?? null,
        bestBefore: p.best_before && /^\d{4}-\d{2}-\d{2}$/.test(p.best_before) ? p.best_before : null,
        count: p.count,
      }];
    });
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = rows.filter((r) => r.on && r.name.trim());
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function addAll() {
    setBusy(true);
    setError(null);
    try {
      let added = 0, marked = 0;
      for (const r of picked) {
        if (r.known) {
          await actions.updateItem(r.known, { ...FULL, track_stock: true, stock_note: null, ...(r.bestBefore ? { best_before: r.bestBefore } : {}) });
          marked++;
        } else {
          const name = r.name.trim();
          await actions.addPantryItem({
            name: name.charAt(0).toUpperCase() + name.slice(1),
            locationId: r.locationId ?? fallbackLocationId, categoryId: r.categoryId, section: null,
            stockQty: 100, stockUnit: '%', minQty: null, bestBefore: r.bestBefore,
          });
          added++;
        }
      }
      onDone();
      snack([added ? `Added ${added} item${added === 1 ? '' : 's'}` : null, marked ? `${added ? 'marked' : 'Marked'} ${marked} as Have it` : null].filter(Boolean).join(', '));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="photo-items">
      <p className="sheet-note" role="status" style={{ margin: 0 }}>
        Found {rows.length} item{rows.length === 1 ? '' : 's'} in your photo. Untick anything you don't want, or fix a name.
      </p>
      <ul className="photo-items__list">
        {rows.map((r) => (
          <li key={r.key} className={`photo-item${r.on ? '' : ' photo-item--off'}`}>
            <label className="photo-item__check">
              <input type="checkbox" checked={r.on} onChange={(e) => set(r.key, { on: e.target.checked })} aria-label={`Add ${r.name}`} />
              <span aria-hidden="true"><Icon name="check" size={16} strokeWidth={3} /></span>
            </label>
            <span className="photo-item__text">
              {r.known ? <b>{r.name}</b> : (
                <input className="photo-item__name" value={r.name} aria-label="Item name" onChange={(e) => set(r.key, { name: e.target.value })} />
              )}
              <small>
                {r.known ? `You have this · marks it Have it` : 'New item'}
                {r.count && r.count > 1 ? ` · ${r.count} in photo` : ''}
              </small>
            </span>
            {!r.known && (
              <select className="photo-item__loc" aria-label={`Where ${r.name} goes`} value={r.locationId ?? ''} onChange={(e) => set(r.key, { locationId: e.target.value })}>
                {locations.filter((l) => !l.archived).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onBack} disabled={busy}>Back</button>
        <button type="button" className="btn filled" onClick={() => void addAll()} disabled={busy || picked.length === 0}>
          {busy ? 'Adding…' : `Add ${picked.length} item${picked.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  );
}
