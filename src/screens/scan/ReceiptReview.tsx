import { useEffect, useMemo, useState } from 'react';
import { SkeletonCard, SkeletonGroup, SkeletonRows } from '../../components/Skeleton';
import { useNavigate } from 'react-router-dom';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useSnackbar } from '../../components/Snackbar';
import { Switch } from '../../components/Switch';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { buildDraft, dateWarning, defaultAction, isPastReceipt, localDay, placeForNew, priceChange, spendingTag, summarize, tripMatchesReceipt, type PricePoint, type ReceiptDraft, type ReviewLine } from '../../data/receipts';
import { useScanActions } from '../../data/scanActions';
import { type Category, type Item, type ListEntry, type Location, type Trip } from '../../data/types';
import { peso, pesoExact, shortDate } from '../../lib/format';
import { clearReceiptRead, loadReceiptRead, saveReceiptRead, type ReceiptRead } from './receiptStore';
import { ReviewLineSheet } from './ReviewLineSheet';
import { errorText } from '../../lib/errors';

const SNACKY = new Set(['Snack', 'Processed meat', 'Drinks']);

export function ReceiptReview() {
  const navigate = useNavigate();
  const snack = useSnackbar();
  const { items, entries, locations, categories } = useReadyHousehold();
  const scan = useScanActions();
  const [read] = useState<ReceiptRead | null>(() => loadReceiptRead());
  const [draft, setDraft] = useState<ReceiptDraft | null>(read?.draft ?? null);
  const [history, setHistory] = useState<PricePoint[]>([]);
  const [candidate, setCandidate] = useState<Trip | null>(null);
  const [editing, setEditing] = useState<ReviewLine | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!read) {
      navigate('/scan', { replace: true });
      return;
    }
    let live = true;
    (async () => {
      const [hist, trip] = await Promise.all([
        scan.priceHistory().catch(() => [] as PricePoint[]),
        (read.tripId ? scan.trip(read.tripId) : scan.recentTripWithoutReceipt()).catch(() => null),
      ]);
      if (!live) return;
      // Only offer a recent trip when the receipt's date fits it (an old receipt is its own past trip).
      const fits = trip && (read.tripId || tripMatchesReceipt(trip, read.parsed.purchased_on)) ? trip : null;
      setHistory(hist);
      setCandidate(trip);
      const stale = read.draft?.attachTrip && !read.tripId && read.draft.attachTrip.id !== fits?.id;
      if (!read.draft || stale) setDraft(buildDraft(read.parsed, items, entries, fits));
    })();
    return () => {
      live = false;
    };
    // Load once per receipt; items/entries changing mid-review shouldn't reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read]);

  useEffect(() => {
    if (read && draft) saveReceiptRead({ ...read, draft });
  }, [read, draft]);

  const past = !!draft && !draft.attachTrip && isPastReceipt(draft.purchased_on);
  const pastStock = past && draft?.pastToPantry === true;
  const recentTrip = candidate && draft && (read?.tripId || tripMatchesReceipt(candidate, draft.purchased_on)) ? candidate : null;
  // Price changes compare with the latest price, which says nothing about an old receipt.
  const shownHistory = useMemo(() => (past ? null : history), [past, history]);
  const summary = useMemo(() => (draft ? summarize(draft, items, shownHistory ?? []) : null), [draft, items, shownHistory]);

  if (!read || !draft || !summary) {
    return (
      <div className="screen">
        <SubScreenBar title="Review receipt" />
        <div className="scroll"><SkeletonGroup label="Loading receipt"><SkeletonCard /><SkeletonRows rows={5} avatar={false} /></SkeletonGroup></div>
      </div>
    );
  }

  const d = draft;
  const meta = [d.store, d.branch, d.purchased_on ? shortDate(d.purchased_on) : null].filter(Boolean).join(' · ');
  const total = d.total ?? summary.linesTotal;
  const tagSum = (tags: Set<string>) => summary.tagTotals.filter((t) => tags.has(t.tag)).reduce((s, t) => s + t.total, 0);
  const snacks = tagSum(SNACKY);
  const household = tagSum(new Set(['Household', 'Personal care']));
  const off = d.total != null && Math.abs(summary.linesTotal - d.total) > 1;

  /** Re-decide list check-offs after the trip or the date changes. */
  function retarget(cur: ReceiptDraft, attachTrip: Trip | null, purchasedOn: string | null): ReceiptDraft {
    const noList = attachTrip != null || isPastReceipt(purchasedOn);
    return {
      ...cur,
      attachTrip,
      purchased_on: purchasedOn,
      lines: cur.lines.map((l) => {
        if (l.action.kind !== 'list' && l.action.kind !== 'item') return l;
        const name = items.find((i) => i.id === (l.action as { itemId: string }).itemId)?.name ?? null;
        return { ...l, action: defaultAction({ kind: l.kind, matched_item: name }, items, entries, noList) };
      }),
    };
  }

  function setAttach(on: boolean) {
    setDraft((cur) => cur && retarget(cur, on ? recentTrip : null, cur.purchased_on));
  }

  function setDay(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    setDraft((cur) => {
      if (!cur) return cur;
      const keep = cur.attachTrip && (read?.tripId || tripMatchesReceipt(cur.attachTrip, day)) ? cur.attachTrip : null;
      return retarget(cur, keep, day);
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const r = await scan.saveReceipt(d, history);
      clearReceiptRead();
      const parts = [
        r.summary.checkedOff ? `${r.summary.checkedOff} checked off` : null,
        r.finished.length ? 'trip finished' : d.attachTrip ? 'added to your trip' : null,
      ].filter(Boolean);
      snack(r.past ? 'Saved to Past trips.' : `Receipt saved${parts.length ? `: ${parts.join(', ')}` : ''}.`);
      navigate(r.tripId ? `/trips/${r.tripId}` : '/trips', { replace: true });
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  }

  function retake() {
    clearReceiptRead();
    navigate('/scan?mode=receipt', { replace: true });
  }

  return (
    <div className="screen">
      <SubScreenBar title="Review receipt" />
      <div className="scroll with-actions" style={{ gap: 12 }}>
        <section className="receipt-head" aria-label="Receipt">
          {meta && <span className="meta">{meta}</span>}
          <span className="amount">{pesoExact(total)}</span>
          <span className="meta">{summary.itemCount} items read · tap a line to fix it</span>
          <label className="date-fix">
            <span>Receipt date</span>
            <input type="date" value={d.purchased_on ?? ''} max={localDay(new Date())} onChange={(e) => setDay(e.target.value)} />
          </label>
        </section>

        {dateWarning(d.purchased_on) && (
          <p className="card warning" role="note" style={{ fontSize: 14, lineHeight: 1.4 }}>{dateWarning(d.purchased_on)}</p>
        )}

        {(d.notes || off) && (
          <p className="card warning" role="note" style={{ fontSize: 14, lineHeight: 1.4 }}>
            {off && `The lines add up to ${pesoExact(summary.linesTotal)}, but the receipt total is ${pesoExact(d.total)}. A line may be missing or misread. `}
            {d.notes}
          </p>
        )}

        {recentTrip && !read.tripId && (
          <div className="card" style={{ padding: '4px 16px' }}>
            <Switch
              label="Add to the trip you already finished"
              supporting={`Trip at ${new Date(recentTrip.completed_at!).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Stock was already added then.`}
              checked={d.attachTrip != null}
              onChange={setAttach}
            />
          </div>
        )}

        {past && (
          <div className="card" role="group" aria-label="Past receipt" style={{ padding: '12px 16px', gap: 4 }}>
            <p style={{ fontSize: 14, lineHeight: 1.4, margin: 0 }}>
              <b>Past receipt{d.purchased_on ? ` · ${shortDate(d.purchased_on)}` : ''}.</b> It's saved to Past trips on that date, with its prices. Your list stays as it is.
            </p>
            <Switch
              label="Also add to pantry"
              supporting={pastStock ? 'Adjust anything you have already used up.' : 'Only prices and spending are saved.'}
              checked={pastStock}
              onChange={(on) => setDraft((cur) => cur && { ...cur, pastToPantry: on })}
            />
          </div>
        )}

        <div className="chips" aria-label="Summary">
          {summary.checkedOff > 0 && <span className="ochip">{summary.checkedOff} checked off</span>}
          {!past && summary.priceChanges > 0 && <span className="ochip">{summary.priceChanges} price change{summary.priceChanges > 1 ? 's' : ''}</span>}
          {snacks > 0 && <span className="ochip">Snacks {peso(Math.round(snacks))}</span>}
          {household > 0 && <span className="ochip">Household {peso(Math.round(household))}</span>}
        </div>

        <div className="white-card">
          {d.lines.map((l) => (
            <button key={l.key} className={`rline${l.action.kind === 'skip' ? ' rline--skip' : ''}`} onClick={() => setEditing(l)}>
              <span className="rline__top">
                <span>{l.name}</span>
                <b>{pesoExact(l.line_total)}</b>
              </span>
              <span className="rline__raw">{l.raw_text}</span>
              <LineTags line={l} items={items} entries={entries} locations={locations} categories={categories} history={shownHistory} past={past && !pastStock} />
            </button>
          ))}
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>

      <div className="bottom-actions">
        <button className="btn pill-outline" style={{ minHeight: 48 }} onClick={retake} disabled={saving}>Retake</button>
        <button className="btn filled" style={{ flex: 1, minHeight: 48 }} onClick={() => void save()} disabled={saving}>
          {saving ? 'Saving…' : past ? (pastStock ? 'Save to past trips and pantry' : 'Save past receipt') : d.attachTrip ? 'Save to trip and pantry' : 'Save to list and pantry'}
        </button>
      </div>

      {editing && (
        <ReviewLineSheet
          line={editing}
          attached={d.attachTrip != null || past}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setDraft((cur) => cur && { ...cur, lines: cur.lines.map((l) => (l.key === next.key ? next : l)) });
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function LineTags({ line, items, entries, locations, categories, history, past }: { line: ReviewLine; items: Item[]; entries: ListEntry[]; locations: Location[]; categories: Category[]; history: PricePoint[] | null; past: boolean }) {
  const a = line.action;
  const tags: { text: string; cls: string }[] = [];
  if (a.kind === 'list') {
    const e = entries.find((x) => x.id === a.entryId);
    tags.push({ text: `On list · ${e?.name ?? 'item'}`, cls: 'list' });
  } else if (a.kind === 'item') {
    const item = items.find((i) => i.id === a.itemId);
    const loc = locations.find((l) => l.id === item?.location_id);
    tags.push({ text: past ? `Price for ${item?.name ?? 'item'}` : loc ? `Pantry · ${loc.name}` : `Pantry · ${item?.name ?? ''}`, cls: 'pantry' });
  } else if (a.kind === 'new') {
    if (past) tags.push({ text: 'Spending only', cls: '' });
    else {
      const loc = locations.find((l) => l.id === placeForNew(line, categories, locations).location_id);
      tags.push({ text: loc ? `New · ${loc.name}` : 'New pantry item', cls: 'pantry' });
    }
  } else if (a.kind === 'tag') {
    tags.push({ text: a.tag, cls: SNACKY.has(a.tag) ? 'snack' : '' });
  } else {
    tags.push({ text: 'Not saved', cls: '' });
  }
  const spend = a.kind !== 'tag' ? spendingTag(line) : null;
  if (spend && spend !== 'Other') tags.push({ text: spend, cls: SNACKY.has(spend) ? 'snack' : '' });
  const change = history ? priceChange(line, items, history) : null;
  if (change) {
    tags.push({
      text: `Price ${change.direction}: ${peso(change.perUnit)}/${change.per === 'kg' ? 'kg' : 'pc'}`,
      cls: change.direction === 'up' ? 'price' : 'down',
    });
  }
  return (
    <span className="tags">
      {tags.map((t) => (
        <span key={t.text} className={`tagc ${t.cls}`}>{t.text}</span>
      ))}
    </span>
  );
}
