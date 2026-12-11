import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LetterAvatar } from '../components/LetterAvatar';
import { useReadyHousehold } from '../data/HouseholdContext';
import type { Item } from '../data/types';
import { formatQty } from '../lib/format';

export function Pantry() {
  const { locations, items, categories } = useReadyHousehold();
  const [params, setParams] = useSearchParams();
  const visible = locations.filter((l) => !l.archived);
  const active = visible.find((l) => l.name === params.get('tab')) ?? visible[0];
  const inLocation = items.filter((i) => !i.archived && i.location_id === active?.id);
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active?.id]);
  const colorOf = (i: Item) => categories.find((c) => c.id === i.category_id)?.color;

  const sections = new Map<string, Item[]>();
  for (const i of inLocation) {
    const key = i.section ?? '';
    sections.set(key, [...(sections.get(key) ?? []), i]);
  }

  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}><h1>Pantry</h1></header>
      <div ref={tabsRef} className="tabs" role="tablist" aria-label="Locations">
        {visible.map((l) => (
          <button key={l.id} role="tab" aria-selected={l.id === active?.id} onClick={() => setParams({ tab: l.name }, { replace: true })}>
            {l.name}
          </button>
        ))}
      </div>
      <div className="scroll" role="tabpanel" style={{ paddingTop: 16, gap: 16 }}>
        <p className="phase-note">Phase 1 preview: items are filed by where they'll live. Stock counts, Low badges, best-before dates and the "Use soon" card arrive in Phase 3.</p>
        {[...sections.entries()].map(([section, list]) => (
          <section key={section} className="group">
            {section && <div className="group__head"><h2>{section}</h2></div>}
            <div className="group__body">
              {list.map((i) => (
                <div key={i.id} className="row">
                  <LetterAvatar name={i.name} color={colorOf(i)} />
                  <span className="row__text">
                    <span className="row__title">{i.name}</span>
                    <span className="row__sub">{stockText(i)}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
        {inLocation.length === 0 && <p className="placeholder">Nothing in {active?.name ?? 'this spot'} yet.</p>}
      </div>
    </div>
  );
}

function stockText(i: Item) {
  if (i.stock_note) return i.stock_note;
  if (i.stock_qty != null) return `${formatQty(i.stock_qty)}${i.stock_unit ? ` ${i.stock_unit}` : ''} left`;
  return 'Stock not counted yet';
}
