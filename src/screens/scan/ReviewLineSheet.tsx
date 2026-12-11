import { useMemo, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { pendingFor, TAGS, type LineAction, type ReviewLine } from '../../data/receipts';
import { LIST_LABELS } from '../../data/types';
import { bestMatches } from '../../lib/match';

type Choice = 'item' | 'new' | 'tag' | 'skip';

const num = (s: string) => {
  const n = parseFloat(s.replace(/[₱,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Fix one receipt line: its name and amounts, and where it goes. */
export function ReviewLineSheet({ line, attached, onClose, onSave }: { line: ReviewLine; attached: boolean; onClose: () => void; onSave: (l: ReviewLine) => void }) {
  const { items, entries, locations } = useReadyHousehold();
  const a = line.action;
  const [name, setName] = useState(line.name);
  const [total, setTotal] = useState(String(line.line_total));
  const [qty, setQty] = useState(line.weight_kg != null ? String(line.weight_kg) : String(line.qty ?? 1));
  const weighed = line.weight_kg != null;
  const [choice, setChoice] = useState<Choice>(a.kind === 'list' || a.kind === 'item' ? 'item' : a.kind);
  const [itemId, setItemId] = useState<string | null>(a.kind === 'list' || a.kind === 'item' ? a.itemId : null);
  const [query, setQuery] = useState(a.kind === 'list' || a.kind === 'item' ? '' : line.name);
  const [tag, setTag] = useState(a.kind === 'tag' ? a.tag : line.tag ?? 'Snack');

  const live = useMemo(() => items.filter((i) => !i.archived), [items]);
  const results = useMemo(() => {
    const picked = live.find((i) => i.id === itemId);
    const found = query.trim() ? bestMatches(query, live, (i) => i.name, 0.5).slice(0, 6) : [];
    return picked && !found.includes(picked) ? [picked, ...found] : found;
  }, [live, query, itemId]);

  function where(id: string) {
    const e = attached ? undefined : pendingFor(entries, id);
    if (e && !e.checked_at) return `On ${LIST_LABELS[e.list]} list`;
    const it = live.find((i) => i.id === id);
    const loc = locations.find((l) => l.id === it?.location_id);
    return loc ? `Pantry · ${loc.name}` : 'Pantry';
  }

  function save() {
    let action: LineAction;
    if (choice === 'item' && itemId) {
      const e = attached ? undefined : pendingFor(entries, itemId);
      action = e ? { kind: 'list', entryId: e.id, itemId } : { kind: 'item', itemId };
    } else if (choice === 'new') action = { kind: 'new' };
    else if (choice === 'tag') action = { kind: 'tag', tag };
    else action = { kind: 'skip' };
    const t = num(total) ?? line.line_total;
    const q = num(qty);
    onSave({
      ...line,
      name: name.trim() || line.name,
      line_total: t,
      ...(weighed
        ? { weight_kg: q ?? line.weight_kg, unit_price: q ? Math.round((t / q) * 100) / 100 : line.unit_price }
        : { qty: q ?? line.qty, unit_price: q ? Math.round((t / q) * 100) / 100 : line.unit_price }),
      action,
    });
  }

  const choices: { id: Choice; label: string }[] = [
    { id: 'item', label: 'List or pantry item' },
    { id: 'new', label: 'New pantry item' },
    { id: 'tag', label: 'Spending only' },
    { id: 'skip', label: "Don't save" },
  ];

  return (
    <BottomSheet title="Fix this line" onClose={onClose}>
      <p className="rline__raw">{line.raw_text}</p>
      <label className="ofield">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="field-row">
        <label className="ofield">
          <span>{weighed ? 'Weight (kg)' : 'Quantity'}</span>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label className="ofield">
          <span>Amount (₱)</span>
          <input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
        </label>
      </div>

      <div className="chips" role="group" aria-label="Where it goes">
        {choices.map((c) => (
          <button key={c.id} type="button" className="fchip" aria-pressed={choice === c.id} onClick={() => setChoice(c.id)}>
            {c.label}
          </button>
        ))}
      </div>

      {choice === 'item' && (
        <>
          <label className="ofield">
            <span>Find an item</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. eggs" />
          </label>
          {results.length ? (
            <div className="pick-list" role="group" aria-label="Items">
              {results.map((i) => (
                <button key={i.id} type="button" aria-pressed={itemId === i.id} onClick={() => setItemId(i.id)}>
                  <span>{i.name}</span>
                  <small>{where(i.id)}</small>
                </button>
              ))}
            </div>
          ) : (
            <p className="sheet-note">No match. Try another word, or choose New pantry item.</p>
          )}
        </>
      )}
      {choice === 'new' && <p className="sheet-note">“{name.trim() || line.name}” is added to your pantry with this amount, so next time it's recognised.{line.tag && line.tag !== 'Other' ? ` It still counts as ${line.tag} in Budget.` : ''}</p>}
      {choice === 'tag' && <p className="sheet-note">Counted in spending, but not added to the pantry.</p>}
      {choice === 'tag' && (
        <div className="chips" role="group" aria-label="Tag">
          {[...TAGS, 'Discount'].map((t) => (
            <button key={t} type="button" className="fchip" aria-pressed={tag === t} onClick={() => setTag(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {choice === 'skip' && <p className="sheet-note">This line won't be saved or counted in spending.</p>}

      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Cancel</button>
        <button type="button" className="btn filled" onClick={save} disabled={choice === 'item' && !itemId}>Done</button>
      </div>
    </BottomSheet>
  );
}
