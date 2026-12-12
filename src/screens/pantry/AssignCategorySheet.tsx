import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import type { Category, Item } from '../../data/types';

/**
 * Walks through items without a category one at a time ("3 of 15").
 * Tapping a category saves it and moves on to the next item.
 */
export function AssignCategorySheet({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const { categories, locations, entries } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  // Keep the list as it was when the sheet opened, so saving one doesn't shift the count.
  const [queue, setQueue] = useState<Item[]>(() => items);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const live = categories.filter((c) => !c.archived);
  const householdLoc = new Set(locations.filter((l) => l.kind === 'household').map((l) => l.id));
  const total = queue.length;
  const item = index < total ? queue[index] : null;

  // Household things get household categories first; food gets food first.
  const ordered = (i: Item): Category[] => {
    const first = i.location_id && householdLoc.has(i.location_id) ? 'household' : 'food';
    return [...live.filter((c) => c.kind === first), ...live.filter((c) => c.kind !== first)];
  };

  async function assign(i: Item, c: Category) {
    if (busy) return;
    setBusy(true);
    try {
      await actions.updateItem(i, { category_id: c.id });
      // Waiting list entries for the item count toward the Budget plan by their own category.
      for (const e of entries.filter((e) => e.item_id === i.id && !e.checked_at && !e.category_id)) {
        await actions.updateEntry(e, { category_id: c.id });
      }
      setPicked((p) => ({ ...p, [i.id]: c.id }));
      setIndex((n) => n + 1);
    } catch {
      snack(`Couldn't save ${i.name}. Check your connection.`);
    } finally {
      setBusy(false);
    }
  }

  const done = Object.keys(picked).length;
  const location = item ? locations.find((l) => l.id === item.location_id) : undefined;

  return (
    <BottomSheet title="Pick a category" onClose={onClose}>
      {item ? (
        <div className="assign-step">
          <div className="assign-step__top">
            <span className="assign-step__count" aria-live="polite">{index + 1} of {total}</span>
            <div className="assign-step__bar" aria-hidden="true"><span style={{ width: `${(index / Math.max(total, 1)) * 100}%` }} /></div>
          </div>
          <h3 className="assign-step__name">{item.name}</h3>
          {location && <p className="assign-step__where">In {location.name}</p>}
          <div className="assign-grid" role="group" aria-label={`Category for ${item.name}`}>
            {ordered(item).map((c) => (
              <button key={c.id} type="button" className={`assign-pill avatar--${c.color}`} disabled={busy}
                aria-pressed={picked[item.id] === c.id} onClick={() => void assign(item, c)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="assign-step__nav">
            <button type="button" className="btn text" disabled={index === 0 || busy} onClick={() => setIndex((n) => n - 1)}>
              <Icon name="back" size={18} /> Back
            </button>
            <button type="button" className="btn text" disabled={busy} onClick={() => setIndex((n) => n + 1)}>
              Skip <span className="icon-flip" aria-hidden="true"><Icon name="back" size={18} /></span>
            </button>
          </div>
        </div>
      ) : (
        <div className="assign-done">
          <span className="assign-done__icon" aria-hidden="true"><Icon name="check" size={28} strokeWidth={2.6} /></span>
          <h3>{done === total ? 'All sorted' : `${done} of ${total} sorted`}</h3>
          <p className="sheet-note">
            {done === total ? 'Every item now has a category, so Budget can split your spending.' : 'Skipped items stay on the "needs a category" card for later.'}
          </p>
          <div className="sheet__actions">
            {done < total && <button type="button" className="btn text" onClick={() => { setQueue(queue.filter((i) => !picked[i.id])); setPicked({}); setIndex(0); }}>Go through skipped</button>}
            <button type="button" className="btn filled" onClick={onClose}>Done</button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
