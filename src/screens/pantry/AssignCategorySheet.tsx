import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import type { Category, Item } from '../../data/types';

/** Lists items without a category; one tap on a category saves it and the item drops off the list. */
export function AssignCategorySheet({ items, onClose }: { items: Item[]; onClose: () => void }) {
  const { categories, locations, entries } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [busy, setBusy] = useState<string | null>(null);
  const live = categories.filter((c) => !c.archived);
  const householdLoc = new Set(locations.filter((l) => l.kind === 'household').map((l) => l.id));

  // Household things first get household categories first; food gets food first.
  const ordered = (i: Item): Category[] => {
    const first = i.location_id && householdLoc.has(i.location_id) ? 'household' : 'food';
    return [...live.filter((c) => c.kind === first), ...live.filter((c) => c.kind !== first)];
  };

  async function assign(i: Item, c: Category) {
    setBusy(i.id);
    try {
      await actions.updateItem(i, { category_id: c.id });
      // Waiting list entries for the item count toward the Budget plan by their own category.
      for (const e of entries.filter((e) => e.item_id === i.id && !e.checked_at && !e.category_id)) {
        await actions.updateEntry(e, { category_id: c.id });
      }
      snack(`${i.name} → ${c.name}`, { action: { label: 'Undo', onClick: () => void actions.updateItem({ ...i, category_id: c.id }, { category_id: i.category_id }) } });
    } catch {
      snack(`Couldn't save ${i.name}. Check your connection.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <BottomSheet title="Pick a category" onClose={onClose}>
      <p className="sheet-note">So Budget knows where the money goes. Tap one for each item.</p>
      <div className="assign-list">
        {items.map((i) => (
          <section key={i.id} className="assign-row" aria-label={i.name}>
            <span className="assign-row__name">{i.name}</span>
            <div className="chips">
              {ordered(i).map((c) => (
                <button key={c.id} type="button" className="fchip" disabled={busy === i.id} onClick={() => void assign(i, c)}>
                  {c.kind === 'household' ? c.name : `Food · ${c.name}`}
                </button>
              ))}
            </div>
          </section>
        ))}
        {items.length === 0 && <p className="placeholder">All done. Every item has a category.</p>}
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn filled" onClick={onClose}>Done</button>
      </div>
    </BottomSheet>
  );
}
