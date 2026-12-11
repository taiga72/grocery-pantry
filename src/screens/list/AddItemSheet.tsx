import { useMemo, useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { Switch } from '../../components/Switch';
import { useActions } from '../../data/actions';
import { smartDefaults } from '../../data/aisles';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { LIST_LABELS, type ListEntry, type ListKind } from '../../data/types';
import { qtyLabel } from '../../lib/format';
import { bestMatches } from '../../lib/match';
import { parseQty, qtyText, addQty, scalePrice } from '../../lib/qty';

const LIST_PHRASE: Record<ListKind, string> = { weekly: "this week's list", biweekly: 'the Every 2 weeks list' };

export function AddItemSheet({ list, initialName = '', onClose }: { list: ListKind; initialName?: string; onClose: () => void }) {
  const { entries, items, categories, locations } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();

  const [name, setName] = useState(initialName);
  const [qtyInput, setQtyInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [repeatChoice, setRepeat] = useState<boolean | null>(null);
  const [remindChoice, setRemindLow] = useState<boolean | null>(null);
  const [dismissedDupId, setDismissedDupId] = useState<string | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleCats = categories.filter((c) => !c.archived);
  const qty = parseQty(qtyInput);
  const price = priceInput.trim() ? Number(priceInput.replace(/[₱,\s]/g, '')) : null;
  const priceValid = price == null || (Number.isFinite(price) && price >= 0);

  // Duplicate check across both lists (unchecked first so the active entry wins).
  const dup = useMemo<ListEntry | null>(() => {
    if (name.trim().length < 3) return null;
    const pool = [...entries].sort((a, b) => Number(!!a.checked_at) - Number(!!b.checked_at));
    return bestMatches(name, pool, (e) => e.name)[0] ?? null;
  }, [name, entries]);
  const showDup = dup && dup.id !== dismissedDupId ? dup : null;

  // Known item (catalog/pantry) with the same name: reuse its category and defaults.
  const known = useMemo(() => {
    if (name.trim().length < 3) return null;
    return bestMatches(name, items.filter((i) => !i.archived), (i) => i.name, 0.99)[0] ?? null;
  }, [name, items]);
  // Its usual price, scaled when a different amount is typed ("1 kg" at ₱320 → "500 g" at ₱160).
  const suggestedPrice = (() => {
    if (!known || known.est_price == null) return null;
    if (!qtyInput.trim()) return known.est_price;
    return scalePrice(Number(known.est_price), { qty: known.default_qty ?? 1, unit: known.unit }, qty);
  })();
  const repeat = repeatChoice ?? known?.repeat_list === list;
  const remindLow = remindChoice ?? !!known?.notify_low;
  const guess = useMemo(() => (name.trim().length < 3 ? null : smartDefaults(name, categories, locations)), [name, categories, locations]);
  const effectiveCategory = categoryTouched ? categoryId : (known?.category_id ?? showDup?.category_id ?? guess?.category?.id ?? categoryId);

  const mergeLabel = (() => {
    if (!showDup) return '';
    const extra = qtyInput.trim() ? qty : showDup.qty != null ? { qty: showDup.qty, unit: showDup.unit } : null;
    if (!extra) return 'Merge';
    const ok = addQty({ qty: showDup.qty, unit: showDup.unit }, extra);
    return ok ? `Merge (+${qtyText(extra)})` : 'Merge';
  })();

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function merge() {
    if (!showDup) return;
    const extra = qtyInput.trim() ? qty : { qty: showDup.qty, unit: showDup.unit };
    void run(async () => {
      const before = await actions.mergeInto(showDup, extra, price);
      onClose();
      snack(`Merged into ${showDup.name}`, {
        action: { label: 'Undo', onClick: () => void actions.updateEntry({ ...showDup }, before).catch(() => snack("Couldn't undo")) },
      });
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !priceValid) return;
    void run(async () => {
      const entry = await actions.addEntry({
        list,
        name: tidy(name),
        categoryId: effectiveCategory,
        qty: qtyInput.trim() ? qty : { qty: known?.default_qty ?? null, unit: known?.unit ?? null },
        estPrice: price ?? suggestedPrice,
        repeat,
        remindLow,
        itemId: known?.id ?? null,
        locationId: guess?.location?.id ?? null,
      });
      onClose();
      snack(`Added ${entry.name}`, {
        action: { label: 'Undo', onClick: () => void actions.removeEntry(entry).catch(() => snack("Couldn't undo")) },
      });
    });
  }

  async function createCategory() {
    const n = newCat?.trim();
    if (!n) return setNewCat(null);
    await run(async () => {
      const c = await actions.addCategory(n);
      setCategoryId(c.id);
      setCategoryTouched(true);
      setNewCat(null);
    });
  }

  return (
    <BottomSheet title="Add item" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <label className="ofield">
          <span>Item</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="sentences" required />
        </label>

        {showDup && (
          <div className="dup" role="alert">
            <span className="dup__head">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v5M12 16.5v.5M12 3a9 9 0 100 18 9 9 0 000-18z" /></svg>
              <span>
                <strong style={{ fontWeight: 500 }}>
                  {showDup.checked_at ? 'Already in the cart on ' : 'Already on '}
                  {showDup.list === list ? LIST_PHRASE[list] : LIST_PHRASE[showDup.list]}:
                </strong>{' '}
                {showDup.name}{qtyLabel(showDup) ? `, ${qtyLabel(showDup)}` : ''}
              </span>
            </span>
            <span className="dup__actions">
              <button type="button" className="btn warn" onClick={merge} disabled={busy}>{mergeLabel}</button>
              <button type="button" className="btn warn-outline" onClick={() => setDismissedDupId(showDup.id)} disabled={busy}>Add separately</button>
            </span>
          </div>
        )}

        <div className="field-row">
          <label className="ofield">
            <span>Quantity</span>
            <input value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} placeholder={known?.default_qty != null ? qtyText({ qty: known.default_qty, unit: known.unit }) : '1 kg'} autoComplete="off" />
          </label>
          <label className="ofield">
            <span>Est. price (₱)</span>
            <input value={priceInput} onChange={(e) => setPriceInput(e.target.value)} inputMode="decimal" autoComplete="off"
              placeholder={suggestedPrice != null ? String(suggestedPrice) : ''} aria-invalid={!priceValid} />
          </label>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="chip-label" id="cat-label">Category</span>
          <div className="chips" role="group" aria-labelledby="cat-label">
            {visibleCats.map((c) => {
              const on = effectiveCategory === c.id;
              return (
                <button key={c.id} type="button" className="fchip" aria-pressed={on}
                  onClick={() => { setCategoryTouched(true); setCategoryId(on ? null : c.id); }}>
                  {on && <Icon name="check" size={18} strokeWidth={2.4} />}
                  {c.name}
                </button>
              );
            })}
            {newCat == null ? (
              <button type="button" className="fchip" onClick={() => setNewCat('')}><Icon name="plus" size={18} />New</button>
            ) : (
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%' }}>
                <label className="ofield">
                  <span>New category</span>
                  <input autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void createCategory(); } }} />
                </label>
                <button type="button" className="btn tonal" onClick={() => void createCategory()} disabled={busy}>Save</button>
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <Switch label={list === 'weekly' ? 'Repeat every week' : 'Repeat every 2 weeks'} supporting="Adds it back after each trip"
            checked={repeat} onChange={setRepeat} />
          <Switch label="Remind me when it runs low" supporting="Notifies you from the pantry count"
            checked={remindLow} onChange={setRemindLow} />
        </div>

        {error && <p className="error-text" role="alert">{error}</p>}
        <p className="vh" aria-live="polite">Adding to {LIST_LABELS[list]}</p>
        <div className="sheet__actions">
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn filled" disabled={busy || !name.trim() || !priceValid}>Add</button>
        </div>
      </form>
    </BottomSheet>
  );
}

/** "chicken breast" → "Chicken breast" */
function tidy(s: string) {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
