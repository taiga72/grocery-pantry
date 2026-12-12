import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { BottomSheet } from '../components/BottomSheet';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { Switch } from '../components/Switch';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { LevelPicker } from '../components/LevelPicker';
import { DateField } from '../components/DateField';
import { isLow, levelOf, listFor, notificationSettings, pendingEntry } from '../data/pantry';
import type { Item, ListKind } from '../data/types';
import { peso } from '../lib/format';

const REMIND_OPTIONS = [0, 1, 2, 3, 5, 7, 14];

/** Old item links (/pantry/item/:id) open the item's sheet over the Pantry. */
export function ItemDetails() {
  const { id } = useParams();
  return <Navigate to={`/pantry?item=${encodeURIComponent(id ?? '')}`} replace />;
}

/** A pantry item's details as a slide-up panel. */
export function ItemSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { items } = useReadyHousehold();
  const item = items.find((i) => i.id === id);
  if (!item) {
    return (
      <BottomSheet title="Item not found" onClose={onClose}>
        <p className="muted" style={{ margin: 0 }}>This item was removed.</p>
      </BottomSheet>
    );
  }
  return <ItemForm key={item.id} item={item} onClose={onClose} />;
}

/** Default household sections, in the Pantry's order. */
const HOUSEHOLD_SECTIONS = ['Cleaning', 'Bathroom', 'Kitchen', 'Laundry'];

