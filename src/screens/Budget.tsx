import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bone, SkeletonGroup, SkeletonRows } from '../components/Skeleton';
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
  type CategoryRow,
  type Period,
  type SnackSpend,
} from '../data/budget';
import { useReadyHousehold } from '../data/HouseholdContext';
import { todayIso } from '../data/pantry';
import type { Category, CategoryColor } from '../data/types';
import { peso, pesoExact, shortDate } from '../lib/format';

export function Budget() {
  const { household, entries, categories, items } = useReadyHousehold();
  const period: Period = 'month';
  const [limitOpen, setLimitOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const spending = useSpendingData();
  const range = periodRange(period);
  const month = periodRange('month');
  const plan = plannedFor(period, range, entries, household);
  const data = spending.data;

  const now = useMemo(() => (data ? linesIn(data, range) : { receipts: [], lines: [] }), [data, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const spent = Math.round(now.receipts.reduce((s, r) => s + Number(r.total ?? 0), 0));
  const shownSpent = useCountUp(data ? spent : null);
  const trips = new Set(now.receipts.map((r) => r.trip_id ?? r.id)).size;
  const receiptDates = useMemo(() => new Map(now.receipts.map((r) => [r.id, r.purchased_on])), [now.receipts]);
  const rows = categoryRows(period, range, entries, categories, household, now.lines, items, receiptDates);
  const spentRows = rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const moves = data ? priceMoves(data.history, items) : [];

  // Snacks: this period, or last month while this one has none yet.
  const snacks: SnackSpend | null = useMemo(() => {
    if (!data) return null;
    const cur = snackSpend(data.receipts, data.lines, range);
    if (cur.total > 0) return cur;
    const last = snackSpend(data.receipts, data.lines, previousMonth());
    return last.total > 0 ? last : cur;
  }, [data, range.from, period]); // eslint-disable-line react-hooks/exhaustive-deps
  const limitMonthly = Number(household.settings?.snack_limit ?? 0) || null;
  const limit = limitMonthly ? Math.round(limitMonthly * range.monthShare) : null;

  const recent = now.receipts.length ? now.receipts : (data?.receipts ?? []);

  const daysLeft = Math.max(0, Math.round((new Date(`${range.to}T12:00:00`).getTime() - new Date(`${todayIso()}T12:00:00`).getTime()) / 86_400_000));

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}>
        <h1>Budget</h1>
        <button type="button" className="icon-btn" aria-label="Set spending limit" onClick={() => setBudgetOpen(true)}><Icon name="edit" /></button>
      </header>
      <div className="scroll" style={{ gap: 16 }}>
        <section className="card ring-card" aria-label="Spending">
          <BudgetRing rows={rows.filter((r) => r.spent > 0)} total={Math.max(plan.budget, spent)} categories={categories} ready={!!data} />
          <div className="ring-card__center">
            <span className="muted">Spent in {month.label}</span>
            {data ? <b>{peso(shownSpent ?? 0)}</b> : <Bone w={130} h={34} r={10} style={{ margin: '6px auto' }} />}
            <button type="button" className="ring-card__budget" onClick={() => setBudgetOpen(true)}>of {peso(plan.budget)} limit <Icon name="edit" size={14} /></button>
          </div>
          {data ? (
            <span className={`pill-tag ${spent > plan.budget ? 'pill-tag--over' : 'pill-tag--ok'}`}>
              {spent > plan.budget ? `${peso(spent - plan.budget)} over your limit` : `${peso(plan.budget - spent)} left to spend`}
            </span>
          ) : <Bone w={150} h={26} r={13} style={{ margin: '0 auto' }} />}
          <span className="ring-card__foot">
            {data ? (
              <>{trips ? `${trips} trip${trips === 1 ? '' : 's'}` : 'No trips yet'} · {daysLeft} day{daysLeft === 1 ? '' : 's'} to go</>
            ) : spending.error ? (
              <span className="error-text">{spending.error}</span>
            ) : (
              <Bone w={140} h={11} style={{ margin: '0 auto' }} />
            )}
          </span>
        </section>

        <div className="stack-cards" aria-label="By category">
          {!data && !spending.error && (
            <SkeletonGroup label="Loading spending" style={{ gap: 0 }}>
              {[0, 1, 2].map((i) => <Bone key={i} h={72} r={26} style={{ marginTop: i ? -14 : 0 }} />)}
            </SkeletonGroup>
          )}
          {data && spentRows.length === 0 && <p className="placeholder">Scan a receipt and your spending shows up here by category.</p>}
          {spentRows.map((r, i) => (
            <CategoryCard key={r.key} row={r} index={i} categories={categories}
              open={openKey === r.key} onToggle={() => setOpenKey((k) => (k === r.key ? null : r.key))} periodLabel={`in ${month.label}`} />
          ))}
        </div>

        {snacks && (snacks.total > 0 || limit) && (
          <SnackCard snacks={snacks} limit={limit} over={Math.max(0, spent - plan.budget)} onLimit={() => setLimitOpen(true)} />
        )}

        <h2 className="section-title">Price changes from your receipts</h2>
        {!data ? <SkeletonRows rows={2} avatar={false} /> : <div className="white-card">
          {moves.length === 0 ? (
            <p className="placeholder">No price changes yet. Scan receipts to track them.</p>
          ) : (
            moves.map((m) => (
              <Link key={`${m.itemId}${m.per}`} to={`/pantry/buy/i-${m.itemId}`} className="price-row">
                <span className={`price-row__icon ${m.now > m.before ? 'up' : 'down'}`} aria-hidden="true">{m.now > m.before ? '↗' : '↘'}</span>
                <span className="price-row__text">
                  <span>{m.name}</span>
                  <small>{m.beforeIsPlan ? 'planned' : 'was'} {peso(m.before)}/{m.per} · {shortDate(m.on)}</small>
                </span>
                <b>{peso(m.now)}/{m.per}</b>
              </Link>
            ))
          )}
        </div>}

        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="section-title">Recent trips</h2>
          <Link to="/trips" className="btn text">All trips</Link>
        </span>
        {!data ? <SkeletonRows rows={3} avatar={false} /> : <div className="white-card">
          {recent.length === 0 ? (
            <p className="placeholder">Finish a trip or scan a receipt and it shows up here.</p>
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
        </div>}
      </div>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {limitOpen && <SnackLimitSheet current={limitMonthly} onClose={() => setLimitOpen(false)} />}
    </div>
  );
}

/** Background and text colour for each category, in order (also the ring's arc colours). */
const RING_COLORS: [string, string][] = [
  ['var(--accent)', '#fff'], ['var(--lime)', 'var(--ink)'], ['var(--butter)', 'var(--ink)'],
  ['var(--lilac)', 'var(--ink)'], ['var(--ink)', '#fff'], ['#fff', 'var(--ink)'],
];

/** Three-quarter ring: one arc per category, sized by what was spent against the limit (or the total spent when over). */
/** Card colours per category colour, so Budget matches the category letters elsewhere. */
const CARD_COLORS: Record<CategoryColor, [string, string]> = {
  red: ['var(--accent)', '#fff'], green: ['#A9E39F', 'var(--ink)'], orange: ['#FFB877', 'var(--ink)'], yellow: ['var(--butter)', 'var(--ink)'],
  blue: ['#B5C8FF', 'var(--ink)'], purple: ['var(--lilac)', 'var(--ink)'], pink: ['#FFB3D6', 'var(--ink)'], teal: ['#92DDCD', 'var(--ink)'],
  lime: ['var(--lime)', 'var(--ink)'], brown: ['#D8B793', 'var(--ink)'], neutral: ['var(--ink)', '#fff'],
};

function rowColors(key: string, i: number, categories: Category[]): [string, string] {
  if (key === 'household') return CARD_COLORS.neutral;
  const c = categories.find((x) => x.id === key);
  return c ? CARD_COLORS[c.color] : RING_COLORS[i % RING_COLORS.length];
}

function BudgetRing({ rows, total, categories, ready }: { rows: CategoryRow[]; total: number; categories: Category[]; ready: boolean }) {
  const R = 92, C = 2 * Math.PI * R, sweep = C * 0.75, gap = 6;
  // The arcs sit under a mask that sweeps open once the numbers are in, so the ring fills up in one go.
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const f = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(true)));
    return () => cancelAnimationFrame(f);
  }, [ready]);
  // Sweep only as far as the arcs reach, so the fill takes the whole animation instead of finishing early.
  const filled = total > 0 ? Math.min(sweep, (sweep * rows.reduce((t, r) => t + r.spent, 0)) / total) : 0;
  let off = 0;
  return (
    <svg className="ring-card__svg" width="240" height="240" viewBox="0 0 240 240" aria-hidden="true">
      <defs>
        <mask id="ring-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="240">
          <circle className="ring-card__reveal" r={R} cx="120" cy="120" fill="none" stroke="#fff" strokeWidth="40"
            transform="rotate(-12 120 120)" style={{ strokeDasharray: `${grown ? filled + 45 : 0} ${C}` }} />
        </mask>
      </defs>
      <circle r={R} cx="120" cy="120" fill="none" stroke="#EFEFEC" strokeWidth="22" strokeLinecap="round" strokeDasharray={`${sweep} ${C}`} />
      <g mask="url(#ring-reveal)">
        {total > 0 && rows.map((r, i) => {
          const [bg] = rowColors(r.key, i, categories);
          const len = (sweep * r.spent) / total;
          const el = (
            <circle key={r.key} r={R} cx="120" cy="120" fill="none" style={{ stroke: bg === "#fff" ? "#D8D8D3" : bg }}
              strokeWidth="22" strokeLinecap="round" strokeDasharray={`${Math.max(len - gap, 0.5)} ${C}`} strokeDashoffset={-off} />
          );
          off += len;
          return el;
        })}
      </g>
    </svg>
  );
}

