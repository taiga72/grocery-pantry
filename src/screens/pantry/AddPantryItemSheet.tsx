import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { smartDefaults } from '../../data/aisles';
import { inPantry } from '../../data/pantry';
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

  const existing = useMemo(() => (name.trim().length < 3 ? null : bestMatches(name, items.filter((i) => !i.archived), (i) => i.name)[0] ?? null), [name, items]);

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
        <label className="ofield"><span>Item</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" autoCapitalize="sentences" />
        </label>
        {existing && (
          <div className="dup" role="status">
            <span className="dup__head">
              <Icon name="pantry" size={20} />
              <span><strong style={{ fontWeight: 500 }}>You already have {existing.name}{inPantry(existing) ? ` in ${locations.find((l) => l.id === existing.location_id)?.name}` : ''}.</strong> Update its count instead?</span>
            </span>
            <span className="dup__actions"><Link className="btn warn" to={`/pantry/item/${existing.id}`} onClick={onClose}>Open {existing.name}</Link></span>
          </div>
        )}
        <QtyPicker label="In stock" value={stock} onChange={setStock} />
        <QtyPicker label="Alert when below" value={{ qty: min, unit: stock.unit }} onChange={(q) => setMin(q.qty)} lockUnit emptyText="Not set" clearLabel="Off" />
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
                  {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.short_name || c.name}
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
