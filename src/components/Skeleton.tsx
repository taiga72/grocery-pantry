import type { CSSProperties, ReactNode } from 'react';

/** One grey shape that shimmers while its content loads. */
export function Bone({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <span aria-hidden="true" className="sk" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/** Wraps skeleton shapes so screen readers hear "Loading" once instead of nothing. */
export function SkeletonGroup({ label = 'Loading', children, style, className }: { label?: string; children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className} style={{ display: 'flex', flexDirection: 'column', gap: 14, ...style }}>
      {children}
    </div>
  );
}

/** Rows like a list card: round avatar, a name and a sub line, a price on the right. */
export function SkeletonRows({ rows = 4, avatar = true, price = true }: { rows?: number; avatar?: boolean; price?: boolean }) {
  const widths = ['62%', '48%', '70%', '55%', '40%', '66%'];
  return (
    <div className="white-card">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sk-row">
          {avatar && <Bone w={36} h={36} r={18} style={{ flex: 'none' }} />}
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <Bone w={widths[i % widths.length]} h={13} />
            <Bone w="38%" h={10} />
          </span>
          {price && <Bone w={52} h={14} style={{ flex: 'none' }} />}
        </div>
      ))}
    </div>
  );
}

/** A rounded card with a small label, a big number and a line under it. */
export function SkeletonCard({ dark = false, height }: { dark?: boolean; height?: number }) {
  return (
    <div className={`card${dark ? ' dark' : ''}`} style={{ gap: 10, minHeight: height }}>
      <Bone w="35%" h={11} />
      <Bone w="55%" h={30} r={10} />
      <Bone w="45%" h={11} />
    </div>
  );
}

/** A section heading bone. */
export function SkeletonHeading({ w = 120 }: { w?: number }) {
  return <Bone w={w} h={18} style={{ margin: '4px 6px 0' }} />;
}

/** The whole app while it signs in and loads the household: title, a big card, two tiles, a list. */
export function AppSkeleton() {
  return (
    <div className="screen">
      <header className="top-bar" style={{ alignItems: 'flex-start' }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Bone w={110} h={11} />
          <Bone w={200} h={30} r={10} />
        </span>
        <Bone w={44} h={44} r={22} />
      </header>
      <div className="scroll">
        <SkeletonGroup label="Loading Kusina">
          <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr', gap: 10 }}>
            <Bone h={210} r={26} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Bone h={100} r={26} />
              <Bone h={100} r={26} />
            </span>
          </div>
          <SkeletonRows rows={3} avatar={false} price={false} />
          <SkeletonCard dark />
        </SkeletonGroup>
      </div>
    </div>
  );
}