/** Counts a number up from 0 when it first arrives (skipped when the phone asks for less motion). */
function useCountUp(target: number | null, ms = 1200): number | null {
  const [shown, setShown] = useState<number | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (target == null) return;
    if (started.current || matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(target); started.current = true; return; }
    started.current = true;
    const t0 = performance.now();
    let f = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setShown(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) f = requestAnimationFrame(step);
    };
    f = requestAnimationFrame(step);
    return () => cancelAnimationFrame(f);
  }, [target, ms]);
  return shown;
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

function CategoryCard({ row: r, index: i, categories, open, onToggle, periodLabel }: {
  row: CategoryRow; index: number; categories: Category[]; open: boolean; onToggle: () => void; periodLabel: string;
}) {
  const [bg, fg] = rowColors(r.key, i, categories);
  const panelId = `cat-panel-${r.key}`;
  const qtyText = (b: CategoryRow['bought'][number]) =>
    b.weight_kg ? `${Number(b.weight_kg).toLocaleString('en-US', { maximumFractionDigits: 3 })} kg` : b.qty && b.qty > 1 ? `×${b.qty}` : null;
  let n = 0; // stagger index for the rows that slide in
  return (
    <div className={`stack-card${open ? ' stack-card--open' : ''}`} style={{ background: bg, color: fg, zIndex: i, '--i': i } as React.CSSProperties}>
      <button type="button" className="stack-card__head" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className="stack-card__top">
          <span>{r.name}</span>
          <b>{peso(Math.round(r.spent))}<small> spent</small></b>
        </span>
        <span className="stack-card__sub">
          {[
            `${r.bought.length} purchase${r.bought.length === 1 ? '' : 's'}`,
            !open && r.key === 'household' && r.names.length ? r.names.slice(0, 3).join(', ').toLowerCase() : null,
          ].filter(Boolean).join(' · ')}
          <span className="stack-card__chev" aria-hidden="true" />
        </span>
      </button>
      <div className="stack-card__panel" id={panelId} role="region" aria-label={`${r.name} details`} inert={!open}>
        <div className="stack-card__inner">
          <section className="cat-detail">
            <h3>From your receipts, {periodLabel.replace(/^in /, '')}<span>{r.spent ? peso(Math.round(r.spent)) : ''}</span></h3>
            {r.bought.length === 0 ? (
              <p className="cat-detail__empty">Nothing bought in this category {periodLabel} yet.</p>
            ) : (
              <ul>
                {r.bought.map((b, k) => (
                  <li key={k} style={{ '--d': n++ } as React.CSSProperties}>
                    <span className="cat-detail__name">{b.name}</span>
                    <small>{[b.on ? shortDate(b.on) : null, qtyText(b)].filter(Boolean).join(' · ')}</small>
                    <b>{Number.isInteger(b.amount) ? peso(b.amount) : pesoExact(b.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function SnackCard({ snacks, limit, over, onLimit }: { snacks: SnackSpend; limit: number | null; over: number; onLimit: () => void }) {
  const overLimit = limit != null && snacks.total > limit;
  const alarm = overLimit || (limit == null && over > 0);
  let line: string | null = null;
  if (limit != null) line = overLimit ? `${peso(snacks.total - limit)} over your ${peso(limit)} limit.` : `${peso(limit - snacks.total)} left of your ${peso(limit)} limit.`;
  else if (over > 0) line = snacks.total / 2 >= over ? "Halving these would have kept you under your limit." : snacks.total >= over ? 'Skipping these would have kept you under your limit.' : `These make up ${Math.round((snacks.total / over) * 100)}% of the ${peso(over)} you're over.`;
  return (
    <section className={`card snack-card${alarm ? ' snack-card--alarm' : ''}`} aria-label="Snacks and processed meat">
      <span style={{ fontSize: 14, fontWeight: 500 }}>Snacks and processed meat, {snacks.label}</span>
      <span className="money">{snacks.total ? `${peso(snacks.total)} across ${snacks.trips} trip${snacks.trips === 1 ? '' : 's'}` : 'None yet'}</span>
      {line && <span style={{ fontSize: 14 }}>{line}</span>}
      <button className={`btn ${alarm ? 'dark' : 'tonal'}`} style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={onLimit}>
        {limit != null ? 'Change snack limit' : 'Set a snack limit'}
      </button>
    </section>
  );
}

export function BudgetSheet({ onClose }: { onClose: () => void }) {
  const { household } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [value, setValue] = useState(String(Math.round(Number(household.monthly_budget)) || ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return setError('Enter your monthly limit in pesos.');
    setBusy(true);
    try {
      await actions.updateBudget(Math.round(n), {});
      onClose();
      snack(`Spending limit set to ${peso(Math.round(n))} a month.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <BottomSheet title="Monthly spending limit" onClose={onClose}>
      <form onSubmit={(e) => void save(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p className="sheet-note">The most you want to spend in a month, food and household together. Budget shows what you've spent against it.</p>
        <label className="ofield">
          <span>Limit per month (₱)</span>
          <input data-autofocus inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))} placeholder="e.g. 10000" />
        </label>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions">
          <button type="button" className="btn text" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn filled" disabled={busy}>Save</button>
        </div>
      </form>
    </BottomSheet>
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
