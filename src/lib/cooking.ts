/** Turning a meal's notes into cooking steps, and finding the timers inside a step. */

export interface CookTimer {
  /** The words in the step, e.g. "10 minutes" or "5–7 min". */
  label: string;
  seconds: number;
}

export interface CookSteps {
  /** The first line when it isn't a step, e.g. "30 min · uses the chicken". */
  summary: string | null;
  steps: string[];
}

const NUMBERED = /^(?:step\s*)?(\d{1,2})\s*[.):-]\s*/i;

/**
 * Notes are a summary line followed by numbered steps ("1. Fry the garlic").
 * Unnumbered notes with several lines count each line as a step; a single line is only a note.
 */
export function parseSteps(notes: string | null | undefined): CookSteps {
  const lines = (notes ?? '').split('\n').map((l) => l.trim().replace(/^[-•*]\s+/, '')).filter(Boolean);
  if (!lines.length) return { summary: null, steps: [] };
  if (lines.some((l) => NUMBERED.test(l))) {
    const first = lines.findIndex((l) => NUMBERED.test(l));
    const summary = lines.slice(0, first).join(' ') || null;
    const steps: string[] = [];
    for (const l of lines.slice(first)) {
      if (NUMBERED.test(l)) steps.push(l.replace(NUMBERED, ''));
      else if (steps.length) steps[steps.length - 1] += ` ${l}`;
    }
    return { summary, steps: steps.filter(Boolean) };
  }
  if (lines.length === 1) return { summary: lines[0], steps: [] };
  const looksLikeSummary = /^\d+\s*(?:min|mins|minutes|hr|hrs|hours?)\b/i.test(lines[0]) || lines[0].includes(' · ');
  return looksLikeSummary ? { summary: lines[0], steps: lines.slice(1) } : { summary: null, steps: lines };
}

/** Numbered lines for meal notes: summary first, then "1. …". */
export function stepsToNotes(summary: string | null, steps: string[]): string {
  return [summary?.trim() || null, ...steps.map((s, i) => `${i + 1}. ${s.trim()}`)].filter(Boolean).join('\n');
}

const NUM = String.raw`(\d+(?:[.,]\d+)?|½|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty|forty-five|half an?)`;
const UNIT = String.raw`(hours?|hrs?|minutes?|mins?|seconds?|secs?)`;
const TIME = new RegExp(String.raw`\b${NUM}(?:\s*(?:-|–|to)\s*${NUM})?\s*(?:more\s+)?${UNIT}\b`, 'gi');
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, '½': 0.5, 'half a': 0.5, 'half an': 0.5 };

function num(s: string): number {
  const k = s.toLowerCase();
  return k in WORDS ? WORDS[k] : Number(k.replace(',', '.'));
}
function unitSeconds(u: string): number {
  const k = u.toLowerCase();
  return k.startsWith('h') ? 3600 : k.startsWith('m') ? 60 : 1;
}

/**
 * Times mentioned in a step. A range ("5–7 minutes") uses the shorter time so the cook checks early.
 * "1 hour 30 minutes" is one timer. Anything under 10 seconds or over 12 hours is ignored.
 */
export function findTimers(step: string): CookTimer[] {
  const out: (CookTimer & { end: number })[] = [];
  for (const m of step.matchAll(TIME)) {
    const lo = num(m[1]);
    if (!Number.isFinite(lo)) continue;
    const seconds = Math.round(lo * unitSeconds(m[3]));
    const start = m.index ?? 0;
    const prev = out[out.length - 1];
    // "1 hour 30 minutes" / "1 hour and 30 minutes"
    if (prev && /^\s*(?:and\s+)?$/i.test(step.slice(prev.end, start)) && unitSeconds(m[3]) < prev.seconds) {
      prev.seconds += seconds;
      prev.label = step.slice(prev.end - prev.label.length, start + m[0].length);
      prev.end = start + m[0].length;
      continue;
    }
    out.push({ label: m[0], seconds, end: start + m[0].length });
  }
  return out.filter((t) => t.seconds >= 10 && t.seconds <= 12 * 3600).map(({ label, seconds }) => ({ label, seconds }));
}

/** 600 → "10:00", 3725 → "1:02:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/** 600 → "10 min", 5400 → "1 hr 30 min", 45 → "45 sec". */
export function shortDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return [h ? `${h} hr` : null, m ? `${m} min` : null].filter(Boolean).join(' ');
}
