import { describe, expect, it } from 'vitest';
import { errorText } from './errors';

describe('errorText', () => {
  it('turns a dropped connection into a plain sentence', () => {
    expect(errorText(new TypeError('Failed to fetch'))).toMatch(/Check your connection/);
    expect(errorText(new TypeError('Load failed'))).toMatch(/Check your connection/);
  });
  it('hides database errors behind the fallback', () => {
    expect(errorText(Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' }))).toBe("Couldn't save that. Try again in a moment.");
  });
  it('keeps messages the app wrote', () => {
    expect(errorText(new Error("That file isn't a Kusina backup."))).toBe("That file isn't a Kusina backup.");
  });
});
