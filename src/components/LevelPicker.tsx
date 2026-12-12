import { LEVELS } from '../data/pantry';

/** Five-step "how much is left": 100, 75, 50, 25, 0 (low). */
export function LevelPicker({ label = 'How much is left', value, onChange }: { label?: string; value: number | null; onChange: (level: number) => void }) {
  return (
    <section className="level-pick" aria-label={label}>
      <span className="chip-label">{label}</span>
      <div className="level-pick__row" role="radiogroup" aria-label={label}>
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={value === l} className={`level-pick__btn${l === 0 ? ' level-pick__btn--low' : ''}`} onClick={() => onChange(l)}>
            <span className="level-pick__jar" aria-hidden="true"><i style={{ height: `${l}%` }} /></span>
            <b>{l}%</b>
            {l === 0 && <small>Low</small>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Small bar for list rows. */
export function LevelBar({ level }: { level: number }) {
  return (
    <span className={`level-bar${level <= 0 ? ' level-bar--low' : level <= 25 ? ' level-bar--quarter' : ''}`} aria-hidden="true">
      {[25, 50, 75, 100].map((s) => <i key={s} className={level >= s ? 'on' : ''} />)}
    </span>
  );
}
