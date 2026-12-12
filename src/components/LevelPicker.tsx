import { LEVELS, levelText } from '../data/pantry';
import { Icon } from './Icon';

/** Two states: Have it (100) or Running low (0). */
export function LevelPicker({ label = 'In the pantry', value, onChange }: { label?: string; value: number | null; onChange: (level: number) => void }) {
  return (
    <section className="level-pick" aria-label={label}>
      <span className="chip-label">{label}</span>
      <div className="level-pick__row" role="radiogroup" aria-label={label}>
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={value === l} className={`level-pick__btn${l === 0 ? ' level-pick__btn--low' : ''}`} onClick={() => onChange(l)}>
            <Icon name={l === 0 ? 'cart' : 'check'} size={20} strokeWidth={2.4} />
            <b>{levelText(l)}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
