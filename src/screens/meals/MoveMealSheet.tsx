import { BottomSheet } from '../../components/BottomSheet';
import { Icon } from '../../components/Icon';
import { addDays, dayLabel, mealOn, weekDays } from '../../data/meals';
import type { Meal } from '../../data/types';

/** Move a dish to another day (this week or next). A dish already on that day swaps into this one's place. */
export function MoveMealSheet({ meal, meals, today, onPick, onEdit, onClose }: {
  meal: Meal; meals: Meal[]; today: string; onPick: (day: string) => void; onEdit: () => void; onClose: () => void;
}) {
  const nextWeek = addDays(meal.date, 7);
  const atNext = mealOn(meals, nextWeek);
  const weeks: [string, string[]][] = [
    ['This week', weekDays(meal.date).filter((d) => d !== meal.date && d >= today)],
    ['Next week', weekDays(nextWeek).filter((d) => d >= today)],
  ];
  const dayRow = (d: string) => {
    const other = mealOn(meals, d);
    return (
      <button key={d} type="button" onClick={() => onPick(d)}>
        <span>{d === today ? 'Today' : dayLabel(d, { weekday: 'long', day: 'numeric' })}</span>
        <small>{other ? `Swap with ${other.title}` : 'Free'}</small>
      </button>
    );
  };
  return (
    <BottomSheet title={`Move ${meal.title}`} onClose={onClose}>
      <button type="button" className="move-next" onClick={() => onPick(nextWeek)}>
        <Icon name="history" size={20} />
        <span>
          <b>Push to next week</b>
          <small>{dayLabel(nextWeek, { weekday: 'long', month: 'short', day: 'numeric' })}{atNext ? `, swaps with ${atNext.title}` : ''}</small>
        </span>
      </button>
      {weeks.map(([label, list]) => list.length > 0 && (
        <section key={label} className="move-week" aria-label={label}>
          <h3>{label}</h3>
          <div className="pick-list move-days">{list.filter((d) => label === 'This week' || d !== nextWeek).map(dayRow)}</div>
        </section>
      ))}
      <div className="sheet__actions">
        <button type="button" className="btn text" onClick={onEdit}>Pick a different meal</button>
      </div>
    </BottomSheet>
  );
}
