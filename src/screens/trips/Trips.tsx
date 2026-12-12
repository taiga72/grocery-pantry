import { Link } from 'react-router-dom';
import { SkeletonGroup, SkeletonRows } from '../../components/Skeleton';
import { SubScreenBar } from '../../components/SubScreenBar';
import { useTrips, type TripView } from '../../data/history';
import { peso } from '../../lib/format';

export function tripDate(iso: string, now = new Date()) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export function tripSub(t: TripView, withStore = true) {
  const items = t.lines.filter((l) => (l.line_total ?? 0) >= 0).length;
  return [
    withStore ? t.receipt?.store ?? t.trip.store : null,
    items ? `${items} item${items === 1 ? '' : 's'}` : null,
    t.fromReceipt ? 'from receipt' : t.receipt ? 'from your list' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Trips() {
  const trips = useTrips();
  return (
    <div className="screen">
      <SubScreenBar title="Past trips" />
      <div className="scroll" style={{ gap: 12 }}>
        {trips.status === 'loading' && <SkeletonGroup label="Loading trips"><SkeletonRows rows={4} avatar={false} /></SkeletonGroup>}
        {trips.status === 'error' && <p className="error-text" role="alert">{trips.error}</p>}
        {trips.status === 'ready' &&
          (trips.data.length ? (
            <>
              <p className="muted" style={{ fontSize: 14, padding: '0 4px' }}>Newest first. Open a trip to see what you bought and what each thing cost.</p>
              <div className="white-card">
                {trips.data.map((t) => (
                  <Link key={t.trip.id} to={`/trips/${t.trip.id}`} className="trip-card">
                    <span className="trip-card__top">
                      <span>{tripDate(t.trip.completed_at!)}</span>
                      <b>{peso(Math.round(Number(t.receipt?.total ?? t.trip.total ?? 0)))}</b>
                    </span>
                    <span className="trip-card__sub">{tripSub(t)}</span>
                  </Link>
                ))}
              </div>
            </>
          ) : (
            <p className="placeholder">
              No trips yet. Finish a trip on your list, or <Link to="/scan?mode=receipt">scan a receipt</Link>, and it shows up here.
            </p>
          ))}
      </div>
    </div>
  );
}
