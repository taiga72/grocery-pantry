import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { changeTripDate, deleteTrip, useTrip } from '../../data/history';
import { localDay } from '../../data/receipts';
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
  const navigate = useNavigate();

  if (state.status !== 'ready' || !state.data) {
    return (
      <div className="screen">
        <SubScreenBar title="Trip" />
        <div className="scroll">
          {state.status === 'loading' && <p className="placeholder" aria-busy="true">Loading…</p>}
          {state.status === 'error' && <p className="error-text" role="alert">{state.error}</p>}
          {state.status === 'ready' && <p className="placeholder">This trip wasn't found.</p>}
        </div>
      </div>
    );
  }

  const t = state.data;
  const r = t.receipt;
  const total = Number(r?.total ?? t.trip.total ?? 0);
  // Group by category, then tags (Snack, Processed meat...), in category order.
  const groups = new Map<string, ReceiptLine[]>();
  const order = (l: ReceiptLine) => {
    const c = categories.find((x) => x.id === l.category_id);
    return c ? c.name : l.tag ?? 'Other';
  };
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

  const meta = [r?.store ?? t.trip.store, r?.branch, r?.purchased_on ? shortDate(r.purchased_on) : tripDate(t.trip.completed_at!)].filter(Boolean).join(' · ');

  return (
    <div className="screen">
      <SubScreenBar title={tripDate(t.trip.completed_at!)} />
      <div className="scroll" style={{ gap: 12 }}>
        <section className="receipt-head">
          <span className="meta">{meta}</span>
          <span className="amount">{t.fromReceipt ? pesoExact(total) : peso(total)}</span>
          <span className="meta">{tripSub(t)}</span>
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
        {sorted.map(([name, lines]) => (
          <section key={name} aria-label={name} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 className="section-title">{name} · {peso(Math.round(lines.reduce((s, l) => s + Number(l.line_total ?? 0), 0)))}</h2>
            <div className="white-card">
              {lines.map((l) => (
                <div key={l.id} className="tline">
                  <span>
                    {l.name}
                    {l.raw_text && <small>{l.raw_text}</small>}
                  </span>
                  <b>{l.line_total == null ? '' : t.fromReceipt ? pesoExact(Number(l.line_total)) : peso(Number(l.line_total))}</b>
                </div>
              ))}
            </div>
          </section>
        ))}
        <button type="button" className="btn text danger" style={{ alignSelf: 'center', marginTop: 8 }} onClick={() => setConfirming(true)}>Delete trip</button>
      </div>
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
