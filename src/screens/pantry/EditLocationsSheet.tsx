import { useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { useSnackbar } from '../../components/Snackbar';
import { useActions } from '../../data/actions';
import { useReadyHousehold } from '../../data/HouseholdContext';
import type { Location } from '../../data/types';

/** Rename, hide or add pantry locations (tabs). Hidden locations keep their items. */
export function EditLocationsSheet({ onClose }: { onClose: () => void }) {
  const { locations } = useReadyHousehold();
  const actions = useActions();
  const snack = useSnackbar();
  const [newName, setNewName] = useState('');

  async function rename(l: Location, name: string) {
    const n = name.trim();
    if (!n || n === l.name) return;
    await actions.updateLocation(l, { name: n }).catch((e) => snack(e instanceof Error ? e.message : "Couldn't rename"));
  }

  return (
    <BottomSheet title="Pantry locations" onClose={onClose}>
      {locations.map((l) => (
        <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, opacity: l.archived ? 0.6 : 1 }}>
          <label className="ofield">
            <span className="vh">Location name</span>
            <input defaultValue={l.name} style={{ height: 48 }} onBlur={(e) => void rename(l, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
          </label>
          <button type="button" className="btn text" onClick={() => void actions.updateLocation(l, { archived: !l.archived }).catch(() => snack("Couldn't update"))}>
            {l.archived ? 'Show' : 'Hide'}
          </button>
        </div>
      ))}
      <form style={{ display: 'flex', gap: 8, alignItems: 'center' }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          void actions.addLocation(newName).then(() => setNewName('')).catch((err) => snack(err instanceof Error ? err.message : "Couldn't add"));
        }}>
        <label className="ofield"><span className="vh">New location</span>
          <input placeholder="New location, e.g. Spice rack" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ height: 48 }} />
        </label>
        <button className="btn tonal" disabled={!newName.trim()}><Icon name="plus" size={18} />Add</button>
      </form>
      <p className="muted" style={{ fontSize: 12 }}>Hidden locations disappear from the tabs but keep their items.</p>
      <div className="sheet__actions"><button type="button" className="btn filled" onClick={onClose}>Done</button></div>
    </BottomSheet>
  );
}
