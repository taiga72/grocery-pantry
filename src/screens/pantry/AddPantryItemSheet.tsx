import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { locationFor, smartDefaults } from '../../data/aisles';
import { prepareFile } from '../../lib/image';
import { readProduct } from '../../lib/scanApi';
import { inPantry, stockStep } from '../../data/pantry';
import { addQty, qtyText } from '../../lib/qty';
import type { Location } from '../../data/types';
import { bestMatches } from '../../lib/match';
import { QtyPicker } from '../../components/QtyPicker';
import type { Qty } from '../../lib/qty';

export function AddPantryItemSheet({ location, onClose }: { location: Location; onClose: () => void }) {
  const { items, categories, locations } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const isHousehold = location.kind === 'household';
  const householdCat = categories.find((c) => c.kind === 'household' && !c.archived);
  const sections = [...new Set(items.filter((i) => i.location_id === location.id && i.section).map((i) => i.section!))];

  const [name, setName] = useState('');
  const [stock, setStock] = useState<Qty>({ qty: null, unit: null });
  const [min, setMin] = useState<number | null>(null);
  const [bestBefore, setBestBefore] = useState('');
  const [locationChoice, setLocationId] = useState<string | null>(null);
  const [categoryChoice, setCategoryId] = useState<string | null | undefined>(isHousehold ? householdCat?.id ?? null : undefined);
  // Smart defaults from the name until the person picks: "Milk" → Dairy & Eggs, Fridge.
  const guess = useMemo(() => (isHousehold || name.trim().length < 3 ? null : smartDefaults(name, categories, locations)), [isHousehold, name, categories, locations]);
  const locationId = locationChoice ?? guess?.location?.id ?? location.id;
  const categoryId = categoryChoice !== undefined ? categoryChoice : (guess?.category?.id ?? null);
  const [section, setSection] = useState<string | null>(sections[0] ?? null);
  const [newSection, setNewSection] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<string | null>(null);

  // A photo of the product fills the form: an item you already have is recognised by name.
  async function fromPhoto(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setError(null);
    setReadNote(null);
    try {
      const image = await prepareFile(file);
      const p = await readProduct(image, items.filter((i) => !i.archived).map((i) => i.name));
      const known = p.matched_item ? items.find((i) => !i.archived && i.name.toLowerCase() === p.matched_item!.toLowerCase()) : undefined;
      setName(known?.name ?? p.name);
      if (p.count && p.count > 0) setStock({ qty: p.count, unit: 'pcs' });
      if (p.best_before && /^\d{4}-\d{2}-\d{2}$/.test(p.best_before) && !isHousehold) setBestBefore(p.best_before);
      if (!isHousehold && locationChoice == null && !known) {
        const loc = p.storage === 'household' ? locations.find((l) => l.kind === 'household' && !l.archived) : locationFor(p.storage, locations);
        if (loc) setLocationId(loc.id);
      }
      setReadNote(known ? `Looks like your ${known.name}.` : `Read from your photo${p.size ? `: ${p.size}` : ''}. Check the details, then add.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that photo. Try again.");
    } finally {
      setReading(false);
    }
  }

  const existing = useMemo(() => (name.trim().length < 3 ? null : bestMatches(name, items.filter((i) => !i.archived), (i) => i.name)[0] ?? null), [name, items]);

  // Already in the pantry: add what's in hand to its count instead of making a second item.
  const extra = stock.qty != null ? stock : existing ? { qty: stockStep(existing.stock_unit), unit: existing.stock_unit } : null;
  const nextStock = existing && extra
    ? existing.stock_qty == null ? extra : addQty({ qty: existing.stock_qty, unit: existing.stock_unit }, extra)
    : null;
  async function addToExisting() {
    if (!existing || !nextStock) return;
    setBusy(true);
    try {
      await actions.updateItem(existing, { track_stock: true, stock_qty: nextStock.qty, stock_unit: nextStock.unit });
      onClose();
      snack(`${existing.name}: ${qtyText(nextStock)} now`, {
        action: { label: 'Undo', onClick: () => void actions.updateItem({ ...existing, stock_qty: nextStock.qty, stock_unit: nextStock.unit }, { stock_qty: existing.stock_qty, stock_unit: existing.stock_unit, track_stock: existing.track_stock }) },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const s = stock;
    setBusy(true);
    try {
      const item = await actions.addPantryItem({
        name: name.trim().charAt(0).toUpperCase() + name.trim().slice(1),
        locationId,
        categoryId,
        section: isHousehold ? (newSection.trim() || section) : null,
        stockQty: s.qty,
        stockUnit: s.qty == null ? null : s.unit,
        minQty: min,
        bestBefore: bestBefore || null,
      });
      onClose();
      snack(`Added ${item.name} to ${locations.find((l) => l.id === locationId)?.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={isHousehold ? 'Add household item' : `Add to ${locations.find((l) => l.id === locationId)?.name ?? location.name}`} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <label className={`btn tonal photo-add${reading ? ' is-busy' : ''}`} aria-disabled={reading}>
          <Icon name="image" size={20} />{reading ? 'Reading your photo…' : 'Add from a photo'}
          <input type="file" accept="image/*" className="vh" disabled={reading}
            onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {readNote && <p className="sheet-note" role="status" style={{ margin: '-6px 0 0' }}>{readNote}</p>}
        <label className="ofield"><span>Item</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" autoCapitalize="sentences" />
        </label>
        {existing && (
          <div className="dup" role="status">
            <span className="dup__head">
              <Icon name="pantry" size={20} />
              <span><strong style={{ fontWeight: 500 }}>You already have {existing.name}{inPantry(existing) ? ` in ${locations.find((l) => l.id === existing.location_id)?.name}` : ''}.</strong> Add to its count instead?</span>
            </span>
            <span className="dup__actions">
              {nextStock && <button type="button" className="btn warn" disabled={busy} onClick={() => void addToExisting()}>Add {['pcs', 'pc', null].includes(extra!.unit) ? extra!.qty : qtyText(extra!)} to it</button>}
              <Link className="btn warn-outline" to={`/pantry/item/${existing.id}`} onClick={onClose}>Open {existing.name}</Link>
            </span>
          </div>
        )}
        <QtyPicker label="In stock" name={name} value={stock} onChange={setStock} />
        <QtyPicker label="Alert when below" name={name} value={{ qty: min, unit: stock.unit }} onChange={(q) => setMin(q.qty)} lockUnit emptyText="Not set" clearLabel="Off" />
        {!isHousehold && (
          <label className="ofield"><span>Best before (optional)</span><input type="date" value={bestBefore} onChange={(e) => setBestBefore(e.target.value)} /></label>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="loc-label">Location</span>
          <div className="chips" role="group" aria-labelledby="loc-label">
            {locations.filter((l) => !l.archived).map((l) => (
              <button key={l.id} type="button" className="fchip" aria-pressed={locationId === l.id} onClick={() => setLocationId(l.id)}>
                {locationId === l.id && <Icon name="check" size={18} strokeWidth={2.4} />}{l.name}
              </button>
            ))}
          </div>
        </div>
        {isHousehold ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="chip-label" id="sec-label">Section</span>
            <div className="chips" role="group" aria-labelledby="sec-label">
              {sections.map((s) => (
                <button key={s} type="button" className="fchip" aria-pressed={!newSection && section === s} onClick={() => { setSection(s); setNewSection(''); }}>
                  {!newSection && section === s && <Icon name="check" size={18} strokeWidth={2.4} />}{s}
                </button>
              ))}
              <label className="ofield" style={{ minWidth: 140, flex: '1 1 140px' }}><span className="vh">New section</span>
                <input placeholder="New section" value={newSection} onChange={(e) => setNewSection(e.target.value)} style={{ height: 32 }} />
              </label>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="chip-label" id="pcat-label">Category</span>
            <div className="chips" role="group" aria-labelledby="pcat-label">
              {categories.filter((c) => !c.archived).map((c) => (
                <button key={c.id} type="button" className="fchip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                  {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions">
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn filled" disabled={busy || !name.trim()}>Add</button>
        </div>
      </form>
    </BottomSheet>
  );
}
