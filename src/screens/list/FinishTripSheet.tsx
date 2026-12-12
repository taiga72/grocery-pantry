import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import type { ListKind } from '../../data/types';
import { peso } from '../../lib/format';

/** Finishes one shopping trip for everything checked off (older Weekly / Every 2 weeks entries fold into the same trip). */
export function FinishTripSheet({ onClose }: { onClose: () => void }) {
  const { entries, items } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checked = entries.filter((e) => e.checked_at);
  const repeating = checked.filter((e) => e.item_id && items.some((i) => i.id === e.item_id && i.repeat_list === e.list)).length;
  const total = checked.reduce((s, e) => s + (e.est_price ?? 0), 0);
  const left = entries.filter((e) => !e.checked_at).length;

  async function finish() {
    setBusy(true);
    try {
      let tripId: string | null = null;
      let back = 0;
      const lists: ListKind[] = ['weekly', 'biweekly'];
      for (const l of lists) {
        if (!checked.some((e) => e.list === l)) continue;
        const r = await actions.finishTrip(l, tripId ? { tripId } : {});
        tripId = tripId ?? r.tripId;
        back += r.repeating;
      }
      onClose();
      snack(back ? `Trip done. ${back} item${back === 1 ? '' : 's'} back on the list.` : 'Trip done.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Finish this trip?" onClose={onClose}>
      <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--md-on-surface-variant)' }}>
        You checked off {checked.length} item{checked.length === 1 ? '' : 's'} (about {peso(total)}).
        {repeating > 0 && ` ${repeating} go${repeating === 1 ? 'es' : ''} back on the list unchecked for next time.`}
        {checked.length - repeating > 0 && ` ${checked.length - repeating} come${checked.length - repeating === 1 ? 's' : ''} off the list.`}
        {' Everything you bought is added to the pantry count.'}
        {left > 0 && ` ${left} unchecked item${left === 1 ? ' stays' : 's stay'} on the list.`}
      </p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Cancel</button>
        <button type="button" className="btn filled" onClick={() => void finish()} disabled={busy || !checked.length}>Finish trip</button>
      </div>
    </BottomSheet>
  );
}
