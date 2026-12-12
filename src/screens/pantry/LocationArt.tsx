import type { CategoryColor } from '../../data/types';

export type ArtKind = 'fridge' | 'freezer' | 'cupboard' | 'counter' | 'household' | 'shelf';

/** Picks a drawing from the location's name, so renamed or custom spots still get something sensible. */
export function artKind(name: string, kind: 'food' | 'household'): ArtKind {
  const n = name.toLowerCase();
  if (/freez/.test(n)) return 'freezer';
  if (/fridge|ref|chiller/.test(n)) return 'fridge';
  if (/counter|table|bowl|basket|fruit/.test(n)) return 'counter';
  if (/cupboard|pantry|cabinet|shelf|shelves|drawer|bodega/.test(n)) return 'cupboard';
  if (kind === 'household' || /house|clean|laundry|bath|sink|cr\b/.test(n)) return 'household';
  return 'shelf';
}

/** Category colours as soft fills, matching the category letters elsewhere. */
const FILL: Record<CategoryColor, string> = {
  red: '#FFB49E', green: '#CFEF7E', orange: '#FFD27A', blue: '#B9C9FF', purple: '#D2C3FF', pink: '#FFB8D9',
  teal: '#9FE0D2', yellow: '#FFE769', lime: '#D7F36B', brown: '#DDBB9C', neutral: '#D6D6D1',
};

const INK = 'var(--art-ink)';

/** Little jars and packs on the shelves, one per item (up to what fits), coloured by category. */
function Goods({ colors, slots, round }: { colors: CategoryColor[]; slots: [number, number, number, number][]; round?: boolean }) {
  return (
    <g className="art-goods">
      {slots.slice(0, colors.length).map(([x, y, w, h], i) =>
        round ? (
          <circle key={i} cx={x + w / 2} cy={y + h / 2} r={w / 2} fill={FILL[colors[i]]} stroke={INK} strokeWidth="1.5" style={{ '--i': i } as React.CSSProperties} />
        ) : (
          <rect key={i} x={x} y={y} width={w} height={h} rx="2" fill={FILL[colors[i]]} stroke={INK} strokeWidth="1.5" style={{ '--i': i } as React.CSSProperties} />
        ),
      )}
    </g>
  );
}

/** Slots on shelves: each shelf is a baseline y and an x range; packs alternate heights so it looks stocked, not gridded. */
function shelfSlots(shelves: [number, number, number][], max: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const hs = [11, 7, 9, 8];
  for (const [base, x0, x1] of shelves) {
    for (let x = x0, k = 0; x + 7 <= x1 && out.length < max; x += 9.5, k++) {
      const h = hs[(k + out.length) % hs.length];
      out.push([x, base - h, 7, h]);
    }
  }
  return out;
}

