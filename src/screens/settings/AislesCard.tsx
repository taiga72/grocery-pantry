import { useMemo, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useSwitchToAisles } from '../../data/aisleActions';
import { AISLES, hasAisles, planAisles } from '../../data/aisles';
import { useReadyHousehold } from '../../data/HouseholdContext';

/** Offers the switch to store-aisle categories until it has been done. */
export function AislesCard() {
  const { categories, items } = useReadyHousehold();
  const switchToAisles = useSwitchToAisles();
  const snack = useSnackbar();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => planAisles(categories, items), [categories, items]);
  if (hasAisles(categories)) return null;
  const tidy = plan.creates.length === 0; // the aisles exist; only duplicates or old names are left
  const respelled = plan.keeps.filter((k) => k.category.name !== k.aisle.name);

  async function apply() {
    setBusy(true);
    try {
      const { moved } = await switchToAisles();
      setOpen(false);
      snack(`${tidy ? 'Categories merged' : 'Switched to store aisles'} · ${moved} item${moved === 1 ? '' : 's'} moved`);
    } catch (e) {
      snack(e instanceof Error ? `Couldn't finish: ${e.message}` : "Couldn't finish the switch");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card aisles-card" aria-labelledby="aisles-title">
      <h2 id="aisles-title">{tidy ? 'Merge duplicate categories' : 'Switch to store-aisle categories'}</h2>
      <p>
        {tidy
          ? `${[...plan.merges, ...plan.renames].map((m) => m.category.name).join(', ') || 'Some categories'} overlap the store aisles. Merge them so every item sits in one place and Budget adds up per aisle.`
          : '12 groups like Dairy & Eggs, Produce and Condiments & Sauces, the way the store is laid out. Your items move over, and new items pick their category and storage spot by themselves.'}
      </p>
      <button type="button" className="btn dark" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(true)}>See what changes</button>

      {open && (
        <BottomSheet title={tidy ? 'Merge categories' : 'Store-aisle categories'} onClose={() => !busy && setOpen(false)}>
          <div className="aisle-preview">
            {(plan.renames.length > 0 || plan.merges.length > 0 || respelled.length > 0) && (
              <ul className="aisle-preview__changes">
                {respelled.map(({ category, aisle }) => <li key={category.id}><b>{category.name}</b> is renamed <b>{aisle.name}</b></li>)}
                {plan.renames.map(({ category, aisle }) => <li key={category.id}><b>{category.name}</b> becomes <b>{aisle.name}</b></li>)}
                {plan.merges.map(({ category, aisle }) => <li key={category.id}><b>{category.name}</b> joins <b>{aisle.name}</b></li>)}
              </ul>
            )}
            <div className="aisle-preview__grid">
              {AISLES.map((a) => (
                <span key={a.name} className={`aisle-chip avatar--${a.color}`}>
                  {a.name}<b>{plan.counts[a.name] || ''}</b>
                </span>
              ))}
            </div>
            <p className="sheet-note">
              {plan.itemMoves.length} item{plan.itemMoves.length === 1 ? '' : 's'} change category. Household and your own categories stay as they are.
              {plan.unsure.length > 0 && ` ${plan.unsure.length} item${plan.unsure.length === 1 ? '' : 's'} (${plan.unsure.slice(0, 3).map((i) => i.name).join(', ')}${plan.unsure.length > 3 ? '…' : ''}) ${plan.unsure.length === 1 ? 'needs' : 'need'} you to pick, and Pantry will ask.`}
              {' '}Past receipts move too, so Budget shows the new groups.
            </p>
          </div>
          <div className="sheet__actions">
            <button type="button" className="btn text" onClick={() => setOpen(false)} disabled={busy}>Not now</button>
            <button type="button" className="btn filled" onClick={() => void apply()} disabled={busy}>
              {busy ? 'Working…' : <><Icon name="check" size={18} />{tidy ? 'Merge' : 'Switch'}</>}
            </button>
          </div>
        </BottomSheet>
      )}
    </section>
  );
}
