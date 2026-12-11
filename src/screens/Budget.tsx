import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BottomSheet } from '../components/BottomSheet';
import { Icon } from '../components/Icon';
import { useSnackbar } from '../components/Snackbar';
import { useActions } from '../data/actions';
import {
  categoryRows,
  linesIn,
  periodRange,
  plannedFor,
  previousMonth,
  priceMoves,
  snackSpend,
  useSpendingData,
  type Period,
  type SnackSpend,
} from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { peso, shortDate } from '../lib/format';

export function Budget() {
  const { household, entries, categories, items } = useReadyHousehold();
  const [period, setPeriod] = useState<Period>('month');
  const [limitOpen, setLimitOpen] = useState(false);
  const spending = useSpendingData();
  const range = periodRange(period);
  const month = periodRange('month');
  const plan = plannedFor(period, range, entries, household);
  const data = spending.data;

  const now = useMemo(() => (data ? linesIn(data, range) : { receipts: [], lines: [] }), [data, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const spent = Math.round(now.receipts.reduce((s, r) => s + Number(r.total ?? 0), 0));
  const trips = new Set(now.receipts.map((r) => r.trip_id ?? r.id)).size;
  const rows = categoryRows(period, range, entries, categories, household, now.lines, items);
  const moves = data ? priceMoves(data.history, items) : [];

  // Snacks: this period, or last month while this one has none yet.
  const snacks: SnackSpend | null = useMemo(() => {
    if (!data) return null;
    const cur = snackSpend(data.receipts, data.lines, range);
    if (cur.total > 0 || period === 'week') return cur;
    const last = snackSpend(data.receipts, data.lines, previousMonth());
    return last.total > 0 ? last : cur;
  }, [data, range.from, period]); // eslint-disable-line react-hooks/exhaustive-deps
  const limitMonthly = Number(household.settings?.snack_limit ?? 0) || null;
  const limit = limitMonthly ? Math.round(limitMonthly * range.monthShare) : null;

  const plannedPct = plan.budget > 0 ? Math.min(100, (Math.min(plan.planned, plan.budget) / Math.max(plan.planned, plan.budget)) * 100) : 0;
  const recent = now.receipts.length ? now.receipts : (data?.receipts ?? []);

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}><h1>Budget</h1></header>
      <div className="scroll" style={{ gap: 16 }}>
        <div className="segmented" role="group" aria-label="Period">
          <button aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>{period === 'week' && <Icon name="check" size={18} />}Week</button>
          <button aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>{period === 'month' && <Icon name="check" size={18} />}{month.label}</button>
        </div>

        <section className="card budget-head" aria-label="Plan">
          <span className="muted" style={{ fontSize: 14 }}>Planned {period === 'week' ? 'this week' : 'this month'} · food + household</span>
          <span className="budget-head__amount">{peso(plan.planned)}</span>
          <span className="budget-bar" role="img" aria-label={`${peso(plan.planned)} planned of ${peso(plan.budget)}`}>
            <span style={{ width: `${plannedPct}%` }} />
            {plan.over > 0 && <span className="over" style={{ width: `${100 - plannedPct}%` }} />}
          </span>
          <span className="budget-head__foot">
            <span className="muted">Budget {peso(plan.budget)}</span>
            <span className={`pill ${plan.over > 0 ? 'pill--over' : 'pill--ok'}`}>{plan.over > 0 ? `${peso(plan.over)} over` : `${peso(-plan.over)} left`}</span>
          </span>
          <span className="budget-head__spent">
            {data ? (
              <>Spent so far <b>{peso(spent)}</b> · {trips ? `${trips} trip${trips === 1 ? '' : 's'}` : 'no trips yet'}</>
            ) : spending.error ? (
              <span className="error-text">{spending.error}</span>
            ) : (
              'Loading spending…'
            )}
          </span>
        </section>

        {snacks && (snacks.total > 0 || limit) && (
          <SnackCard snacks={snacks} limit={limit} over={plan.over} onLimit={() => setLimitOpen(true)} />
        )}

        <h2 className="section-title">By category</h2>
        <div className="white-card">
          {rows.length === 0 && <p className="placeholder">Add items to your lists to see the plan by category.</p>}
          {rows.map((r) => {
            const pct = plan.budget > 0 ? Math.round((r.planned / plan.budget) * 100) : 0;
            const used = r.planned > 0 ? Math.min(100, (r.spent / r.planned) * 100) : r.spent > 0 ? 100 : 0;
            return (
              <div key={r.key} className="cat-row">
                <span className="cat-row__top">
                  <span>{r.name}</span>
                  <b>{peso(r.planned || r.spent)}</b>
                </span>
                <span className="budget-bar thin" aria-hidden="true">
                  <span className={r.spent > r.planned ? 'over' : ''} style={{ width: `${used}%` }} />
                </span>
                <span className="cat-row__sub">
                  {[
                    r.planned ? `${pct}% of budget` : 'Not on your lists',
                    r.spent ? `${peso(r.spent)} spent` : null,
                    r.key === 'household' && r.names.length ? r.names.slice(0, 3).join(', ').toLowerCase() : null,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
            );
          })}
        </div>

        <h2 className="section-title">Price changes from your receipts</h2>
        <div className="white-card">
          {moves.length === 0 ? (
            <p className="placeholder">{data ? 'No price changes yet. Scan receipts to track them.' : 'Loading…'}</p>
          ) : (
            moves.map((m) => (
              <Link key={`${m.itemId}${m.per}`} to={`/pantry/item/${m.itemId}`} className="price-row">
                <span className={`price-row__icon ${m.now > m.before ? 'up' : 'down'}`} aria-hidden="true">{m.now > m.before ? '↗' : '↘'}</span>
                <span className="price-row__text">
                  <span>{m.name}</span>
                  <small>{m.beforeIsPlan ? 'planned' : 'was'} {peso(m.before)}/{m.per} · {shortDate(m.on)}</small>
                </span>
                <b>{peso(m.now)}/{m.per}</b>
              </Link>
            ))
          )}
        </div>

        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="section-title">Recent trips</h2>
          <Link to="/trips" className="btn text">All trips</Link>
        </span>
        <div className="white-card">
          {recent.length === 0 ? (
            <p className="placeholder">{data ? 'Finish a trip or scan a receipt and it shows up here.' : 'Loading…'}</p>
          ) : (
            dedupeTrips(recent).slice(0, 4).map((r) => (
              <Link key={r.id} to={r.trip_id ? `/trips/${r.trip_id}` : '/trips'} className="trip-card">
                <span className="trip-card__top">
                  <span>{r.purchased_on ? shortDate(r.purchased_on) : 'Trip'}</span>
                  <b>{peso(Math.round(Number(r.total ?? 0)))}</b>
                </span>
                <span className="trip-card__sub">{[r.store, r.raw?.source === 'list' ? 'from your list' : 'from receipt'].filter(Boolean).join(' · ')}</span>
              </Link>
            ))
          )}
        </div>
      </div>
      {limitOpen && <SnackLimitSheet current={limitMonthly} onClose={() => setLimitOpen(false)} />}
    </div>
  );
}

function dedupeTrips<T extends { trip_id: string | null; id: string }>(rs: T[]): T[] {
  const seen = new Set<string>();
  return rs.filter((r) => {
    const k = r.trip_id ?? r.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function SnackCard({ snacks, limit, over, onLimit }: { snacks: SnackSpend; limit: number | null; over: number; onLimit: () => void }) {
  const overLimit = limit != null && snacks.total > limit;
  const alarm = overLimit || (limit == null && over > 0);
  let line: string | null = null;
  if (limit != null) line = overLimit ? `${peso(snacks.total - limit)} over your ${peso(limit)} limit.` : `${peso(limit - snacks.total)} left of your ${peso(limit)} limit.`;
  else if (over > 0) line = snacks.total / 2 >= over ? "Halving it would close this month's gap." : `That's ${Math.round((snacks.total / over) * 100)}% of this month's gap.`;
  return (
    <section className={`card snack-card${alarm ? ' snack-card--alarm' : ''}`} aria-label="Snacks and processed meat">
      <span style={{ fontSize: 14, fontWeight: 500 }}>Snacks and processed meat, {snacks.label}</span>
      <span style={{ fontSize: 24 }}>{snacks.total ? `${peso(snacks.total)} across ${snacks.trips} trip${snacks.trips === 1 ? '' : 's'}` : 'None yet'}</span>
      {line && <span style={{ fontSize: 14 }}>{line}</span>}
      <button className={`btn ${alarm ? 'filled danger' : 'tonal'}`} style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={onLimit}>
        {limit != null ? 'Change snack limit' : 'Set a snack limit'}
      </button>
    </section>
  );
}

function SnackLimitSheet({ current, onClose }: { current: number | null; onClose: () => void }) {
  const actions = useActions();
  const snack = useSnackbar();
  const [value, setValue] = useState(current ? String(current) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent, clear = false) {
    e.preventDefault();
    const n = Number(value);
    if (!clear && (!Number.isFinite(n) || n <= 0)) return setError('Enter an amount in pesos.');
    setBusy(true);
    try {
      await actions.updateSettings({ snack_limit: clear ? null : Math.round(n) });
      onClose();
      snack(clear ? 'Snack limit removed.' : `Snack limit set to ${peso(Math.round(n))} a month.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Snack limit" onClose={onClose}>
      <form onSubmit={(e) => void save(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className="sheet-note">A monthly cap for snacks and processed meat from your receipts. The Budget card shows how you're doing against it.</p>
        <label className="ofield">
          <span>Per month (₱)</span>
          <input data-autofocus inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 1500" />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions">
          {current != null && <button type="button" className="btn text danger" style={{ marginRight: 'auto' }} disabled={busy} onClick={(e) => void save(e, true)}>Remove</button>}
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn filled" disabled={busy}>Save</button>
        </div>
      </form>
    </BottomSheet>
  );
}
