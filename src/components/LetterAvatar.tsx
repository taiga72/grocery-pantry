import type { CategoryColor } from '../data/types';
import { initial } from '../lib/format';

export function LetterAvatar({ name, color = 'neutral' }: { name: string; color?: CategoryColor }) {
  return (
    <span aria-hidden="true" className={`avatar avatar--${color}`}>
      {initial(name)}
    </span>
  );
}
