import { BottomSheet } from '../../components/BottomSheet';
import { useReadyHousehold } from '../../data/HouseholdContext';

/** Choose one category or location for every selected item. */
export function BatchSheet({ mode, count, currentLocationId, onPick, onClose }: {
  mode: 'category' | 'move';
  count: number;
  currentLocationId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { categories, locations } = useReadyHousehold();
  const things = count === 1 ? '1 item' : `${count} items`;
  const options = mode === 'category'
    ? categories.filter((c) => !c.archived).map((c) => ({ id: c.id, label: c.kind === 'household' ? c.name : `Food · ${c.name}` }))
    : locations.filter((l) => !l.archived && l.id !== currentLocationId).map((l) => ({ id: l.id, label: l.name }));
  return (
    <BottomSheet title={mode === 'category' ? `Category for ${things}` : `Move ${things} to`} onClose={onClose}>
      <div className="chips" role="group" aria-label={mode === 'category' ? 'Categories' : 'Locations'}>
        {options.map((o) => (
          <button key={o.id} type="button" className="fchip" onClick={() => onPick(o.id)}>{o.label}</button>
        ))}
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onClose}>Cancel</button>
      </div>
    </BottomSheet>
  );
}