function ItemForm({ item, onClose }: { item: Item; onClose: () => void }) {
  const { locations, categories, entries, household, items: allItems } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const defaultRemind = notificationSettings(household).expiryDaysBefore;

  const [name, setName] = useState(item.name);
  const [renaming, setRenaming] = useState(false);
  const [stockQty, setStockQty] = useState<number | null>(item.stock_qty);
  const initialUnit = item.stock_unit ?? (item.stock_qty == null ? item.unit : null);
  const [stockUnit, setStockUnit] = useState<string | null>(initialUnit);
  const [locationId, setLocationId] = useState(item.location_id);
  const [categoryId, setCategoryId] = useState(item.category_id);
  const [section, setSection] = useState<string | null>(item.section);
  const [newSection, setNewSection] = useState('');
  const isHouseholdSpot = locations.find((l) => l.id === locationId)?.kind === 'household';
  const sectionChoices = [...new Set([...HOUSEHOLD_SECTIONS, ...allItems.filter((i) => i.section).map((i) => i.section!), ...(item.section ? [item.section] : [])])];
  const [bestBefore, setBestBefore] = useState(item.best_before ?? '');
  const [remindDays, setRemindDays] = useState<number>(item.remind_days_before ?? defaultRemind);
  const [minQty] = useState<number | null>(item.min_qty);
  const [autoAdd, setAutoAdd] = useState(item.auto_add_when_low);
  const [autoList] = useState<ListKind>(listFor(item));
  const [busy, setBusy] = useState(false);

  // Keep the stock in sync when the other phone changes the count.
  useEffect(() => {
    setStockQty(item.stock_qty);
    setStockUnit(item.stock_unit ?? (item.stock_qty == null ? item.unit : null));
  }, [item.stock_qty, item.stock_unit, item.unit]);

  function buildPatch(overrides: Partial<Item> = {}): Partial<Item> {
    const min = minQty;
    return {
      name: name.trim() || item.name,
      stock_qty: stockQty,
      stock_unit: stockUnit,
      stock_note: null,
      track_stock: true,
      location_id: locationId,
      category_id: categoryId,
      section: isHouseholdSpot ? (newSection.trim() || section) : item.section,
      best_before: bestBefore || null,
      remind_days_before: bestBefore ? remindDays : item.remind_days_before,
      min_qty: min,
      notify_low: item.notify_low || min != null,
      auto_add_when_low: autoAdd,
      ...overrides,
    };
  }

  async function save(overrides: Partial<Item> = {}, message?: string) {
    setBusy(true);
    try {
      const patch = buildPatch(overrides);
      const added = await actions.updateItem(item, patch);
      // Back to Have it: it no longer needs to be on the shopping list.
      const waiting = isLow(item) && !isLow({ ...item, ...patch }) ? pendingEntry(entries, item.id) : undefined;
      if (waiting) await actions.removeEntry(waiting);
      // Auto-add goes to the chosen list when the item has no repeat list of its own.
      if (added && added.list !== autoList && !item.repeat_list) await actions.updateEntry(added, { list: autoList });
      onClose();
      if (added) snack(`${patch.name} is low, so it's on your list`);
      else if (waiting) snack(`${patch.name ?? item.name} is back to Have it, so it's off your list`, { action: { label: 'Undo', onClick: () => void actions.restoreEntry(waiting) } });
      else if (message) snack(message);
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't save");
      setBusy(false);
    }
  }


  async function removeFromPantry() {
    setBusy(true);
    try {
      await actions.updateItem(item, { track_stock: false, stock_qty: null, best_before: null });
      onClose();
      snack(`${item.name} removed from the pantry`, { action: { label: 'Undo', onClick: () => void actions.updateItem({ ...item, track_stock: false, stock_qty: null, best_before: null }, { track_stock: item.track_stock, stock_qty: item.stock_qty, best_before: item.best_before }) } });
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't remove");
      setBusy(false);
    }
  }

  const low = isLow({ ...item, stock_qty: stockQty, min_qty: minQty, track_stock: true });
  const waiting = pendingEntry(entries, item.id);
  const lastBought = item.last_bought_at ? new Date(item.last_bought_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;

  return (
    <BottomSheet title={name || item.name} onClose={onClose}>
      <div className="item-sheet">
        <div className="item-title">
          <span className="item-sheet__meta">
            <span className="muted">{[locations.find((l) => l.id === locationId)?.name, isHouseholdSpot ? (newSection.trim() || section) : categories.find((c) => c.id === categoryId)?.name].filter(Boolean).join(' · ') || 'Pantry item'}</span>
            {!renaming && <button type="button" className="icon-btn" aria-label="Rename" onClick={() => setRenaming(true)}><Icon name="edit" size={18} /></button>}
          </span>
          {renaming && (
            <label className="ofield on-surface"><span className="vh">Item name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setRenaming(false)}
                onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }} style={{ height: 52, fontSize: 20, fontWeight: 700 }} />
            </label>
          )}
          {(low || waiting) && (
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {low && <span className="pill-tag item-title__low">Running low</span>}
              {waiting && <span className="pill-tag">On your list</span>}
            </span>
          )}
        </div>
        <div className="chips" role="group" aria-label="Location">
          {locations.filter((l) => !l.archived || l.id === locationId).map((l) => (
            <button key={l.id} type="button" className="fchip" aria-pressed={locationId === l.id} onClick={() => setLocationId(l.id)}>
              {locationId === l.id && <Icon name="check" size={18} strokeWidth={2.4} />}{l.name}
            </button>
          ))}
        </div>

        <LevelPicker value={levelOf({ ...item, stock_qty: stockQty, stock_unit: stockUnit, min_qty: minQty })}
          onChange={(l) => { setStockQty(l); setStockUnit('%'); }} />

        {isHouseholdSpot ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="chip-label" id="det-sec">Section</span>
            <div className="chips" role="group" aria-labelledby="det-sec">
              {sectionChoices.map((sname) => {
                const on = !newSection.trim() && section === sname;
                return (
                  <button key={sname} type="button" className="fchip" aria-pressed={on} onClick={() => { setSection(on ? null : sname); setNewSection(''); }}>
                    {on && <Icon name="check" size={18} strokeWidth={2.4} />}{sname}
                  </button>
                );
              })}
            </div>
            <label className="ofield"><span>Or a new section</span>
              <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="e.g. Garden" autoComplete="off" />
            </label>
          </section>
        ) : (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="det-cat">Category</span>
          <div className="chips" role="group" aria-labelledby="det-cat">
            {categories.filter((c) => !c.archived || c.id === categoryId).map((c) => (
              <button key={c.id} type="button" className="fchip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.name}
              </button>
            ))}
          </div>
        </section>
        )}

        <h2 className="section-title" style={{ margin: 0 }}>Expiry</h2>
        <DateField className="ofield on-surface" label="Best before" value={bestBefore} onChange={setBestBefore} />
        <label className="ofield on-surface"><span>Remind me</span>
          <select value={remindDays} onChange={(e) => setRemindDays(Number(e.target.value))} disabled={!bestBefore}>
            {REMIND_OPTIONS.map((d) => <option key={d} value={d}>{d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}</option>)}
          </select>
        </label>

        <h2 className="section-title" style={{ margin: 0 }}>Low stock</h2>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Switch label="Add to list automatically"
            supporting="Goes on your shopping list when you mark it running low"
            checked={autoAdd} onChange={setAutoAdd} />
        </section>

        <div className="mini-cards">
          <Link to={`/pantry/buy/i-${item.id}`} className="card mini-card" style={{ color: 'inherit' }} aria-label="Last paid: see price history">
            <span className="muted">Last paid</span>
            <b>{item.last_price != null ? peso(item.last_price) : item.est_price != null ? `${peso(item.est_price)} est.` : '–'}</b>
            <span className="muted" style={{ fontSize: 12 }}>Price history</span>
          </Link>
          <section className="card mini-card">
            <span className="muted">Last bought</span>
            <b>{lastBought ?? '–'}</b>
            {item.repeat_list && <span className="muted">Back on the list after each trip</span>}
          </section>
        </div>

        {(item.track_stock || item.stock_qty != null) && (
          <button type="button" className="btn text" style={{ alignSelf: 'flex-start', color: 'var(--md-error)', paddingLeft: 0 }} onClick={() => void removeFromPantry()} disabled={busy}>
            Remove from pantry
          </button>
        )}
      </div>

      <div className="item-sheet__save">
        <button type="button" className="btn filled" style={{ flex: 1, minHeight: 52 }} onClick={() => void save()} disabled={busy}>Save</button>
      </div>
    </BottomSheet>
  );
}
