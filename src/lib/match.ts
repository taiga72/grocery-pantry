/** Fuzzy name matching used to catch duplicates when adding items. */

export function normalize(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

const STOP = new Set(['or', 'and', 'the', 'a', 'of', 'in', 'with', 'fresh']);

function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith('oes')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** True when two words are the same allowing a typo (1 edit per 5 letters) or a prefix ("brocc"). */
function wordMatch(q: string, w: string): boolean {
  if (q === w) return true;
  if (q.length >= 4 && w.startsWith(q)) return true;
  const allowed = Math.floor(Math.max(q.length, w.length) / 5);
  return allowed > 0 && levenshtein(q, w) <= allowed;
}

/**
 * Score 0..1 for how well the typed text matches an existing name.
 * Every typed word must match some word of the candidate.
 */
export function matchScore(typed: string, candidate: string): number {
  const q = normalize(typed);
  const c = normalize(candidate);
  if (!q.length || !c.length) return 0;
  let hits = 0;
  for (const qw of q) if (c.some((cw) => wordMatch(qw, cw))) hits++;
  if (hits < q.length) return 0;
  // Reward covering more of the candidate ("chicken breast" vs "chicken breast fillet").
  return 0.5 + 0.5 * (hits / Math.max(q.length, c.length));
}

export function bestMatches<T>(typed: string, candidates: T[], name: (t: T) => string, min = 0.5): T[] {
  return candidates
    .map((c) => ({ c, s: matchScore(typed, name(c)) }))
    .filter((x) => x.s >= min && x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.c);
}
