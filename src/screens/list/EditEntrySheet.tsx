import { useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { LIST_LABELS, type ListEntry, type ListKind } from '../../data/types';
import { parseQty, qtyText } from '../../lib/qty';

export function EditEntrySheet({ entry, onClose }: { entry: ListEntry; onClose: () => void }) {
  const { categories } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [name, setName] = useState(entry.name);
  const [qtyInput, setQtyInput] = useState(entry.qty != null ? qtyText({ qty: entry.qty, unit: entry.unit }) : entry.qty_note ?? '');
  const [priceInput, setPriceInput] = useState(entry.est_price != null ? String(entry.est_price) : '');
  const [categoryId, setCategoryId] = useState(entry.category_id);
  const [list, setList] = useState<ListKind>(entry.list);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const price = priceInput.trim() ? Number(priceInput.replace(/[₱,\s]/g, '')) : null;
  const priceValid = price == null || (Number.isFinite(price) && price >= 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !priceValid) return;
    const q = parseQty(qtyInput);
    setBusy(true);
    try {
      await actions.updateEntry(entry, {
        name: name.trim(),
        qty: q.qty,
        unit: q.qty == null ? null : q.unit,
        qty_note: q.qty == null ? q.unit : entry.qty == null ? null : entry.qty_note,
        est_price: price,
        category_id: categoryId,
        list,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await actions.removeEntry(entry);
      onClose();
      snack(`Removed ${entry.name}`, { action: { label: 'Undo', onClick: () => void actions.restoreEntry(entry).catch(() => snack("Couldn't undo")) } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Edit item" onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <label className="ofield"><span>Item</span><input data-autofocus value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <div className="field-row">
          <label className="ofield"><span>Quantity</span><input value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} /></label>
          <label className="ofield"><span>Est. price (₱)</span><input value={priceInput} inputMode="decimal" onChange={(e) => setPriceInput(e.target.value)} aria-invalid={!priceValid} /></label>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="edit-cat">Category</span>
          <div className="chips" role="group" aria-labelledby="edit-cat">
            {categories.filter((c) => !c.archived || c.id === categoryId).map((c) => (
              <button key={c.id} type="button" className="fchip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.short_name || c.name}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="edit-list">List</span>
          <div className="segmented" role="group" aria-labelledby="edit-list">
            {(Object.keys(LIST_LABELS) as ListKind[]).map((k) => (
              <button key={k} type="button" aria-pressed={list === k} onClick={() => setList(k)}>{LIST_LABELS[k]}</button>
            ))}
          </div>
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="btn text" style={{ color: 'var(--md-error)' }} onClick={() => void remove()} disabled={busy}>Remove</button>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn text" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn filled" disabled={busy || !name.trim() || !priceValid}>Save</button>
          </span>
        </div>
      </form>
    </BottomSheet>
  );
}
