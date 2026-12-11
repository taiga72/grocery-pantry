import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { LIST_LABELS, type ListKind } from '../../data/types';
import { peso } from '../../lib/format';

export function FinishTripSheet({ list, onClose }: { list: ListKind; onClose: () => void }) {
  const { entries, items } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checked = entries.filter((e) => e.list === list && e.checked_at);
  const repeatIds = new Set(items.filter((i) => i.repeat_list === list).map((i) => i.id));
  const repeating = checked.filter((e) => e.item_id && repeatIds.has(e.item_id)).length;
  const total = checked.reduce((s, e) => s + (e.est_price ?? 0), 0);
  const left = entries.filter((e) => e.list === list && !e.checked_at).length;

  async function finish() {
    setBusy(true);
    try {
      const r = await actions.finishTrip(list);
      onClose();
      snack(`Trip done. ${r.repeating} repeating item${r.repeating === 1 ? '' : 's'} back on the list.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={`Finish ${LIST_LABELS[list].toLowerCase()} trip?`} onClose={onClose}>
      <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--md-on-surface-variant)' }}>
        You checked off {checked.length} item{checked.length === 1 ? '' : 's'} (about {peso(total)}).
        {repeating > 0 && ` ${repeating} repeat every ${list === 'weekly' ? 'week' : '2 weeks'} and go back on the list unchecked.`}
        {checked.length - repeating > 0 && ` ${checked.length - repeating} one-off item${checked.length - repeating === 1 ? '' : 's'} come${checked.length - repeating === 1 ? 's' : ''} off the list.`}
        {' Everything you bought is added to the pantry count.'}
        {left > 0 && ` ${left} unchecked item${left === 1 ? ' stays' : 's stay'} for next time.`}
      </p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Cancel</button>
        <button type="button" className="btn filled" onClick={() => void finish()} disabled={busy || !checked.length}>Finish trip</button>
      </div>
    </BottomSheet>
  );
}
