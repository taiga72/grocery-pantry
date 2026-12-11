import { useReadyHousehold } from '../data/HouseholdContext';
import { plannedMonthly } from '../data/selectors';
import { peso } from '../lib/format';

export function Budget() {
  const { household, entries } = useReadyHousehold();
  const b = plannedMonthly(entries, household);
  const month = new Date().toLocaleDateString('en-US', { month: 'long' });
  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}><h1>Budget</h1></header>
      <div className="scroll">
        <section className="card">
          <span className="muted" style={{ fontSize: 14 }}>Planned for {month} · food + household</span>
          <span style={{ fontSize: 28 }}>{peso(b.planned)}</span>
          <span className="muted" style={{ fontSize: 14 }}>
            Budget {peso(b.budget)} · {b.over > 0 ? `${peso(b.over)} over` : `${peso(-b.over)} left`}
          </span>
          <span className="muted" style={{ fontSize: 12 }}>Weekly list × 4 runs + Every 2 weeks list × 2 runs + household supplies</span>
        </section>
        <p className="placeholder">Week/Month view, category breakdown, snack spending and price changes from receipts arrive in Phase 5.</p>
      </div>
    </div>
  );
}
