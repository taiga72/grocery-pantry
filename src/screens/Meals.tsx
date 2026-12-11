export function Meals() {
  const days = weekDays();
  const todayKey = new Date().toDateString();
  return (
    <div className="screen">
      <header className="small-bar" style={{ paddingLeft: 16 }}><h1>Meals</h1></header>
      <div className="scroll">
        <div role="list" aria-label="This week" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
          {days.map((d) => {
            const isToday = d.toDateString() === todayKey;
            return (
              <div role="listitem" key={d.toISOString()} aria-current={isToday ? 'date' : undefined}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 0', borderRadius: 16,
                  background: isToday ? 'var(--md-primary)' : 'transparent', color: isToday ? '#fff' : 'var(--md-on-surface)' }}>
                <span style={{ fontSize: 12, color: isToday ? '#fff' : 'var(--md-on-surface-variant)' }}>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <span style={{ fontSize: 16, fontWeight: 500 }}>{d.getDate()}</span>
              </div>
            );
          })}
        </div>
        <p className="placeholder">Tonight's meal, ingredients marked "in pantry" or "on list", and swapping meals arrive in Phase 5.</p>
      </div>
    </div>
  );
}

function weekDays() {
  const now = new Date();
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}
