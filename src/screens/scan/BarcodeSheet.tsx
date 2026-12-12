import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BottomSheet } from '../../components/BottomSheet';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import { pendingEntry } from '../../data/pantry';
import { useScanActions, type LastPaid } from '../../data/scanActions';
import { LIST_LABELS, type Item } from '../../data/types';
import { bestMatches } from '../../lib/match';
import { pesoExact, shortDate } from '../../lib/format';
import { lookupBarcode } from '../../lib/scanApi';
import { stockText } from '../pantry/stockText';
import { errorText } from '../../lib/errors';

type State =
  | { step: 'type' }
  | { step: 'looking' }
  | { step: 'known'; item: Item }
  | { step: 'name'; suggestion: string; detail: string | null; online: boolean };

/** What a scanned (or typed) barcode is, and what to do with it. Unknown codes are named once and remembered. */
export function BarcodeSheet({ code: scanned, onClose }: { code: string | null; onClose: () => void }) {
  const navigate = useNavigate();
  const snack = useSnackbar();
  const { items, entries, locations } = useReadyHousehold();
  const actions = useActions();
  const scan = useScanActions();
  const [code, setCode] = useState(scanned);
  const [typed, setTyped] = useState('');
  const [state, setState] = useState<State>(scanned ? { step: 'looking' } : { step: 'type' });
  const [name, setName] = useState('');
  const [linkId, setLinkId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<LastPaid | null>(null);

  useEffect(() => {
    if (!code) return;
    let live = true;
    (async () => {
      setState({ step: 'looking' });
      const known = await scan.findBarcode(code).catch(() => null);
      const item = known?.item_id ? items.find((i) => i.id === known.item_id && !i.archived) : undefined;
      if (!live) return;
      setPaid(null);
      void scan.lastPaid(code, item?.id ?? null).then((p) => live && setPaid(p)).catch(() => undefined);
      if (item) return setState({ step: 'known', item });
      if (known) {
        setName(known.name);
        return setState({ step: 'name', suggestion: known.name, detail: null, online: false });
      }
      const off = await lookupBarcode(code).catch(() => ({ found: false as const }));
      if (!live) return;
      const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const suggestion = off.found ? [off.brand && !plain(off.name).includes(plain(off.brand)) ? off.brand : null, off.name].filter(Boolean).join(' ') : '';
      setName(suggestion);
      setState({ step: 'name', suggestion, detail: off.found ? off.quantity : null, online: off.found });
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const live = useMemo(() => items.filter((i) => !i.archived), [items]);
  const similar = useMemo(() => (name.trim() ? bestMatches(name, live, (i) => i.name, 0.5).slice(0, 4) : []), [name, live]);

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      onClose();
      snack(msg);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  async function resolveItem(): Promise<Item> {
    const n = name.trim();
    if (!n) throw new Error('Give it a name first.');
    const linked = linkId ? live.find((i) => i.id === linkId) : undefined;
    // Packaged goods: start them in the cupboard; they can be moved from Item details.
    const cupboard = locations.find((l) => l.kind === 'food' && !l.archived && /cupboard|pantry/i.test(l.name))?.id;
    const item = linked ?? (await scan.newItem(n, { barcode: code, locationId: cupboard }));
    await scan.rememberBarcode(code!, linked ? linked.name : n, item.id);
    return item;
  }

  async function toList(item: Item) {
    const e = await actions.addItemToList(item);
    return e ? `${item.name} added to the ${LIST_LABELS[e.list]} list.` : `${item.name} is already on your list.`;
  }
  async function toPantry(item: Item) {
    const next = await scan.addStock(item, 1);
    return `${item.name}: ${stockText({ ...item, ...next })} in the pantry.`;
  }

  if (state.step === 'type') {
    return (
      <BottomSheet title="Type a barcode" onClose={onClose}>
        <form
          style={{ display: 'contents' }}
          onSubmit={(e) => {
            e.preventDefault();
            const c = typed.replace(/\D/g, '');
            if (c.length < 6) return setError('Barcodes are the 8 to 13 digits under the bars.');
            setError(null);
            setCode(c);
          }}
        >
          <label className="ofield">
            <span>Barcode number</span>
            <input inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} data-autofocus />
          </label>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="sheet__actions">
            <button type="button" className="btn text" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn filled">Look up</button>
          </div>
        </form>
      </BottomSheet>
    );
  }

  if (state.step === 'looking') {
    return (
      <BottomSheet title="Looking it up…" onClose={onClose}>
        <p className="sheet-note" aria-live="polite">Barcode {code}</p>
      </BottomSheet>
    );
  }

  if (state.step === 'known') {
    const item = items.find((i) => i.id === state.item.id) ?? state.item;
    const pending = pendingEntry(entries, item.id);
    const loc = locations.find((l) => l.id === item.location_id);
    return (
      <BottomSheet title={item.name} onClose={onClose}>
        <p className="sheet-note">
          {[loc ? `${loc.name}` : null, item.track_stock && item.stock_qty != null ? stockText(item) : null, pending ? `On the ${LIST_LABELS[pending.list]} list` : null]
            .filter(Boolean)
            .join(' · ') || 'Remembered from an earlier scan.'}
        </p>
        <PaidLine paid={paid} />
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="sheet__actions" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn text" onClick={() => navigate(`/pantry/item/${item.id}`)}>Open item</button>
          <button type="button" className="btn tonal" disabled={busy || !!pending} onClick={() => void run(() => toList(item))}>Add to list</button>
          <button type="button" className="btn filled" disabled={busy} onClick={() => void run(() => toPantry(item))}>+1 in pantry</button>
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet title="New barcode" onClose={onClose}>
      <p className="sheet-note">
        {state.online
          ? `Open Food Facts calls this “${state.suggestion}”${state.detail ? ` (${state.detail})` : ''}. Name it the way you'd write it on your list; it's remembered next time.`
          : state.suggestion
            ? 'Remembered from a receipt or an earlier scan. Check the name.'
            : `Barcode ${code} isn't in Open Food Facts. What is it? It's remembered next time.`}
      </p>
      <PaidLine paid={paid} />
      <label className="ofield">
        <span>What is it?</span>
        <input value={name} onChange={(e) => { setName(e.target.value); setLinkId(null); }} data-autofocus />
      </label>
      {similar.length > 0 && (
        <div className="pick-list" role="group" aria-label="Same as an item you have">
          {similar.map((i) => (
            <button key={i.id} type="button" aria-pressed={linkId === i.id} onClick={() => setLinkId(linkId === i.id ? null : i.id)}>
              <span>Same as {i.name}</span>
              <small>{linkId === i.id ? 'Selected' : 'Tap to link'}</small>
            </button>
          ))}
        </div>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Cancel</button>
        <button type="button" className="btn tonal" disabled={busy || !name.trim()} onClick={() => void run(async () => toList(await resolveItem()))}>Add to list</button>
        <button type="button" className="btn filled" disabled={busy || !name.trim()} onClick={() => void run(async () => toPantry(await resolveItem()))}>Add to pantry</button>
      </div>
    </BottomSheet>
  );
}

function PaidLine({ paid }: { paid: LastPaid | null }) {
  if (paid) {
    const per = paid.per === 'kg' ? '/kg' : '';
    return (
      <p className="paid-line">
        Last paid <b>{pesoExact(paid.price)}{per}</b>
        {[paid.store ? ` at ${paid.store}` : '', ` · ${shortDate(paid.on)}`].join('')}
      </p>
    );
  }
  return null;
}
