import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { Switch } from '../components/Switch';
import { useActions } from '../data/actions';
import { useReadyHousehold } from '../data/HouseholdContext';
import { isLow, listFor, notificationSettings, pendingEntry, stockStep } from '../data/pantry';
import { LIST_LABELS, type Item, type ListKind } from '../data/types';
import { formatQty, peso } from '../lib/format';
import { parseQty, qtyText } from '../lib/qty';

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

function ItemForm({ item }: { item: Item }) {
  const { locations, categories, entries, household } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const navigate = useNavigate();
  const defaultRemind = notificationSettings(household).expiryDaysBefore;

  const [name, setName] = useState(item.name);
  const [renaming, setRenaming] = useState(false);
  const [stockQty, setStockQty] = useState<number | null>(item.stock_qty);
  const initialUnit = item.stock_unit ?? (item.stock_qty == null ? item.unit : null);
  const [stockUnit, setStockUnit] = useState<string | null>(initialUnit);
  const [stockInput, setStockInput] = useState(fmtStock(item.stock_qty, initialUnit));
  const [locationId, setLocationId] = useState(item.location_id);
  const [categoryId, setCategoryId] = useState(item.category_id);
  const [bestBefore, setBestBefore] = useState(item.best_before ?? '');
  const [remindDays, setRemindDays] = useState<number>(item.remind_days_before ?? defaultRemind);
  const [minInput, setMinInput] = useState(item.min_qty != null ? fmtStock(item.min_qty, initialUnit) : '');
  const [autoAdd, setAutoAdd] = useState(item.auto_add_when_low);
  const [autoList, setAutoList] = useState<ListKind>(listFor(item));
  const [busy, setBusy] = useState(false);

  // Keep the stock field in sync when the other phone changes the count.
  useEffect(() => {
    setStockQty(item.stock_qty);
    setStockInput(fmtStock(item.stock_qty, item.stock_unit ?? (item.stock_qty == null ? item.unit : null)));
  }, [item.stock_qty, item.stock_unit, item.unit]);

  const step = stockStep(stockUnit);
  function bump(dir: 1 | -1) {
    const next = Math.max(0, Math.round(((stockQty ?? 0) + dir * step) * 1000) / 1000);
    setStockQty(next);
    setStockInput(fmtStock(next, stockUnit));
  }
  function typedStock(v: string) {
    setStockInput(v);
    const q = parseQty(v);
    setStockQty(q.qty);
    if (q.qty != null && q.unit && !/^left$/i.test(q.unit)) setStockUnit(q.unit);
  }

  function buildPatch(overrides: Partial<Item> = {}): Partial<Item> {
    const min = parseQty(minInput).qty;
    return {
      name: name.trim() || item.name,
      stock_qty: stockQty,
      stock_unit: stockUnit,
      stock_note: null,
      track_stock: true,
      location_id: locationId,
      category_id: categoryId,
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
      if (added) snack(`${patch.name} is low, so it's on the ${LIST_LABELS[item.repeat_list ?? autoList]} list`);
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

  const low = isLow({ ...item, stock_qty: stockQty, min_qty: parseQty(minInput).qty, track_stock: true });
  const waiting = pendingEntry(entries, item.id);
  const lastBought = item.last_bought_at ? new Date(item.last_bought_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
  const priceLine = [
    item.last_price != null ? `${peso(item.last_price)}` : item.est_price != null ? `${peso(item.est_price)} est.` : null,
    item.repeat_list ? (item.repeat_list === 'weekly' ? 'every week' : 'every 2 weeks') : null,
    lastBought ? `last bought ${lastBought}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="screen">
      <header className="small-bar">
        <button className="icon-btn" aria-label="Back" onClick={() => navigate(-1)}><Icon name="back" /></button>
        {renaming ? (
          <label className="ofield on-surface" style={{ marginRight: 8 }}><span className="vh">Item name</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setRenaming(false)}
              onKeyDown={(e) => { if (e.key === 'Enter') setRenaming(false); }} style={{ height: 48 }} />
          </label>
        ) : (
          <>
            <h1>{name}</h1>
            <button className="icon-btn" aria-label="Rename" onClick={() => setRenaming(true)}><Icon name="edit" size={20} /></button>
          </>
        )}
      </header>

      <div className="scroll" style={{ gap: 22, paddingBottom: 'calc(110px + var(--safe-bottom))' }}>
        <div className="chips" role="group" aria-label="Location">
          {locations.filter((l) => !l.archived || l.id === locationId).map((l) => (
            <button key={l.id} type="button" className="fchip" aria-pressed={locationId === l.id} onClick={() => setLocationId(l.id)}>
              {locationId === l.id && <Icon name="check" size={18} strokeWidth={2.4} />}{l.name}
            </button>
          ))}
        </div>

        <div className="stock-card">
          <label style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 }}>
            <span className="muted" style={{ fontSize: 14 }}>In stock {low && <span className="chip low" style={{ marginLeft: 4 }}>Low</span>}</span>
            <input value={stockInput} onChange={(e) => typedStock(e.target.value)} placeholder="Not counted" inputMode="text" aria-describedby="stock-help" />
          </label>
          <span style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="step-btn" aria-label={`Decrease by ${formatQty(step)}`} onClick={() => bump(-1)} disabled={!stockQty}><Icon name="minus" size={20} /></button>
            <button type="button" className="step-btn" aria-label={`Increase by ${formatQty(step)}`} onClick={() => bump(1)}><Icon name="plus" size={20} /></button>
          </span>
        </div>
        <span id="stock-help" className="vh">Type an amount like 2 tubs or 300 g, or use the buttons.</span>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="det-cat">Category</span>
          <div className="chips" role="group" aria-labelledby="det-cat">
            {categories.filter((c) => !c.archived || c.id === categoryId).map((c) => (
              <button key={c.id} type="button" className="fchip" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                {categoryId === c.id && <Icon name="check" size={18} strokeWidth={2.4} />}{c.kind === 'household' ? c.name : `Food · ${c.name}`}
              </button>
            ))}
          </div>
        </section>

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
        <label className="ofield on-surface"><span>Alert when below</span>
          <input value={minInput} onChange={(e) => setMinInput(e.target.value)} placeholder={stockUnit ? `1 ${stockUnit}` : '1'} inputMode="decimal" />
        </label>
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Switch label="Add to list automatically"
            supporting={`Goes on the ${LIST_LABELS[item.repeat_list ?? autoList]} list when low`}
            checked={autoAdd} onChange={setAutoAdd} />
          {autoAdd && !item.repeat_list && (
            <div className="segmented" role="group" aria-label="Which list">
              {(Object.keys(LIST_LABELS) as ListKind[]).map((k) => (
                <button key={k} type="button" aria-pressed={autoList === k} onClick={() => setAutoList(k)}>{LIST_LABELS[k]}</button>
              ))}
            </div>
          )}
        </section>

        <section className="card" style={{ borderRadius: 16, gap: 4 }}>
          <span className="muted" style={{ fontSize: 14 }}>Last bought</span>
          <span style={{ fontSize: 16 }}>{priceLine || 'Not bought through the app yet'}</span>
          {waiting && <span className="muted" style={{ fontSize: 14 }}>On the {LIST_LABELS[waiting.list]} list now</span>}
        </section>

        {(item.track_stock || item.stock_qty != null) && (
          <button type="button" className="btn text" style={{ alignSelf: 'flex-start', color: 'var(--md-error)', paddingLeft: 0 }} onClick={() => void removeFromPantry()} disabled={busy}>
            Remove from pantry
          </button>
        )}
      </div>

      <div className="bottom-actions">
        <button type="button" className="btn outlined" style={{ minHeight: 48, color: 'var(--md-on-surface)' }} onClick={() => void usedItUp()} disabled={busy}>Used it up</button>
        <button type="button" className="btn filled" style={{ flex: 1, minHeight: 48 }} onClick={() => void save()} disabled={busy}>Save</button>
      </div>
    </div>
  );
}

function fmtStock(qty: number | null, unit: string | null): string {
  if (qty == null) return '';
  return qtyText({ qty, unit });
}
