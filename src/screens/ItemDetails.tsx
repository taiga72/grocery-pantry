import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { Switch } from '../components/Switch';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { QtyPicker } from '../components/QtyPicker';
import { isLow, listFor, notificationSettings, pendingEntry } from '../data/pantry';
import type { Item, ListKind } from '../data/types';
import { peso } from '../lib/format';

const REMIND_OPTIONS = [0, 1, 2, 3, 5, 7, 14];

export function ItemDetails() {
  const { id } = useParams();
  const { items } = useReadyHousehold();
  const item = items.find((i) => i.id === id);
  const navigate = useNavigate();
  if (!item) {
    return (
      <div className="screen">
        <header className="small-bar"><button className="icon-btn" aria-label="Back" onClick={() => navigate('/pantry')}><Icon name="back" /></button><h1>Not found</h1></header>
        <div className="scroll"><p className="placeholder">This item was removed.</p></div>
      </div>
    );
  }
  return <ItemForm key={item.id} item={item} />;
}

/** Default household sections, in the Pantry's order. */
const HOUSEHOLD_SECTIONS = ['Cleaning', 'Bathroom', 'Kitchen', 'Laundry'];

function ItemForm({ item }: { item: Item }) {
  const { locations, categories, entries, household, items: allItems } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const navigate = useNavigate();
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
  const [minQty, setMinQty] = useState<number | null>(item.min_qty);
  const [autoAdd, setAutoAdd] = useState(item.auto_add_when_low);
  const [autoList] = useState<ListKind>(listFor(item));
  const [busy, setBusy] = useState(false);

  // Keep the stock in sync when the other phone changes the count.
  useEffect(() => {
    setStockQty(item.stock_qty);
    setStockUnit(item.stock_unit ?? (item.stock_qty == null ? item.unit : null));
  }, [item.stock_qty, item.stock_unit, item.unit]);

  function changeStock(q: { qty: number | null; unit: string | null }) {
    // "Alert when below" follows the stock's unit (500 g → ½ kg).
    if (q.unit !== stockUnit && minQty != null) {
      const from = stockUnit?.toLowerCase();
      const to = q.unit?.toLowerCase();
      if (from === 'kg' && to === 'g') setMinQty(Math.round(minQty * 1000));
      else if (from === 'g' && to === 'kg') setMinQty(minQty / 1000);
      else if (from === 'l' && to === 'ml') setMinQty(Math.round(minQty * 1000));
      else if (from === 'ml' && to === 'l') setMinQty(minQty / 1000);
    }
    setStockQty(q.qty);
    setStockUnit(q.unit);
  }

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
      // Auto-add goes to the chosen list when the item has no repeat list of its own.
      if (added && added.list !== autoList && !item.repeat_list) await actions.updateEntry(added, { list: autoList });
      navigate(-1);
      if (added) snack(`${patch.name} is low, so it's on your list`);
      else if (message) snack(message);
    } catch (e) {
      snack(e instanceof Error ? e.message : "Couldn't save");
      setBusy(false);
    }
  }

  async function usedItUp() {
    await save({ stock_qty: 0, best_before: null }, `${item.name} marked as used up`);
  }

  async function removeFromPantry() {
    setBusy(true);
    try {
      await actions.updateItem(item, { track_stock: false, stock_qty: null, best_before: null });
      navigate(-1);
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
    <div className="screen">
      <header className="small-bar item-bar">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate(-1)}><Icon name="back" /></button>
        <button className="icon-btn" style={{ marginLeft: 'auto' }} aria-label="Rename" onClick={() => setRenaming(true)}><Icon name="edit" size={20} /></button>
      </header>

      <div className="scroll with-actions" style={{ gap: 22 }}>
        <div className="item-title">
          <span className="muted">{[locations.find((l) => l.id === locationId)?.name, isHouseholdSpot ? (newSection.trim() || section) : categories.find((c) => c.id === categoryId)?.name].filter(Boolean).join(' · ') || 'Pantry item'}</span>
          {renaming ? (
            <label className="ofield on-surface"><span className="vh">Item name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setRenaming(false)}
                onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }} style={{ height: 52, fontSize: 20, fontWeight: 700 }} />
            </label>
          ) : (
            <h1>{name}</h1>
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

        <QtyPicker label="In stock" name={item.name} value={{ qty: stockQty, unit: stockUnit }} onChange={changeStock} zeroLabel="Out"
          />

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
        <label className="ofield on-surface"><span>Best before</span>
          <input type="date" value={bestBefore} onChange={(e) => setBestBefore(e.target.value)} />
        </label>
        <label className="ofield on-surface"><span>Remind me</span>
          <select value={remindDays} onChange={(e) => setRemindDays(Number(e.target.value))} disabled={!bestBefore}>
            {REMIND_OPTIONS.map((d) => <option key={d} value={d}>{d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}</option>)}
          </select>
        </label>

        <h2 className="section-title" style={{ margin: 0 }}>Low stock</h2>
        <QtyPicker label="Alert when below" name={item.name} value={{ qty: minQty, unit: stockUnit }} onChange={(q) => setMinQty(q.qty)}
          lockUnit emptyText="Not set" clearLabel="Off" />
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Switch label="Add to list automatically"
            supporting="Goes on your shopping list when it runs low"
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

      <div className="bottom-actions">
        <button type="button" className="btn outlined" style={{ minHeight: 48 }} onClick={() => void usedItUp()} disabled={busy}>Used it up</button>
        <button type="button" className="btn filled" style={{ flex: 1, minHeight: 48 }} onClick={() => void save()} disabled={busy}>Save</button>
      </div>
    </div>
  );
}
