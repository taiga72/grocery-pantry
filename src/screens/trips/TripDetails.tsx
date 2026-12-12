import { useMemo, useState } from 'react';
import { SkeletonCard, SkeletonGroup, SkeletonHeading, SkeletonRows } from '../../components/Skeleton';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { changeTripDate, deleteTrip, useTrip } from '../../data/history';
import { localDay, matchSavedLine, placeForNew } from '../../data/receipts';
import { useScanActions } from '../../data/scanActions';
import { spendGroup } from '../../data/budget';
import { nameKey } from '../../data/aisles';
import type { ReceiptLine } from '../../data/types';
import { peso, pesoExact, shortDate } from '../../lib/format';
import { tripDate, tripSub } from './Trips';

export function TripDetails() {
  const { id = '' } = useParams();
  const { categories } = useReadyHousehold();
  const state = useTrip(id);
  const snack = useSnackbar();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const unlinked = useMemo(() => (state.status === 'ready' && state.data?.fromReceipt ? notInPantry(state.data.lines) : []), [state]);

  if (state.status !== 'ready' || !state.data) {
    return (
      <div className="screen">
        <SubScreenBar title="Trip" />
        <div className="scroll">
          {state.status === 'loading' && (
            <SkeletonGroup label="Loading trip">
              <SkeletonCard />
              <SkeletonHeading />
              <SkeletonRows rows={4} avatar={false} />
            </SkeletonGroup>
          )}
          {state.status === 'error' && <p className="error-text" role="alert">{state.error}</p>}
          {state.status === 'ready' && <p className="placeholder">This trip wasn't found.</p>}
        </div>
      </div>
    );
  }

  const t = state.data;
  const r = t.receipt;
  const total = Number(r?.total ?? t.trip.total ?? 0);
  // Same groups as Budget: category, else the aisle its receipt tag belongs to; in category order.
  const groups = new Map<string, ReceiptLine[]>();
  const order = (l: ReceiptLine) => spendGroup(l.category_id, l.tag, categories)[1];
  for (const l of t.lines) groups.set(order(l), [...(groups.get(order(l)) ?? []), l]);
  const sorted = [...groups].sort((a, b) => {
    const ia = categories.findIndex((c) => c.name === a[0]);
    const ib = categories.findIndex((c) => c.name === b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  async function setDay(day: string) {
    if (!day || day === r?.purchased_on) return;
    setBusy(true);
    setError(null);
    try {
      await changeTripDate(t, day);
      snack(`Date changed to ${shortDate(day)}.`);
      state.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteTrip(t.trip.id);
      navigate('/trips', { replace: true });
      snack('Trip deleted.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      setConfirming(false);
    }
  }

  // The title already has the date, and tripSub repeats the store, so the top line is just where.
  const meta = [r?.store ?? t.trip.store, r?.branch].filter(Boolean).join(' · ');

  return (
    <div className="screen">
      <SubScreenBar title={tripDate(t.trip.completed_at!)} />
      <div className="scroll" style={{ gap: 12 }}>
        <section className="receipt-head">
          <span className="meta">{meta}</span>
          <span className="amount">{t.fromReceipt ? pesoExact(total) : peso(total)}</span>
          <span className="meta">{tripSub(t, !meta)}</span>
          {t.fromReceipt && r && (
            <label className="date-fix">
              <span>Receipt date</span>
              <input type="date" value={r.purchased_on ?? ''} disabled={busy} max={localDay(new Date())} onChange={(e) => void setDay(e.target.value)} />
            </label>
          )}
          {error && <p className="error-text" role="alert">{error}</p>}
        </section>
        {!t.fromReceipt && (
          <section className="card">
            <span style={{ fontSize: 14, lineHeight: 1.4 }}>
              {t.lines.length ? 'These are the items you checked off, at your list prices.' : 'No items were saved for this trip.'} Scan the receipt to get the real prices and price changes.
            </span>
            <Link className="btn tonal" to={`/scan?mode=receipt&trip=${t.trip.id}`} style={{ alignSelf: 'flex-start' }}>Scan receipt</Link>
          </section>
        )}
        {unlinked.length > 0 && (
          <section className="card" aria-label="Not in your pantry">
            <span style={{ fontSize: 14, lineHeight: 1.4 }}>
              {unlinked.length === 1 ? '1 item' : `${unlinked.length} items`} from this receipt {unlinked.length === 1 ? "isn't" : "aren't"} in your pantry. They were saved for spending only.
            </span>
            <button type="button" className="btn tonal" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}><Icon name="pantry" size={18} />Add to pantry</button>
          </section>
        )}
        {sorted.map(([name, lines]) => (
          <section key={name} aria-label={name} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 className="section-title">{name} · {peso(Math.round(lines.reduce((s, l) => s + Number(l.line_total ?? 0), 0)))}</h2>
            <div className="white-card">
              {lines.map((l) => (
                <div key={l.id} className="tline">
                  <span>
                    {l.name}
                    {l.raw_text && nameKey(l.raw_text) !== nameKey(l.name ?? '') && <small>{l.raw_text}</small>}
                  </span>
                  <b>{l.line_total == null ? '' : t.fromReceipt ? pesoExact(Number(l.line_total)) : peso(Number(l.line_total))}</b>
                </div>
              ))}
            </div>
          </section>
        ))}
        <button type="button" className="btn text danger" style={{ alignSelf: 'center', marginTop: 8 }} onClick={() => setConfirming(true)}>Delete trip</button>
      </div>
      {adding && t.receipt && (
        <AddToPantrySheet lines={unlinked} purchasedOn={t.receipt.purchased_on} store={t.receipt.store} onClose={() => setAdding(false)}
          onDone={(n) => { setAdding(false); snack(`${n} added to your pantry.`); state.reload(); }} />
      )}
      {confirming && (
        <BottomSheet title="Delete this trip?" onClose={() => setConfirming(false)}>
          <p className="sheet-note">
            This removes the trip{t.fromReceipt ? ', its receipt and the prices it recorded' : ''}. Your pantry stock and list stay as they are.
          </p>
          <div className="sheet__actions">
            <button type="button" className="btn text" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn filled danger" onClick={() => void remove()} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

/** Receipt lines that never went into the pantry: no item linked, not a discount or a fee. */
export function notInPantry(lines: ReceiptLine[]): ReceiptLine[] {
  return lines.filter((l) => !l.item_id && l.tag !== 'Discount' && Number(l.line_total ?? 0) > 0 && (l.name ?? '').trim());
}

const NOT_FOOD_OR_STUFF = /\b(bag|bags fee|fee|charge|service|deposit)\b/i;

function AddToPantrySheet({ lines, purchasedOn, store, onClose, onDone }: {
  lines: ReceiptLine[]; purchasedOn: string | null; store: string | null; onClose: () => void; onDone: (n: number) => void;
}) {
  const scan = useScanActions();
  const { items, categories, locations } = useReadyHousehold();
  const target = (l: ReceiptLine) => {
    const match = matchSavedLine(l.name ?? '', items);
    if (match) return `Adds to ${match.name}`;
    const group = categories.find((c) => c.id === l.category_id)?.name ?? null;
    const loc = locations.find((x) => x.id === placeForNew({ storage: null, food_group: group, tag: l.tag, weight_kg: l.weight_kg, name: l.name ?? undefined }, categories, locations).location_id);
    return loc ? `New · ${loc.name}` : 'New';
  };
  const [picked, setPicked] = useState(() => new Set(lines.filter((l) => !NOT_FOOD_OR_STUFF.test(l.name ?? '')).map((l) => l.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const n = await scan.addLinesToPantry(lines.filter((l) => picked.has(l.id)), purchasedOn, store);
      onDone(n);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Add to pantry" onClose={onClose}>
      <p className="sheet-note">They go in with the amounts on the receipt. Untick anything you've already finished.</p>
      <div className="pick-list" role="group" aria-label="Items" style={{ maxHeight: 320 }}>
        {lines.map((l) => (
          <button key={l.id} type="button" aria-pressed={picked.has(l.id)} onClick={() => toggle(l.id)}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{l.name}<small>{picked.has(l.id) ? target(l) : 'Skip'}</small></span>
            {picked.has(l.id) && <Icon name="check" size={18} />}
          </button>
        ))}
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="button" className="btn filled" onClick={() => void add()} disabled={busy || !picked.size}>{busy ? 'Adding…' : `Add ${picked.size}`}</button>
      </div>
    </BottomSheet>
  );
}
