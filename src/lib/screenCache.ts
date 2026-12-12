/**
 * Last loaded data for each screen, kept while the app is open. Screens show it straight away when you
 * come back and refresh quietly in the background, instead of flashing loading blocks on every visit.
 */
const cache = new Map<string, unknown>();

export function cached<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

export function remember<T>(key: string, value: T): T {
  cache.set(key, value);
  return value;
}

/** Forget everything (sign out, switching household). */
export function forgetAll() {
  cache.clear();
}