export function LocationArt({ kind, colors }: { kind: ArtKind; colors: CategoryColor[] }) {
  const c = colors.slice(0, 12);
  switch (kind) {
    case 'fridge':
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <rect x="12" y="3" width="40" height="66" rx="9" fill="var(--art-inside)" stroke={INK} strokeWidth="2.5" />
          <path d="M14 26h36M14 41h36M14 55h36" stroke={INK} strokeWidth="1.5" opacity=".35" />
          <Goods colors={c} slots={shelfSlots([[25, 17, 48], [40, 17, 48], [54, 17, 48]], 12)} />
          <g className="art-door art-door--left">
            <rect x="12" y="3" width="40" height="20" rx="9" fill="var(--art-fridge)" stroke={INK} strokeWidth="2.5" />
            <rect x="12" y="21" width="40" height="48" rx="9" fill="var(--art-fridge)" stroke={INK} strokeWidth="2.5" />
            <path d="M45 9v8M45 28v14" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <path d="M18 69v2M46 69v2" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'freezer':
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <rect x="12" y="3" width="40" height="66" rx="9" fill="var(--art-inside)" stroke={INK} strokeWidth="2.5" />
          <path d="M14 29h36M14 49h36" stroke={INK} strokeWidth="1.5" opacity=".35" />
          <Goods colors={c} slots={shelfSlots([[28, 17, 48], [48, 17, 48], [66, 17, 48]], 12)} />
          <g className="art-door art-door--left">
            <rect x="12" y="3" width="40" height="66" rx="9" fill="var(--art-freezer)" stroke={INK} strokeWidth="2.5" />
            <path d="M12 26h40M12 48h40" stroke={INK} strokeWidth="2" />
            <path d="M26 15h12M26 37h12M26 58h12" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
            <path d="M44 8l2 2M46 8l-2 2" stroke={INK} strokeWidth="1.5" strokeLinecap="round" opacity=".6" />
          </g>
        </svg>
      );
    case 'cupboard':
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <rect x="4" y="12" width="56" height="52" rx="8" fill="var(--art-inside)" stroke={INK} strokeWidth="2.5" />
          <path d="M6 38h52" stroke={INK} strokeWidth="1.5" opacity=".35" />
          <Goods colors={c} slots={shelfSlots([[37, 9, 55], [62, 9, 55]], 12)} />
          <g className="art-door art-door--left">
            <rect x="4" y="12" width="28" height="52" rx="8" fill="var(--art-wood)" stroke={INK} strokeWidth="2.5" />
            <path d="M26 33v8" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <g className="art-door art-door--right">
            <rect x="32" y="12" width="28" height="52" rx="8" fill="var(--art-wood)" stroke={INK} strokeWidth="2.5" />
            <path d="M38 33v8" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <path d="M2 8h60" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          <path d="M10 64v4M54 64v4" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'counter': {
      const fruit: [number, number, number, number][] = [[17, 34, 10, 10], [27, 32, 10, 10], [37, 34, 10, 10], [22, 26, 9, 9], [33, 25, 9, 9], [28, 19, 8, 8], [44, 28, 8, 8], [13, 28, 8, 8]];
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <path d="M2 60h60" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
          <rect x="6" y="60" width="52" height="10" rx="3" fill="var(--art-counter)" stroke={INK} strokeWidth="2.5" />
          <g className="art-bowl-fruit">
            <Goods colors={c.length ? c : []} slots={fruit} round />
          </g>
          <path d="M9 42h46c0 9-9 16-23 16S9 51 9 42z" fill="var(--art-bowl)" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M26 58l-2 2h16l-2-2" fill="var(--art-bowl)" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    }
    case 'household':
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <rect x="8" y="10" width="48" height="58" rx="8" fill="var(--art-inside)" stroke={INK} strokeWidth="2.5" />
          <g className="art-goods">
            <path d="M20 40h8v22h-8z" fill={FILL.teal} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M21 40v-5h6v5M27 36h4" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
            <rect x="33" y="48" width="14" height="14" rx="7" fill="#fff" stroke={INK} strokeWidth="1.5" />
            <circle cx="40" cy="55" r="2" fill="none" stroke={INK} strokeWidth="1.5" />
            <rect x="34" y="28" width="12" height="12" rx="2" fill={FILL.pink} stroke={INK} strokeWidth="1.5" />
          </g>
          <g className="art-door art-door--left">
            <rect x="8" y="10" width="48" height="58" rx="8" fill="var(--art-house)" stroke={INK} strokeWidth="2.5" />
            <path d="M48 33v10" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="24" cy="26" r="3" fill="none" stroke={INK} strokeWidth="1.5" opacity=".55" />
            <circle cx="31" cy="21" r="2" fill="none" stroke={INK} strokeWidth="1.5" opacity=".55" />
          </g>
          <path d="M4 6h56" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 72" className="loc-art" aria-hidden="true">
          <rect x="6" y="8" width="52" height="58" rx="8" fill="var(--art-inside)" stroke={INK} strokeWidth="2.5" />
          <path d="M8 27h48M8 46h48" stroke={INK} strokeWidth="2" />
          <g className="art-goods-static">
            <Goods colors={c} slots={shelfSlots([[26, 11, 53], [45, 11, 53], [64, 11, 53]], 15)} />
          </g>
        </svg>
      );
  }
}
